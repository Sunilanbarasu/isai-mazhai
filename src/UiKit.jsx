import React from 'react';
import { Music2 } from 'lucide-react';

export const ACCENT_PRESETS = {
  blue: { primary: '#5585f7', secondary: '#2672d3', glow: 'rgba(85, 133, 247, 0.35)' },
  violet: { primary: '#8b5cf6', secondary: '#6366f1', glow: 'rgba(139, 92, 246, 0.35)' },
  emerald: { primary: '#10b981', secondary: '#059669', glow: 'rgba(16, 185, 129, 0.35)' },
  rose: { primary: '#f43f5e', secondary: '#e11d48', glow: 'rgba(244, 63, 94, 0.35)' },
  amber: { primary: '#f59e0b', secondary: '#d97706', glow: 'rgba(245, 158, 11, 0.35)' }
};

export const DEFAULT_PREFS = {
  theme: 'dark',
  accent: 'blue',
  libraryView: 'list',
  librarySort: 'newest',
  lastPage: 'home',
  lastFolder: 'all',
  playerLayout: 'standard',
  showLyricsByDefault: false,
  searchSource: 'all',
  sidebarCollapsed: false,
  dynamicBgEnabled: true
};

const VALID_THEMES = new Set(['dark', 'midnight', 'light']);
const VALID_VIEWS = new Set(['list', 'grid']);
const VALID_SORTS = new Set(['newest', 'recent', 'az', 'za', 'artist', 'duration', 'plays', 'favorites']);
const VALID_PAGES = new Set(['home', 'search', 'library', 'online', 'profile']);
const VALID_LAYOUTS = new Set(['standard', 'compact']);
const VALID_SEARCH_SOURCES = new Set(['all', 'personal', 'global', 'audius', 'youtube']);

export function sanitizePrefs(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFS };
  return {
    theme: VALID_THEMES.has(raw.theme) ? raw.theme : DEFAULT_PREFS.theme,
    accent: ACCENT_PRESETS[raw.accent] ? raw.accent : DEFAULT_PREFS.accent,
    libraryView: VALID_VIEWS.has(raw.libraryView) ? raw.libraryView : DEFAULT_PREFS.libraryView,
    librarySort: VALID_SORTS.has(raw.librarySort) ? raw.librarySort : DEFAULT_PREFS.librarySort,
    lastPage: VALID_PAGES.has(raw.lastPage) ? raw.lastPage : DEFAULT_PREFS.lastPage,
    lastFolder: typeof raw.lastFolder === 'string' && raw.lastFolder ? raw.lastFolder : DEFAULT_PREFS.lastFolder,
    playerLayout: VALID_LAYOUTS.has(raw.playerLayout) ? raw.playerLayout : DEFAULT_PREFS.playerLayout,
    showLyricsByDefault: typeof raw.showLyricsByDefault === 'boolean' ? raw.showLyricsByDefault : DEFAULT_PREFS.showLyricsByDefault,
    searchSource: VALID_SEARCH_SOURCES.has(raw.searchSource) ? raw.searchSource : DEFAULT_PREFS.searchSource,
    sidebarCollapsed: typeof raw.sidebarCollapsed === 'boolean' ? raw.sidebarCollapsed : DEFAULT_PREFS.sidebarCollapsed,
    dynamicBgEnabled: typeof raw.dynamicBgEnabled === 'boolean' ? raw.dynamicBgEnabled : DEFAULT_PREFS.dynamicBgEnabled
  };
}

export function loadStoredPrefs(userId) {
  try {
    const scoped = userId ? localStorage.getItem(`im-prefs-${userId}-v1`) : null;
    const raw = scoped || localStorage.getItem('im-prefs-v1');
    if (!raw) return { ...DEFAULT_PREFS };
    return sanitizePrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveStoredPrefs(prefs, userId) {
  const clean = sanitizePrefs(prefs);
  try {
    localStorage.setItem('im-prefs-v1', JSON.stringify(clean));
    if (userId) {
      localStorage.setItem(`im-prefs-${userId}-v1`, JSON.stringify(clean));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function formatDuration(seconds) {
  const val = Number(seconds);
  if (!Number.isFinite(val) || val <= 0) return '--:--';
  const mins = Math.floor(val / 60);
  const secs = Math.floor(val % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatShortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const FALLBACK_PALETTES = [
  ['#2b3d6b', '#17213d'],
  ['#4a2868', '#1d1433'],
  ['#1b4d5c', '#0f2331'],
  ['#5b2a47', '#231325'],
  ['#224a42', '#102227']
];

export function getFallbackPalette(seedText = '') {
  let hash = 0;
  for (let i = 0; i < seedText.length; i++) {
    hash = ((hash << 5) - hash) + seedText.charCodeAt(i);
    hash |= 0;
  }
  return FALLBACK_PALETTES[Math.abs(hash) % FALLBACK_PALETTES.length];
}

const paletteCache = new Map();

export function extractArtworkPalette(artworkUrl, seedText = '') {
  const fallback = getFallbackPalette(seedText);
  if (!artworkUrl || typeof document === 'undefined') {
    return Promise.resolve(fallback);
  }
  if (paletteCache.has(artworkUrl)) {
    return Promise.resolve(paletteCache.get(artworkUrl));
  }
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = palette => {
      if (settled) return;
      settled = true;
      resolve(palette);
    };
    const timer = setTimeout(() => finish(fallback), 2500);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, 24, 24);
        const { data } = ctx.getImageData(0, 0, 24, 24);
        let r1 = 0, g1 = 0, b1 = 0, c1 = 0;
        let r2 = 0, g2 = 0, b2 = 0, c2 = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          if (sat > 0.25 && max > 40) {
            r1 += r; g1 += g; b1 += b; c1++;
          } else {
            r2 += r; g2 += g; b2 += b; c2++;
          }
        }
        const primary = c1 > 0
          ? `rgb(${Math.round(r1 / c1)}, ${Math.round(g1 / c1)}, ${Math.round(b1 / c1)})`
          : (c2 > 0 ? `rgb(${Math.round(r2 / c2)}, ${Math.round(g2 / c2)}, ${Math.round(b2 / c2)})` : fallback[0]);
        const secondary = c2 > 0
          ? `rgb(${Math.max(12, Math.round((r2 / c2) * 0.45))}, ${Math.max(15, Math.round((g2 / c2) * 0.45))}, ${Math.max(24, Math.round((b2 / c2) * 0.55))})`
          : fallback[1];
        const result = [primary, secondary];
        paletteCache.set(artworkUrl, result);
        finish(result);
      } catch {
        finish(fallback);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      finish(fallback);
    };
    img.src = artworkUrl;
  });
}

export function SkeletonCards({ count = 4 }) {
  return (
    <div className="im-skeleton-grid" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div className="im-skeleton-card" key={i}>
          <div className="im-skel-box im-skel-art" />
          <div className="im-skel-box im-skel-line" />
          <div className="im-skel-box im-skel-line short" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonRows({ count = 5 }) {
  return (
    <div className="im-skeleton-list" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div className="im-skeleton-row" key={i}>
          <div className="im-skel-box im-skel-thumb" />
          <div className="im-skel-col">
            <div className="im-skel-box im-skel-line" />
            <div className="im-skel-box im-skel-line short" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, description, actions = [] }) {
  return (
    <div className="im-empty-state">
      <div className="im-empty-icon">{icon || <Music2 size={32} />}</div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {actions.length > 0 && (
        <div className="im-empty-actions">
          {actions.map((act, idx) => (
            <button
              key={idx}
              type="button"
              className={act.primary ? 'primary' : ''}
              onClick={act.onClick}
            >
              {act.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TrackArtwork({ track, size = 44, className = '' }) {
  const [c1, c2] = getFallbackPalette(track?.title || track?.filename || 'im');
  if (track?.artwork) {
    return (
      <img
        src={track.artwork}
        alt=""
        loading="lazy"
        className={`im-artwork-img ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className={`im-artwork-fallback ${className}`}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(135deg, ${c1}, ${c2})`
      }}
    >
      <Music2 size={Math.max(16, Math.round(size * 0.42))} />
    </div>
  );
}
