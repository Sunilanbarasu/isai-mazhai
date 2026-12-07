// Pure utilities for context menu viewport clamping and reference-checked storage cleanup.

/**
 * Compute clamped desktop menu coordinates within viewport bounds.
 * Flips left/above when the menu would clip past the right or bottom edge.
 */
export function computeContextMenuPosition({
  clientX = 0,
  clientY = 0,
  anchorRect = null,
  menuWidth = 256,
  menuHeight = 380,
  viewportWidth = 1280,
  viewportHeight = 800,
  pad = 12
}) {
  const vw = Math.max(200, Number(viewportWidth) || 1280);
  const vh = Math.max(200, Number(viewportHeight) || 800);
  const maxHeight = Math.max(160, vh - pad * 2);
  const effectiveW = Math.min(Number(menuWidth) || 256, vw - pad * 2);
  const effectiveH = Math.min(Number(menuHeight) || 380, maxHeight);

  const originX = anchorRect ? anchorRect.left : clientX;
  const originRight = anchorRect ? anchorRect.right : clientX;
  const originY = anchorRect ? anchorRect.bottom : clientY;
  const originTop = anchorRect ? anchorRect.top : clientY;

  let left = originX;
  if (left + effectiveW > vw - pad) {
    left = originRight - effectiveW;
  }
  left = Math.max(pad, Math.min(left, vw - effectiveW - pad));

  let top = originY;
  if (top + effectiveH > vh - pad) {
    const flippedTop = originTop - effectiveH;
    top = flippedTop >= pad ? flippedTop : vh - effectiveH - pad;
  }
  top = Math.max(pad, Math.min(top, vh - effectiveH - pad));

  return {
    left: Math.round(left),
    top: Math.round(top),
    maxHeight: Math.round(maxHeight)
  };
}

/**
 * Given the full known song rows and the IDs being permanently deleted,
 * return only storage_path values that are NO LONGER referenced by any remaining row.
 */
export function findUnreferencedStoragePaths(allSongs = [], deletingIds = []) {
  const safeSongs = Array.isArray(allSongs) ? allSongs : [];
  const delSet = new Set(Array.isArray(deletingIds) ? deletingIds : [deletingIds].filter(Boolean));
  if (!delSet.size) return [];

  const remainingPaths = new Set();
  const candidatePaths = new Set();

  for (const s of safeSongs) {
    if (!s || !s.storage_path) continue;
    if (s._isPublic || /^https?:\/\//i.test(String(s.storage_path))) continue;
    if (delSet.has(s.id)) {
      candidatePaths.add(s.storage_path);
    } else {
      remainingPaths.add(s.storage_path);
    }
  }

  return [...candidatePaths].filter((p) => !remainingPaths.has(p));
}

/**
 * Permanently remove storage objects ONLY when zero other `songs` rows reference them.
 * Performs both an in-memory check and a lightweight Supabase verification query.
 */
export async function removeUnreferencedStorageObjects(supabaseClient, deletingSongs = [], allKnownSongs = []) {
  if (!supabaseClient) return { removed: [], kept: [] };
  const deletingList = Array.isArray(deletingSongs) ? deletingSongs : [deletingSongs].filter(Boolean);
  const delIds = deletingList.map((s) => s?.id).filter(Boolean);
  if (!delIds.length) return { removed: [], kept: [] };

  // Combine known list with deletingSongs to ensure deletingSongs paths are present
  const mergedKnown = [...(Array.isArray(allKnownSongs) ? allKnownSongs : [])];
  for (const d of deletingList) {
    if (d && !mergedKnown.some((x) => x?.id === d.id)) mergedKnown.push(d);
  }

  const localCandidates = findUnreferencedStoragePaths(mergedKnown, delIds);
  if (!localCandidates.length) return { removed: [], kept: [] };

  const delSet = new Set(delIds);
  const toRemove = [];
  const kept = [];

  try {
    const { data: refs, error } = await supabaseClient
      .from('songs')
      .select('id, storage_path')
      .in('storage_path', localCandidates);

    if (error) {
      // Fail-safe: do not delete storage files if reference verification fails
      return { removed: [], kept: localCandidates };
    }

    const dbReferenced = new Set(
      (refs || [])
        .filter((r) => r && r.storage_path && !delSet.has(r.id))
        .map((r) => r.storage_path)
    );

    for (const p of localCandidates) {
      if (dbReferenced.has(p)) kept.push(p);
      else toRemove.push(p);
    }
  } catch {
    return { removed: [], kept: localCandidates };
  }

  if (toRemove.length > 0) {
    try {
      await supabaseClient.storage.from('music').remove(toRemove);
    } catch {
      // Best-effort storage cleanup after DB row deletion
    }
  }

  return { removed: toRemove, kept };
}

/**
 * Build a shareable link for a song (external URL if online track, else deep-link for app library track).
 */
export function buildSongShareUrl(song, origin = '') {
  if (!song) return '';
  if (song.youtubeId) return `https://www.youtube.com/watch?v=${encodeURIComponent(song.youtubeId)}`;
  if (song.spotifyId) return `https://open.spotify.com/track/${encodeURIComponent(song.spotifyId)}`;
  if (song.externalUrl && /^https?:\/\//i.test(song.externalUrl)) return song.externalUrl;
  const base = origin || (typeof window !== 'undefined' ? window.location.origin : '');
  if (!base) return '';
  return `${base}/?track=${encodeURIComponent(song.id)}`;
}
