import { useEffect, useState } from 'react';

export const VALID_MOTION_LEVELS = ['off', 'smooth', 'balanced', 'extreme'];

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function isTouchOrMobileDevice() {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(hover: none), (pointer: coarse)')?.matches;
  return Boolean(coarse || window.innerWidth <= 860);
}

export function isLowSpecDevice() {
  if (typeof navigator === 'undefined') return false;
  const mem = Number(navigator.deviceMemory);
  const cores = Number(navigator.hardwareConcurrency);
  return (Number.isFinite(mem) && mem > 0 && mem <= 4) || (Number.isFinite(cores) && cores > 0 && cores <= 4);
}

export function getDefaultMotionIntensity() {
  if (prefersReducedMotion()) return 'off';
  if (isTouchOrMobileDevice() || isLowSpecDevice()) return 'smooth';
  return 'balanced';
}

export function normalizeMotionIntensity(val) {
  return VALID_MOTION_LEVELS.includes(val) ? val : getDefaultMotionIntensity();
}

export function getParticleCap(mode = 'balanced', isMobile = false) {
  if (mode === 'off' || mode === 'smooth') return 0;
  const base = mode === 'extreme' ? 120 : 30;
  return isMobile ? Math.floor(base / 2) : base;
}

export function clampParticleCount(requested, mode = 'balanced', isMobile = false) {
  const cap = getParticleCap(mode, isMobile);
  if (cap <= 0) return 0;
  return Math.max(0, Math.min(Number(requested) || cap, cap));
}

// ==========================================================================
// Shared Motion Hub: single requestAnimationFrame loop + single IntersectionObserver
// ==========================================================================
const subscribers = new Map();
const modeListeners = new Set();
let rafId = 0;
let lastFrameTime = 0;
let currentMode = getDefaultMotionIntensity();
let currentOverride = false;
let tabHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;
let fpsWatchCallback = null;
let lowFpsAccumMs = 0;
let fpsSampleCount = 0;
let fpsLastReport = 0;
let lastMeasuredFps = 60;
let sharedObserver = null;
const visibilityCallbacks = new Map();
let lifecycleBound = false;

function ensureLifecycleListeners() {
  if (lifecycleBound || typeof document === 'undefined' || typeof window === 'undefined') return;
  lifecycleBound = true;
  const onVis = () => {
    tabHidden = Boolean(document.hidden);
    if (tabHidden) {
      stopLoop();
      lowFpsAccumMs = 0;
    } else {
      ensureLoop();
    }
    notifyModeListeners();
  };
  document.addEventListener('visibilitychange', onVis);
  const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  if (mq?.addEventListener) {
    mq.addEventListener('change', notifyModeListeners);
  }
  window.addEventListener?.('resize', notifyModeListeners, { passive: true });
}

function getEffectiveMode(rawMode = currentMode) {
  if (prefersReducedMotion() && !currentOverride) return 'off';
  return VALID_MOTION_LEVELS.includes(rawMode) ? rawMode : 'smooth';
}

function notifyModeListeners() {
  modeListeners.forEach((fn) => {
    try { fn(); } catch {}
  });
}

function stopLoop() {
  if (rafId && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(rafId);
  }
  rafId = 0;
  lastFrameTime = 0;
}

function hasActiveSubscriber() {
  for (const sub of subscribers.values()) {
    if (sub.active && sub.visible !== false) return true;
  }
  return false;
}

function tick(now) {
  rafId = 0;
  const eff = getEffectiveMode();
  if (tabHidden || eff === 'off' || eff === 'smooth' || !hasActiveSubscriber()) {
    lastFrameTime = 0;
    return;
  }
  const dt = lastFrameTime ? Math.min(100, Math.max(0, now - lastFrameTime)) : 16.67;
  lastFrameTime = now;

  // Lightweight FPS monitor for auto-downgrade (extreme -> balanced -> smooth when <40fps for 3s)
  if (dt > 0 && dt < 250) {
    const instFps = 1000 / dt;
    lastMeasuredFps = lastMeasuredFps * 0.85 + instFps * 0.15;
    fpsSampleCount++;
    if (fpsSampleCount > 12 && (eff === 'extreme' || eff === 'balanced') && fpsWatchCallback) {
      if (instFps < 40) {
        lowFpsAccumMs += dt;
        if (lowFpsAccumMs >= 3000 && now - fpsLastReport > 10000) {
          fpsLastReport = now;
          lowFpsAccumMs = 0;
          try { fpsWatchCallback(Math.round(lastMeasuredFps), eff === 'extreme' ? 'balanced' : 'smooth'); } catch {}
        }
      } else if (instFps >= 45) {
        lowFpsAccumMs = Math.max(0, lowFpsAccumMs - dt * 0.5);
      }
    } else {
      lowFpsAccumMs = 0;
    }
  }

  for (const sub of subscribers.values()) {
    if (sub.active && sub.visible !== false) {
      try { sub.fn(now, dt); } catch {}
    }
  }

  if (!tabHidden && getEffectiveMode() !== 'off' && hasActiveSubscriber()) {
    rafId = requestAnimationFrame(tick);
  } else {
    lastFrameTime = 0;
  }
}

function ensureLoop() {
  ensureLifecycleListeners();
  if (!rafId && typeof requestAnimationFrame === 'function' && !tabHidden && getEffectiveMode() !== 'off' && hasActiveSubscriber()) {
    lastFrameTime = 0;
    rafId = requestAnimationFrame(tick);
  }
}

export function setMotionHubMode(mode, override = currentOverride) {
  currentOverride = Boolean(override);
  currentMode = normalizeMotionIntensity(mode);
  if (typeof document !== 'undefined') {
    const eff = getEffectiveMode(currentMode);
    document.documentElement.setAttribute('data-motion', eff);
    document.documentElement.toggleAttribute('data-motion-override', currentOverride);
  }
  if (getEffectiveMode(currentMode) === 'off') {
    stopLoop();
  } else {
    ensureLoop();
  }
  notifyModeListeners();
}

export function setFpsDowngradeHandler(cb) {
  fpsWatchCallback = typeof cb === 'function' ? cb : null;
}

export function getLastMeasuredFps() {
  return Math.round(lastMeasuredFps);
}

let nextSubId = 1;
export function registerCanvasTask(fn, { active = true, element = null } = {}) {
  ensureLifecycleListeners();
  const id = nextSubId++;
  const entry = { id, fn, active: Boolean(active), visible: true, unobserve: null };
  subscribers.set(id, entry);

  if (element) {
    entry.unobserve = observeVisibility(element, (isVisible) => {
      entry.visible = isVisible;
      if (isVisible && entry.active) ensureLoop();
      else if (!hasActiveSubscriber()) stopLoop();
    });
  }

  if (entry.active && entry.visible) ensureLoop();

  return {
    setActive(nextActive) {
      entry.active = Boolean(nextActive);
      if (entry.active && entry.visible) ensureLoop();
      else if (!hasActiveSubscriber()) stopLoop();
    },
    destroy() {
      if (entry.unobserve) entry.unobserve();
      subscribers.delete(id);
      if (!hasActiveSubscriber()) stopLoop();
    }
  };
}

export function observeVisibility(el, cb) {
  if (!el || typeof IntersectionObserver !== 'function') {
    cb(true);
    return () => {};
  }
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const handler = visibilityCallbacks.get(entry.target);
        if (handler) handler(entry.isIntersecting);
      }
    }, { rootMargin: '60px' });
  }
  visibilityCallbacks.set(el, cb);
  sharedObserver.observe(el);
  return () => {
    visibilityCallbacks.delete(el);
    sharedObserver?.unobserve(el);
  };
}

export function useMotion() {
  const [snap, setSnap] = useState(() => {
    const mobile = typeof window !== 'undefined' ? window.innerWidth <= 860 : false;
    const eff = getEffectiveMode(currentMode);
    return {
      raw: currentMode,
      effective: eff,
      isOff: eff === 'off',
      isSmooth: eff === 'smooth',
      isLowEffect: eff === 'off' || eff === 'smooth',
      isBalanced: eff === 'balanced',
      isExtreme: eff === 'extreme',
      isMobile: mobile,
      hidden: tabHidden,
      prefersReduced: prefersReducedMotion(),
      maxParticles: getParticleCap(eff, mobile)
    };
  });

  useEffect(() => {
    ensureLifecycleListeners();
    const update = () => {
      const mobile = typeof window !== 'undefined' ? window.innerWidth <= 860 : false;
      const eff = getEffectiveMode(currentMode);
      const next = {
        raw: currentMode,
        effective: eff,
        isOff: eff === 'off',
        isSmooth: eff === 'smooth',
        isLowEffect: eff === 'off' || eff === 'smooth',
        isBalanced: eff === 'balanced',
        isExtreme: eff === 'extreme',
        isMobile: mobile,
        hidden: tabHidden,
        prefersReduced: prefersReducedMotion(),
        maxParticles: getParticleCap(eff, mobile)
      };
      setSnap((prev) => (
        prev.raw === next.raw &&
        prev.effective === next.effective &&
        prev.isMobile === next.isMobile &&
        prev.hidden === next.hidden &&
        prev.prefersReduced === next.prefersReduced
          ? prev
          : next
      ));
    };
    update();
    modeListeners.add(update);
    return () => modeListeners.delete(update);
  }, []);

  return snap;
}

// ==========================================================================
// Fly-to-queue visual feedback (GPU-accelerated fixed clone, auto cleanup)
// ==========================================================================
export function triggerFlyToQueue(sourceEl, artworkUrl = '', accentColor = '#6366F1') {
  if (typeof document === 'undefined' || getEffectiveMode() === 'off') return;
  const target = document.querySelector('[data-im-queue-target]');
  if (!target) return;

  const endRect = target.getBoundingClientRect();
  if (!endRect.width && !endRect.height) return;

  const startRect = sourceEl?.getBoundingClientRect
    ? sourceEl.getBoundingClientRect()
    : { left: window.innerWidth * 0.45, top: window.innerHeight * 0.55, width: 36, height: 36 };

  const dx = (endRect.left + endRect.width / 2) - (startRect.left + Math.min(startRect.width, 40) / 2);
  const dy = (endRect.top + endRect.height / 2) - (startRect.top + Math.min(startRect.height, 40) / 2);

  const orb = document.createElement('div');
  orb.className = 'im-fly-queue-orb';
  orb.style.left = `${Math.round(startRect.left)}px`;
  orb.style.top = `${Math.round(startRect.top)}px`;
  if (artworkUrl) {
    orb.style.backgroundImage = `url("${artworkUrl.replace(/"/g, '%22')}")`;
  } else {
    orb.style.background = `linear-gradient(135deg, ${accentColor}, #22D3EE)`;
    orb.textContent = '\u266B';
  }
  document.body.appendChild(orb);

  requestAnimationFrame(() => {
    orb.style.transform = `translate3d(${Math.round(dx)}px, ${Math.round(dy)}px, 0) scale(0.42)`;
    orb.style.opacity = '0.2';
  });

  const finish = () => {
    orb.remove();
    target.classList.remove('is-queue-bump');
    void target.offsetWidth;
    target.classList.add('is-queue-bump');
    setTimeout(() => target.classList.remove('is-queue-bump'), 460);
  };
  setTimeout(finish, 460);
}

// ==========================================================================
// Global delegated interaction motion (ripple, magnetic buttons, 3D card tilt,
// scroll state, and slider drag shimmer) with zero per-item listeners.
// ==========================================================================
export function mountGlobalMotionInteractions() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return () => {};

  let moveRaf = 0;
  let lastMagEl = null;
  let lastTiltEl = null;
  let activeRangeEl = null;
  let tooltipTimer = 0;
  let tooltipHost = null;
  let tooltipEl = null;

  const isTouchOnly = window.matchMedia?.('(hover: none)').matches;

  const hideTooltip = () => {
    clearTimeout(tooltipTimer);
    tooltipTimer = 0;
    tooltipHost = null;
    if (tooltipEl) tooltipEl.classList.remove('is-visible');
  };

  const onPointerOver = (e) => {
    if (isTouchOnly) return;
    const host = e.target?.closest?.('[title], [data-im-title]');
    if (!host) return;
    const raw = host.getAttribute('title');
    if (raw) {
      host.setAttribute('data-im-title', raw);
      host.removeAttribute('title');
    }
    const text = host.getAttribute('data-im-title');
    if (!text) return;

    const inSidebar = Boolean(host.closest('.sidebar'));
    const isCollapsed = Boolean(document.querySelector('.layout.is-sidebar-collapsed'));
    if (inSidebar && !isCollapsed) {
      const labelEl = host.querySelector('.im-folder-label, span:not(.im-side-ico):not(.im-side-row-actions):not(.im-side-count)') || host;
      const truncated = labelEl.scrollWidth > labelEl.clientWidth + 1;
      if (!truncated) {
        hideTooltip();
        return;
      }
    }

    if (tooltipHost === host) return;
    hideTooltip();
    tooltipHost = host;
    const delayMs = inSidebar ? 300 : 150;
    tooltipTimer = setTimeout(() => {
      if (!tooltipHost || !document.contains(tooltipHost)) return;
      if (!tooltipEl) {
        tooltipEl = document.createElement('div');
        tooltipEl.id = 'im-tooltip';
        tooltipEl.className = 'im-tooltip';
        tooltipEl.setAttribute('role', 'tooltip');
        document.body.appendChild(tooltipEl);
      }
      tooltipEl.textContent = text;
      tooltipEl.classList.remove('is-below', 'is-right');
      tooltipEl.classList.add('is-visible');
      const r = tooltipHost.getBoundingClientRect();
      const tr = tooltipEl.getBoundingClientRect();
      const vw = window.innerWidth || 1200;
      const vh = window.innerHeight || 800;

      if (inSidebar) {
        tooltipEl.classList.add('is-right');
        const rightSpace = vw - r.right - 16;
        const left = rightSpace >= tr.width ? r.right + 8 : Math.max(8, vw - tr.width - 8);
        const top = Math.max(8, Math.min(vh - tr.height - 8, r.top + r.height / 2));
        tooltipEl.style.left = `${Math.round(left)}px`;
        tooltipEl.style.top = `${Math.round(top)}px`;
        return;
      }

      const left = Math.max(8 + tr.width / 2, Math.min(vw - 8 - tr.width / 2, r.left + r.width / 2));
      let top = r.top - tr.height - 10;
      if (top < 8) {
        top = r.bottom + 10;
        tooltipEl.classList.add('is-below');
      }
      tooltipEl.style.left = `${Math.round(left)}px`;
      tooltipEl.style.top = `${Math.round(top)}px`;
    }, delayMs);
  };

  const onPointerOut = (e) => {
    if (!tooltipHost) return;
    const next = e.relatedTarget;
    if (next && tooltipHost.contains(next)) return;
    hideTooltip();
  };

  const clearMag = () => {
    if (lastMagEl) {
      lastMagEl.style.removeProperty('--mag-x');
      lastMagEl.style.removeProperty('--mag-y');
      lastMagEl.removeAttribute('data-im-mag');
      lastMagEl = null;
    }
  };

  const clearTilt = () => {
    if (lastTiltEl) {
      lastTiltEl.style.removeProperty('--card-rx');
      lastTiltEl.style.removeProperty('--card-ry');
      lastTiltEl.removeAttribute('data-im-tilt');
      lastTiltEl = null;
    }
  };

  const onPointerDown = (e) => {
    const mode = getEffectiveMode();
    const rangeTarget = e.target?.closest?.('input[type="range"]');
    if (rangeTarget) {
      activeRangeEl = rangeTarget;
      rangeTarget.classList.add('is-dragging');
      return;
    }
    if (mode === 'off') return;
    const btn = e.target?.closest?.('button.primary, button.im-np-play-btn, button.im-mini-play, button.im-hero-spot-play, button.im-header-pill, .im-nav-item, .song');
    if (!btn || btn.disabled) return;
    const rect = btn.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    const ripple = document.createElement('span');
    ripple.className = 'im-btn-ripple';
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;
    btn.appendChild(ripple);
    setTimeout(() => ripple.remove(), 480);

    if (btn.classList.contains('im-play-morph')) {
      btn.classList.remove('is-shockwave');
      void btn.offsetWidth;
      btn.classList.add('is-shockwave');
      setTimeout(() => btn.classList.remove('is-shockwave'), 520);
    }
  };

  const onPointerUp = () => {
    if (activeRangeEl) {
      activeRangeEl.classList.remove('is-dragging');
      activeRangeEl = null;
    }
  };

  const onPointerMove = (e) => {
    if (getEffectiveMode() !== 'extreme' || window.innerWidth <= 768) {
      clearMag();
      clearTilt();
      return;
    }
    const cx = e.clientX;
    const cy = e.clientY;
    const target = e.target;
    if (moveRaf) return;
    moveRaf = requestAnimationFrame(() => {
      moveRaf = 0;
      const magEl = target?.closest?.('.primary, .im-hero-spot-play, .im-np-play-btn, .im-mini-play, .im-card-play');
      if (magEl !== lastMagEl) clearMag();
      if (magEl) {
        const r = magEl.getBoundingClientRect();
        const dx = ((cx - (r.left + r.width / 2)) / Math.max(1, r.width / 2)) * 4.5;
        const dy = ((cy - (r.top + r.height / 2)) / Math.max(1, r.height / 2)) * 4.5;
        magEl.style.setProperty('--mag-x', `${dx.toFixed(1)}px`);
        magEl.style.setProperty('--mag-y', `${dy.toFixed(1)}px`);
        magEl.setAttribute('data-im-mag', '1');
        lastMagEl = magEl;
      }

      const cardEl = target?.closest?.('.im-home-card, .song.is-grid-card, .im-online-card');
      if (cardEl !== lastTiltEl) clearTilt();
      if (cardEl) {
        const r = cardEl.getBoundingClientRect();
        const nx = (cx - r.left) / Math.max(1, r.width);
        const ny = (cy - r.top) / Math.max(1, r.height);
        cardEl.style.setProperty('--card-rx', `${((0.5 - ny) * 6.5).toFixed(2)}deg`);
        cardEl.style.setProperty('--card-ry', `${((nx - 0.5) * 6.5).toFixed(2)}deg`);
        cardEl.setAttribute('data-im-tilt', '1');
        lastTiltEl = cardEl;
      }
    });
  };

  let scrollRaf = 0;
  const onScroll = () => {
    hideTooltip();
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      const sy = window.scrollY || 0;
      document.documentElement.toggleAttribute('data-scrolled', sy > 14);
      document.documentElement.style.setProperty('--scroll-y', `${Math.min(400, Math.round(sy))}px`);
    });
  };

  const onPointerLeaveDoc = () => { clearMag(); clearTilt(); hideTooltip(); };
  const onPointerDownHideTip = (e) => { hideTooltip(); onPointerDown(e); };

  onScroll();
  document.addEventListener('pointerdown', onPointerDownHideTip, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerover', onPointerOver, { passive: true });
  document.addEventListener('pointerout', onPointerOut, { passive: true });
  document.addEventListener('pointerleave', onPointerLeaveDoc, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });

  return () => {
    if (moveRaf) cancelAnimationFrame(moveRaf);
    if (scrollRaf) cancelAnimationFrame(scrollRaf);
    hideTooltip();
    if (tooltipEl) { tooltipEl.remove(); tooltipEl = null; }
    clearMag();
    clearTilt();
    document.removeEventListener('pointerdown', onPointerDownHideTip);
    window.removeEventListener('pointerup', onPointerUp);
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerover', onPointerOver);
    document.removeEventListener('pointerout', onPointerOut);
    document.removeEventListener('pointerleave', onPointerLeaveDoc);
    window.removeEventListener('scroll', onScroll);
  };
}

export function navigateWithTransition(direction = 'forward', applyFn) {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-nav-dir', direction === 'back' ? 'back' : 'forward');
  }
  // Instant unmount + <=180ms CSS opacity/transform entrance (no full-viewport ViewTransition stall)
  applyFn?.();
}

export function observeScrollReveals() {
  if (typeof document === 'undefined' || typeof IntersectionObserver !== 'function') return () => {};
  const targets = document.querySelectorAll('.im-home-section, .im-pref-card');
  if (!targets.length) return () => {};

  if (typeof CSS !== 'undefined' && CSS.supports?.('animation-timeline: view()')) {
    targets.forEach((el) => el.classList.add('is-in-view'));
    return () => {};
  }

  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-in-view');
        io.unobserve(entry.target);
      }
    }
  }, { rootMargin: '0px 0px -30px 0px', threshold: 0.05 });

  targets.forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.top < (window.innerHeight || 800)) {
      el.classList.add('is-in-view');
    } else {
      io.observe(el);
    }
  });
  return () => io.disconnect();
}
