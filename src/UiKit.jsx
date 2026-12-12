import React, { Component, memo, useEffect, useId, useRef, useState } from 'react';
import { getCachedTrackArtwork, getSongVisualToken, lookupItunesCover } from './utils/metadata.js';
import { getDefaultMotionIntensity, VALID_MOTION_LEVELS } from './utils/motion.js';

export class LazyErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Could not load view.' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="im-empty-state is-compact" role="alert">
          <h3>View failed to load</h3>
          <p>{this.state.message}</p>
          <div className="im-empty-actions">
            <button type="button" className="primary" onClick={() => window.location.reload()}>
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export class PlayerErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: error?.message || 'Unexpected player render error.' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="im-mini-dock" role="alert">
          <div className="im-mini-player im-glass im-player-fallback">
            <span>Player error &mdash; Reload player</span>
            <button
              type="button"
              className="primary"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                this.props.onReset?.();
              }}
            >
              Reload player
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export const ACCENT_PRESETS = {
  sunset: { primary: '#6352FF', secondary: '#8B5CF6', glow: 'rgba(99, 82, 255, 0.36)' },
  indigo: { primary: '#6366F1', secondary: '#22D3EE', glow: 'rgba(99, 102, 241, 0.36)' },
  blue: { primary: '#38BDF8', secondary: '#14B8A6', glow: 'rgba(56, 189, 248, 0.35)' },
  violet: { primary: '#8b5cf6', secondary: '#ec4899', glow: 'rgba(139, 92, 246, 0.35)' },
  emerald: { primary: '#14B8A6', secondary: '#84CC16', glow: 'rgba(20, 184, 166, 0.35)' },
  rose: { primary: '#FB7185', secondary: '#F59E0B', glow: 'rgba(251, 113, 133, 0.35)' },
  amber: { primary: '#F59E0B', secondary: '#EC4899', glow: 'rgba(245, 158, 11, 0.35)' }
};

export const CURRENT_PREFS_VERSION = 2;

export const DEFAULT_PREFS = {
  prefsVersion: CURRENT_PREFS_VERSION,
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
  shareNewUploads: false,
  transitionMode: 'gapless',
  crossfadeSeconds: 0,
  motionIntensity: getDefaultMotionIntensity(),
  motionOverride: false
};

const VALID_THEMES = new Set(['monsoon', 'neon', 'emerald', 'dark', 'midnight', 'light']);
const VALID_VIEWS = new Set(['list', 'grid']);
const VALID_SORTS = new Set(['newest', 'recent', 'az', 'za', 'artist', 'duration', 'plays', 'favorites']);
const VALID_PAGES = new Set(['home', 'search', 'library', 'stats', 'online', 'profile']);
const VALID_LAYOUTS = new Set(['standard', 'compact']);
const VALID_TRANSITIONS = new Set(['gapless', 'crossfade', 'off']);
const VALID_SEARCH_SOURCES = new Set([
  'all', 'personal', 'global', 'youtube', 'spotify', 'audius', 'jamendo', 'itunes', 'archive'
]);
const VALID_MOTION = new Set(VALID_MOTION_LEVELS);

export function sanitizePrefs(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFS, motionIntensity: getDefaultMotionIntensity() };
  const rawVersion = Number(raw.prefsVersion || 0);
  const needsTransitionMigration = rawVersion < CURRENT_PREFS_VERSION;
  const parsedMode = VALID_TRANSITIONS.has(raw.transitionMode) ? raw.transitionMode : DEFAULT_PREFS.transitionMode;
  const transitionMode = needsTransitionMigration ? 'gapless' : parsedMode;
  const rawCrossfade = Number(raw.crossfadeSeconds);
  const crossfadeSeconds = transitionMode === 'crossfade'
    ? (Number.isFinite(rawCrossfade) ? Math.max(1, Math.min(10, Math.round(rawCrossfade))) : 4)
    : 0;
  return {
    prefsVersion: CURRENT_PREFS_VERSION,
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
    shareNewUploads: typeof raw.shareNewUploads === 'boolean' ? raw.shareNewUploads : DEFAULT_PREFS.shareNewUploads,
    transitionMode,
    crossfadeSeconds,
    motionIntensity: VALID_MOTION.has(raw.motionIntensity) ? raw.motionIntensity : getDefaultMotionIntensity(),
    motionOverride: typeof raw.motionOverride === 'boolean' ? raw.motionOverride : false
  };
}

export function loadStoredPrefs(userId) {
  try {
    const scoped = userId ? localStorage.getItem(`im-prefs-${userId}-v1`) : null;
    const raw = scoped || localStorage.getItem('im-prefs-v1');
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    const clean = sanitizePrefs(parsed);
    if (Number(parsed?.prefsVersion || 0) < CURRENT_PREFS_VERSION) {
      saveStoredPrefs(clean, userId);
    }
    return clean;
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

export function EmptyIllustration({ seed = '' }) {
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

export function BrandLogo({ size = 34, playing = false, animated = false, className = '' }) {
  const uid = useId().replace(/:/g, '');
  const baseId = `im3dBase-${uid}`;
  const glowAId = `im3dGlowA-${uid}`;
  const glowBId = `im3dGlowB-${uid}`;
  const rimId = `im3dRim-${uid}`;
  const glassId = `im3dGlass-${uid}`;
  const pearlId = `im3dPearl-${uid}`;
  const dropId = `im3dDrop-${uid}`;
  const shadowId = `im3dDropSh-${uid}`;
  const radius = Math.max(9, Math.round(size * 0.28));

  return (
    <span
      className={`im-brand-logo is-3d ${playing ? 'is-playing' : ''} ${animated ? 'is-animated' : ''} ${className}`.trim()}
      style={{ width: size, height: size, borderRadius: radius }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 128 128" width={size} height={size} fill="none" className="im-brand-svg">
        <defs>
          <radialGradient id={baseId} cx="32%" cy="22%" r="86%">
            <stop offset="0%" stopColor="#4F46E5" />
            <stop offset="42%" stopColor="#221952" />
            <stop offset="78%" stopColor="#131538" />
            <stop offset="100%" stopColor="#0B0E1D" />
          </radialGradient>
          <radialGradient id={glowAId} cx="78%" cy="82%" r="58%">
            <stop offset="0%" stopColor="#EC4899" stopOpacity="0.58" />
            <stop offset="55%" stopColor="#8B5CF6" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={glowBId} cx="22%" cy="22%" r="54%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.48" />
            <stop offset="60%" stopColor="#6352FF" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#6352FF" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={rimId} x1="16" y1="8" x2="112" y2="120" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="rgba(255,255,255,0.62)" />
            <stop offset="40%" stopColor="rgba(165,180,252,0.22)" />
            <stop offset="100%" stopColor="rgba(99,82,255,0.42)" />
          </linearGradient>
          <linearGradient id={glassId} x1="64" y1="10" x2="64" y2="66" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="rgba(255,255,255,0.34)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </linearGradient>
          <linearGradient id={pearlId} x1="42" y1="24" x2="90" y2="98" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="55%" stopColor="#EEF2FF" />
            <stop offset="100%" stopColor="#A5B4FC" />
          </linearGradient>
          <radialGradient id={dropId} cx="36%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="45%" stopColor="#BAE6FD" />
            <stop offset="85%" stopColor="#6352FF" />
            <stop offset="100%" stopColor="#4338CA" />
          </radialGradient>
          <filter id={shadowId} x="-18%" y="-18%" width="140%" height="144%">
            <feDropShadow dx="0" dy="3.5" stdDeviation="2.8" floodColor="#08061A" floodOpacity="0.65" />
          </filter>
        </defs>

        <rect x="4" y="4" width="120" height="120" rx="30" fill={`url(#${baseId})`} />
        <rect x="4" y="4" width="120" height="120" rx="30" fill={`url(#${glowAId})`} />
        <rect x="4" y="4" width="120" height="120" rx="30" fill={`url(#${glowBId})`} />
        <path d="M8 34C8 17.431 21.431 4 38 4H90C106.569 4 120 17.431 120 34V44C98 57 30 57 8 44V34Z" fill={`url(#${glassId})`} />
        <rect x="5.5" y="5.5" width="117" height="117" rx="28.5" stroke={`url(#${rimId})`} strokeWidth="2.2" />

        <circle className="im-logo-3d-ring" cx="64" cy="66" r="38" stroke="rgba(255,255,255,0.1)" strokeWidth="1.6" />
        <circle className="im-logo-3d-ring" cx="64" cy="66" r="27" stroke="rgba(56,189,248,0.18)" strokeWidth="1.4" strokeDasharray="6 5" />

        <g filter={`url(#${shadowId})`} className="im-logo-3d-emblem">
          <path
            d="M60.5 76.5V30.5C60.5 26.8 63.6 24.1 67.3 24.8C78.2 26.8 88 32.1 93.4 38.2C95.2 40.3 94.6 43.4 92.1 44.7C90.2 45.7 87.9 45.2 86.2 43.7C82.4 40.4 76.4 37.3 71 36.2V76.5C71 80.2 68 83 65.8 83C62.8 83 60.5 80.4 60.5 76.5Z"
            fill={`url(#${pearlId})`}
          />
          <path
            d="M55.2 62.5C64.4 62.5 71 68.7 71 77.6C71 87.6 62.6 94.8 51.8 94.8C41.2 94.8 34 88.2 34 79.4C34 70.1 42.6 62.5 55.2 62.5Z"
            fill={`url(#${pearlId})`}
          />
          <ellipse cx="47" cy="73.5" rx="7.2" ry="4.2" transform="rotate(-24 47 73.5)" fill="rgba(255,255,255,0.72)" />
          <g className="im-logo-3d-drop">
            <path
              d="M87.5 53C87.5 53 77.5 65.4 77.5 72.6C77.5 78.2 82 82.6 87.5 82.6C93 82.6 97.5 78.2 97.5 72.6C97.5 65.4 87.5 53 87.5 53Z"
              fill={`url(#${dropId})`}
            />
            <ellipse cx="84.4" cy="70.2" rx="2.3" ry="4.4" transform="rotate(-14 84.4 70.2)" fill="rgba(255,255,255,0.78)" />
          </g>
        </g>
      </svg>
    </span>
  );
}

function renderArtworkMotif(patternType) {
  switch (patternType) {
    case 0: // Vinyl rings
      return (
        <g stroke="rgba(255,255,255,0.24)" strokeWidth="1.4" fill="none">
          <circle cx="32" cy="32" r="24" />
          <circle cx="32" cy="32" r="18" strokeOpacity="0.18" />
          <circle cx="32" cy="32" r="12" strokeOpacity="0.3" />
          <circle cx="32" cy="32" r="4" fill="rgba(255,255,255,0.16)" stroke="none" />
        </g>
      );
    case 1: // Sound waves
      return (
        <g stroke="rgba(255,255,255,0.25)" strokeWidth="2" fill="none" strokeLinecap="round">
          <path d="M4 44 C14 34, 24 52, 34 40 C44 28, 52 46, 60 36" />
          <path d="M4 32 C14 22, 24 40, 34 28 C44 16, 52 34, 60 24" strokeOpacity="0.2" />
          <path d="M4 20 C14 12, 24 28, 34 16 C44 6, 52 22, 60 12" strokeOpacity="0.14" />
        </g>
      );
    case 2: // Monsoon rain streaks
      return (
        <g stroke="rgba(255,255,255,0.26)" strokeWidth="1.8" strokeLinecap="round">
          <line x1="12" y1="8" x2="6" y2="24" />
          <line x1="26" y1="6" x2="18" y2="28" strokeOpacity="0.22" />
          <line x1="42" y1="10" x2="35" y2="26" />
          <line x1="56" y1="12" x2="48" y2="34" strokeOpacity="0.2" />
          <line x1="16" y1="36" x2="9" y2="54" strokeOpacity="0.22" />
          <line x1="50" y1="40" x2="44" y2="56" />
        </g>
      );
    case 3: // Mandala / geometric petals
      return (
        <g stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" fill="none">
          <circle cx="32" cy="32" r="22" strokeDasharray="3 4" />
          <circle cx="32" cy="32" r="15" />
          <circle cx="32" cy="10" r="2.2" fill="rgba(255,255,255,0.28)" stroke="none" />
          <circle cx="54" cy="32" r="2.2" fill="rgba(255,255,255,0.28)" stroke="none" />
          <circle cx="32" cy="54" r="2.2" fill="rgba(255,255,255,0.28)" stroke="none" />
          <circle cx="10" cy="32" r="2.2" fill="rgba(255,255,255,0.28)" stroke="none" />
        </g>
      );
    case 4: // Equaliser bars backdrop
      return (
        <g fill="rgba(255,255,255,0.2)">
          <rect x="8" y="34" width="4" height="22" rx="2" />
          <rect x="15" y="22" width="4" height="34" rx="2" />
          <rect x="22" y="28" width="4" height="28" rx="2" />
          <rect x="38" y="26" width="4" height="30" rx="2" />
          <rect x="45" y="18" width="4" height="38" rx="2" />
          <rect x="52" y="32" width="4" height="24" rx="2" />
        </g>
      );
    default: // 5: Sunburst horizon
      return (
        <g stroke="rgba(255,255,255,0.24)" strokeWidth="1.4" strokeLinecap="round">
          <circle cx="32" cy="44" r="18" fill="rgba(255,255,255,0.12)" stroke="none" />
          <line x1="32" y1="6" x2="32" y2="16" />
          <line x1="12" y1="14" x2="19" y2="21" />
          <line x1="52" y1="14" x2="45" y2="21" />
          <line x1="6" y1="30" x2="14" y2="32" />
          <line x1="58" y1="30" x2="50" y2="32" />
        </g>
      );
  }
}

export const TrackArtwork = memo(function TrackArtwork({ track, size = 44, className = '', onArtworkResolved }) {
  const hostRef = useRef(null);
  const directArt = track?.artwork || '';
  const initialCached = directArt || getCachedTrackArtwork(track);
  const [resolvedUrl, setResolvedUrl] = useState(initialCached);
  const [imgFailed, setImgFailed] = useState(false);

  const label = track?.title || track?.filename || track?.artist || 'Isai Mazhai';
  const token = getSongVisualToken(`${label} ${track?.artist || ''}`);
  const cornerRadius = size >= 40 ? 12 : Math.max(8, Math.round(size * 0.25));

  useEffect(() => {
    setImgFailed(false);
    if (directArt) {
      setResolvedUrl(directArt);
      return;
    }
    const cached = getCachedTrackArtwork(track);
    setResolvedUrl(cached || '');
    if (cached || !track) return;

    let cancelled = false;
    const runLookup = () => {
      lookupItunesCover(track).then(url => {
        if (!cancelled && url) {
          setResolvedUrl(url);
          onArtworkResolved?.(url, track);
        }
      });
    };

    if (size >= 96 || typeof IntersectionObserver === 'undefined') {
      runLookup();
      return () => { cancelled = true; };
    }

    const node = hostRef.current;
    if (!node) {
      runLookup();
      return () => { cancelled = true; };
    }

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          observer.disconnect();
          runLookup();
        }
      },
      { rootMargin: '120px' }
    );
    observer.observe(node);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [track?.id, track?.title, track?.filename, track?.artist, directArt, size]);

  if (resolvedUrl && !imgFailed) {
    return (
      <img
        ref={hostRef}
        src={resolvedUrl}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setImgFailed(true)}
        className={`im-artwork-img ${className}`.trim()}
        style={{ width: size, height: size, borderRadius: cornerRadius }}
      />
    );
  }

  return (
    <div
      ref={hostRef}
      className={`im-artwork-fallback im-pattern-${token.patternType} ${className}`.trim()}
      style={{
        width: size,
        height: size,
        borderRadius: cornerRadius,
        background: `linear-gradient(${token.angle}deg, ${token.c1} 0%, ${token.c2} 54%, ${token.c3} 100%)`
      }}
      aria-hidden="true"
    >
      <svg
        className="im-artwork-motif"
        viewBox="0 0 64 64"
        width={size}
        height={size}
        fill="none"
      >
        {renderArtworkMotif(token.patternType)}
        <path
          d="M27.5 41.5V22.8l14.5-3.4v16.5"
          stroke="rgba(255,255,255,0.9)"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="24" cy="42.5" r="4.2" fill="rgba(255,255,255,0.9)" />
        <circle cx="38.5" cy="39" r="4.2" fill="rgba(255,255,255,0.9)" />
      </svg>
    </div>
  );
});
