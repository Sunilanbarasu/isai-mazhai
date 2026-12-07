// Single source of truth for library song filtering & counts across Sidebar,
// Library heading, HomeDashboard summary, and Folder/Playlist badges.

export function splitAccessibleSongs(allRows = [], userId = null) {
  const safeRows = Array.isArray(allRows) ? allRows : [];
  const ownSongs = [];
  const sharedLibrarySongs = [];

  for (const s of safeRows) {
    if (!s) continue;
    const isOwner = !userId || !s.user_id || s.user_id === userId;
    if (isOwner) {
      ownSongs.push(s);
    }
    if (s.is_shared === true && !s.deleted_at) {
      sharedLibrarySongs.push({ ...s, _isShared: true, _isOwner: isOwner });
    }
  }

  return { ownSongs, sharedLibrarySongs };
}

export function isSongFavouritedByUser(song, sharedFavIds = []) {
  if (!song) return false;
  if (song._isOwner === false || song._isPublic || song._isShared) {
    return Boolean(song._isOwner && song.favorite) || (Array.isArray(sharedFavIds) && sharedFavIds.includes(song.id));
  }
  return Boolean(song.favorite);
}

export function getSongsForView({
  folder = 'all',
  ownSongs = [],
  sharedLibrarySongs = [],
  publicSongs = [],
  folders = [],
  publicFolders = [],
  publicFolderSongs = [],
  playlists = [],
  recentIds = [],
  sharedFavIds = [],
  userId = null
}) {
  const activeOwn = (ownSongs || []).filter((s) => s && !s.deleted_at);
  const trashOwn = (ownSongs || []).filter((s) => s && Boolean(s.deleted_at));
  const sharedList = (sharedLibrarySongs || []).map((s) => ({
    ...s,
    _isOwner: !userId || !s.user_id || s.user_id === userId
  }));
  const publicList = (publicSongs || []).map((s) => ({
    ...s,
    _isPublic: true,
    _isOwner: Boolean(userId && s.created_by === userId)
  }));

  if (folder === 'all') return activeOwn;
  if (folder === 'trash') return trashOwn;
  if (folder === 'unfiled') return activeOwn.filter((s) => !s.folder_id);
  if (folder === 'recent') {
    const idSet = new Set(recentIds || []);
    return activeOwn.filter((s) => idSet.has(s.id));
  }
  if (folder === 'most') return activeOwn.filter((s) => (Number(s.play_count) || 0) > 0);
  if (folder === 'global') return publicList;

  if (folder === 'shared') {
    const seen = new Set();
    const merged = [];
    for (const s of sharedList) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        merged.push(s);
      }
    }
    for (const p of publicList) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        merged.push(p);
      }
    }
    return merged;
  }

  if (folder === 'favorites') {
    const favSet = new Set(sharedFavIds || []);
    const seen = new Set();
    const out = [];
    for (const s of activeOwn) {
      if (s.favorite || favSet.has(s.id)) {
        seen.add(s.id);
        out.push(s);
      }
    }
    for (const s of [...sharedList, ...publicList]) {
      if (!seen.has(s.id) && favSet.has(s.id)) {
        seen.add(s.id);
        out.push(s);
      }
    }
    return out;
  }

  if (typeof folder === 'string' && folder.startsWith('folder:')) {
    const fid = folder.slice(7);
    const ownInFolder = activeOwn.filter((s) => s.folder_id === fid);
    const pf = folders.find((f) => f.id === fid) || publicFolders.find((f) => f.id === fid);
    if (pf && pf.is_public) {
      const linkedIds = new Set(
        (publicFolderSongs || []).filter((l) => l.folder_id === fid).map((l) => l.shared_song_id)
      );
      const seen = new Set(ownInFolder.map((s) => s.id));
      const linked = publicList.filter((s) => linkedIds.has(s.id) && !seen.has(s.id));
      return [...ownInFolder, ...linked];
    }
    return ownInFolder;
  }

  if (typeof folder === 'string' && folder.startsWith('playlist:')) {
    const pid = folder.slice(9);
    const playlist = playlists.find((p) => p.id === pid);
    if (!playlist) return [];
    const personalIds = new Set(Array.isArray(playlist.song_ids) ? playlist.song_ids : []);
    const sharedIds = new Set(Array.isArray(playlist.shared_song_ids) ? playlist.shared_song_ids : []);
    const seen = new Set();
    const result = [];
    // Resolve against owned active songs, shared library songs, and public songs
    for (const s of activeOwn) {
      if ((personalIds.has(s.id) || sharedIds.has(s.id)) && !seen.has(s.id)) {
        seen.add(s.id);
        result.push(s);
      }
    }
    for (const s of sharedList) {
      if ((personalIds.has(s.id) || sharedIds.has(s.id)) && !seen.has(s.id)) {
        seen.add(s.id);
        result.push(s);
      }
    }
    for (const s of publicList) {
      if ((personalIds.has(s.id) || sharedIds.has(s.id)) && !seen.has(s.id)) {
        seen.add(s.id);
        result.push(s);
      }
    }
    return result;
  }

  return [];
}

export function getLibraryCounts(ctx) {
  const byFolder = {};
  for (const f of ctx.folders || []) {
    byFolder[f.id] = getSongsForView({ ...ctx, folder: `folder:${f.id}` }).length;
  }
  const byPlaylist = {};
  for (const p of ctx.playlists || []) {
    byPlaylist[p.id] = getSongsForView({ ...ctx, folder: `playlist:${p.id}` }).length;
  }
  return {
    all: getSongsForView({ ...ctx, folder: 'all' }).length,
    favorites: getSongsForView({ ...ctx, folder: 'favorites' }).length,
    recent: getSongsForView({ ...ctx, folder: 'recent' }).length,
    most: getSongsForView({ ...ctx, folder: 'most' }).length,
    trash: getSongsForView({ ...ctx, folder: 'trash' }).length,
    shared: getSongsForView({ ...ctx, folder: 'shared' }).length,
    global: getSongsForView({ ...ctx, folder: 'global' }).length,
    byFolder,
    byPlaylist
  };
}
