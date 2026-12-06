import React from 'react';
import { getSongVisualToken } from './utils/metadata.js';
import { getDefaultMotionIntensity, VALID_MOTION_LEVELS } from './utils/motion.js';

export const ACCENT_PRESETS = {
  sunset: { primary: '#8B5CF6', secondary: '#EC4899', glow: 'rgba(236, 72, 153, 0.36)' },
  indigo: { primary: '#6366F1', secondary: '#22D3EE', glow: 'rgba(99, 102, 241, 0.36)' },
  blue: { primary: '#38BDF8', secondary: '#14B8A6', glow: 'rgba(56, 189, 248, 0.35)' },
  violet: { primary: '#8b5cf6', secondary: '#ec4899', glow: 'rgba(139, 92, 246, 0.35)' },
  emerald: { primary: '#14B8A6', secondary: '#84CC16', glow: 'rgba(20, 184, 166, 0.35)' },
  rose: { primary: '#FB7185', secondary: '#F59E0B', glow: 'rgba(251, 113, 133, 0.35)' },
  amber: { primary: '#F59E0B', secondary: '#EC4899', glow: 'rgba(245, 158, 11, 0.35)' }
};

export const DEFAULT_PREFS = {
  theme: 'monsoon',
  accent: 'sunset',
  libraryView: 'list',
  librarySort: 'newest',
  lastPage: 'home',
  lastFolder: 'all',
  playerLayout: 'standard',
  showLyricsByDefault: false,
  searchSource: 'all',
  sidebarCollapsed: false,
  dynamicBgEnabled: true,
  motionIntensity: getDefaultMotionIntensity(),
  motionOverride: false
};

const VALID_THEMES = new Set(['monsoon', 'neon', 'emerald', 'dark', 'midnight', 'light']);
const VALID_VIEWS = new Set(['list', 'grid']);
const VALID_SORTS = new Set(['newest', 'recent', 'az', 'za', 'artist', 'duration', 'plays', 'favorites']);
const VALID_PAGES = new Set(['home', 'search', 'library', 'stats', 'online', 'profile']);
const VALID_LAYOUTS = new Set(['standard', 'compact']);
const VALID_SEARCH_SOURCES = new Set([
  'all', 'personal', 'global', 'youtube', 'spotify', 'audius', 'jamendo', 'itunes', 'archive'
]);
const VALID_MOTION = new Set(VALID_MOTION_LEVELS);

export function sanitizePrefs(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFS, motionIntensity: getDefaultMotionIntensity() };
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
    dynamicBgEnabled: typeof raw.dynamicBgEnabled === 'boolean' ? raw.dynamicBgEnabled : DEFAULT_PREFS.dynamicBgEnabled,
    motionIntensity: VALID_MOTION.has(raw.motionIntensity) ? raw.motionIntensity : getDefaultMotionIntensity(),
    motionOverride: typeof raw.motionOverride === 'boolean' ? raw.motionOverride : false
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
  if (hour < 12) return 'Vanakkam · Good Morning';
  if (hour < 17) return 'Vanakkam · Good Afternoon';
  return 'Vanakkam · Good Evening';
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

function EmptyIllustration({ seed = '' }) {
  const low = String(seed || '').toLowerCase();
  const mode = /rain|history|queue|quiet/.test(low) ? 'rain' : (/fav|mood|empty|sleep|track/.test(low) ? 'cat' : 'notes');
  return (
    <svg className={`im-empty-svg is-${mode}`} viewBox="0 0 72 72" width="54" height="54" aria-hidden="true">
      <defs>
        <linearGradient id="imEmptyGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--accent, #6366F1)" />
          <stop offset="100%" stopColor="var(--accent-2, #22D3EE)" />
        </linearGradient>
      </defs>
      <circle cx="36" cy="36" r="30" fill="url(#imEmptyGrad)" opacity="0.12" />
      {mode === 'rain' ? (
        <g>
          <rect x="16" y="16" width="40" height="40" rx="8" fill="none" stroke="url(#imEmptyGrad)" strokeWidth="2.2" />
          <line x1="36" y1="16" x2="36" y2="56" stroke="url(#imEmptyGrad)" strokeWidth="1.4" opacity="0.45" />
          <line x1="16" y1="36" x2="56" y2="36" stroke="url(#imEmptyGrad)" strokeWidth="1.4" opacity="0.45" />
          <line className="im-svg-drop d1" x1="25" y1="22" x2="22" y2="31" stroke="var(--accent-2, #22D3EE)" strokeWidth="2" strokeLinecap="round" />
          <line className="im-svg-drop d2" x1="45" y1="24" x2="42" y2="33" stroke="var(--accent-2, #22D3EE)" strokeWidth="2" strokeLinecap="round" />
          <line className="im-svg-drop d3" x1="31" y1="39" x2="28" y2="48" stroke="var(--accent-2, #22D3EE)" strokeWidth="2" strokeLinecap="round" />
        </g>
      ) : mode === 'cat' ? (
        <g>
          <path d="M22 45 C22 33, 50 33, 50 45 C50 51, 22 51, 22 45 Z" fill="url(#imEmptyGrad)" opacity="0.28" />
          <path d="M25 38 L27 29 L33 35 L39 35 L45 29 L47 38" fill="none" stroke="url(#imEmptyGrad)" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M29 41 Q32 43 34 41 M38 41 Q41 43 43 41" fill="none" stroke="var(--text, #fff)" strokeWidth="1.8" strokeLinecap="round" />
          <text className="im-svg-z z1" x="48" y="29" fill="var(--accent-2, #22D3EE)" fontSize="9" fontWeight="700">z</text>
          <text className="im-svg-z z2" x="54" y="22" fill="var(--accent, #6366F1)" fontSize="11" fontWeight="700">Z</text>
        </g>
      ) : (
        <g className="im-svg-note-float">
          <path d="M29 45V23l18-4v20" stroke="url(#imEmptyGrad)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <circle cx="25" cy="46" r="5" fill="url(#imEmptyGrad)" />
          <circle cx="43" cy="42" r="5" fill="url(#imEmptyGrad)" />
          <path className="im-svg-z z1" d="M51 24l4-2v7" stroke="var(--accent-2, #22D3EE)" strokeWidth="2" strokeLinecap="round" fill="none" />
        </g>
      )}
    </svg>
  );
}

export function EmptyState({ icon, title, description, actions = [], compact = false }) {
  return (
    <div className={`im-empty-state ${compact ? 'is-compact' : ''}`}>
      <div className="im-empty-icon">{icon || <EmptyIllustration seed={title} />}</div>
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
  const label = track?.title || track?.filename || track?.artist || 'IM';
  const token = getSongVisualToken(`${label} ${track?.artist || ''}`);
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
  const fontSize = Math.max(12, Math.round(size * 0.34));
  return (
    <div
      className={`im-artwork-fallback im-pattern-${token.patternType} ${className}`}
      style={{
        width: size,
        height: size,
        fontSize,
        background: `linear-gradient(${token.angle}deg, ${token.c1}, ${token.c2})`
      }}
    >
      <span className="im-artwork-monogram">{token.initials}</span>
    </div>
  );
}
