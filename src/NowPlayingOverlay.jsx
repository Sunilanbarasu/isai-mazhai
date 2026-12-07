import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown, ChevronUp, Disc3, GripVertical, Heart, Languages, ListMusic, ListPlus,
  Mic2, MoreHorizontal, Pause, Play, Plus, Repeat, Repeat1, Shuffle, SkipBack, SkipForward,
  Volume2, VolumeX, X
} from 'lucide-react';
import { TrackArtwork, formatDuration } from './UiKit.jsx';
import {
  cleanTrackTitle, hasTamilScript, parseLrcLyrics, transliterateTamilToLatin
} from './utils/metadata.js';
import RainCanvas from './components/RainCanvas.jsx';
import { clampParticleCount, registerCanvasTask, useMotion } from './utils/motion.js';
import { usePlaybackTime } from './utils/playbackClock.js';

export default function NowPlayingOverlay({
  open,
  onClose,
  current,
  source,
  sourceLabel,
  palette,
  dynamicBgEnabled,
  playing,
  duration,
  bufferedPercent = 0,
  volume,
  muted,
  shuffle,
  repeatMode,
  queueCount,
  smartQueue = [],
  songs = [],
  getTrackSource,
  getSourceBadgeLabel,
  analyserNode = null,
  showLyricsByDefault,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFav,
  onAddToQueue,
  onAddToPlaylist,
  onPlayQueueItem,
  onMoveQueueItem,
  onRemoveQueueItem,
  onClearQueue,
  onShuffleQueue,
  onEditLyrics,
  onOpenYouTubeVideo,
  onOpenContextMenu
}) {
  const [lyricsOpen, setLyricsOpen] = useState(Boolean(showLyricsByDefault));
  const [transliterate, setTransliterate] = useState(false);
  const [queueDrawerOpen, setQueueDrawerOpen] = useState(false);
  const [dragIdx, setDragIdx] = useState(null);
  const [dragOverIdx, setDragOverIdx] = useState(null);
  const [seekHover, setSeekHover] = useState(null);
  const [useLiveSpectrum, setUseLiveSpectrum] = useState(false);
  const canvasRef = useRef(null);
  const ringCanvasRef = useRef(null);
  const artFrameRef = useRef(null);
  const particleCanvasRef = useRef(null);
  const audioLevelRef = useRef(0.15);
  const motion = useMotion();
  const currentTime = usePlaybackTime(open);

  useEffect(() => {
    if (open) {
      setLyricsOpen(Boolean(showLyricsByDefault && current?.lyrics));
      setTransliterate(false);
    } else {
      setQueueDrawerOpen(false);
    }
  }, [open, current?.id, showLyricsByDefault]);

  useEffect(() => {
    const clearCanvases = () => {
      if (artFrameRef.current) artFrameRef.current.style.setProperty('--bass-scale', '1');
      const bc = canvasRef.current;
      const rc = ringCanvasRef.current;
      if (bc) bc.getContext('2d')?.clearRect(0, 0, bc.width, bc.height);
      if (rc) rc.getContext('2d')?.clearRect(0, 0, rc.width, rc.height);
    };

    if (!open || !playing || motion.isOff) {
      setUseLiveSpectrum(false);
      audioLevelRef.current = playing ? 0.25 : 0.08;
      clearCanvases();
      return;
    }

    const canvas = canvasRef.current;
    const ringCanvas = ringCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    const rCtx = ringCanvas?.getContext('2d');
    if (!ctx && !rCtx) return;

    const barCount = 28;
    const ringBars = 48;
    const barPeaks = new Float32Array(barCount);
    const ringPeaks = new Float32Array(ringBars);
    const canReadLive = Boolean(analyserNode) && source !== 'youtube' && source !== 'spotify';
    const bins = canReadLive ? new Uint8Array(analyserNode.frequencyBinCount) : null;
    let nonZeroFrames = 0;
    let zeroStreak = 0;
    let smoothedBass = 0;

    const task = registerCanvasTask((now, dt) => {
      const c1 = palette?.[0] || '#6366F1';
      const c2 = palette?.[1] || '#22D3EE';
      const decay = 0.018 * Math.min(2.4, dt / 16.67);
      let hasLivePcm = false;
      let bassNorm = 0;
      let totalEnergy = 0;

      if (bins && analyserNode) {
        analyserNode.getByteFrequencyData(bins);
        for (let i = 0; i < bins.length; i++) totalEnergy += bins[i];
        if (totalEnergy > 0) {
          hasLivePcm = true;
          nonZeroFrames++;
          zeroStreak = 0;
          audioLevelRef.current = Math.min(1, totalEnergy / (bins.length * 190));
          bassNorm = Math.min(1, (bins[0] + bins[1] + (bins[2] || 0)) / (3 * 240));
          if (nonZeroFrames === 2) setUseLiveSpectrum(true);
        } else {
          zeroStreak++;
          if (zeroStreak > 45) setUseLiveSpectrum(false);
        }
      }

      if (!hasLivePcm) {
        const t = now * 0.004;
        bassNorm = 0.38 + 0.32 * Math.sin(t * 1.45) * Math.sin(t * 0.65);
        audioLevelRef.current = 0.26 + bassNorm * 0.35;
      }

      smoothedBass = smoothedBass * 0.72 + bassNorm * 0.28;
      if (artFrameRef.current) {
        artFrameRef.current.style.setProperty('--bass-scale', (1 + smoothedBass * 0.03).toFixed(4));
      }

      // 1. Mirrored vertical bar spectrum below cover with peak-hold caps
      if (ctx && canvas) {
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);
        const half = barCount / 2;
        const gap = 3;
        const barWidth = Math.max(2, (w - (barCount - 1) * gap) / barCount);
        const step = bins ? Math.max(1, Math.floor(bins.length / half)) : 1;

        for (let hIdx = 0; hIdx < half; hIdx++) {
          let val;
          if (hasLivePcm && bins) {
            val = bins[Math.min(bins.length - 1, hIdx * step)] / 255;
          } else {
            const wave = Math.sin(now * 0.0055 - hIdx * 0.48) * 0.35 + Math.cos(now * 0.0032 + hIdx * 0.7) * 0.25 + 0.42;
            val = Math.max(0.08, Math.min(0.95, wave * (1 - hIdx * 0.045)));
          }

          const mirrorPositions = [half - 1 - hIdx, half + hIdx];
          for (const pos of mirrorPositions) {
            barPeaks[pos] = Math.max(val, barPeaks[pos] - decay);
            const barH = Math.max(3, Math.round(val * (h - 6)));
            const x = pos * (barWidth + gap);
            const y = h - barH;
            const grad = ctx.createLinearGradient(0, y, 0, h);
            grad.addColorStop(0, c2);
            grad.addColorStop(1, c1);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.roundRect?.(x, y, barWidth, barH, 3);
            if (!ctx.roundRect) ctx.rect(x, y, barWidth, barH);
            ctx.fill();

            // Peak-hold cap
            const capY = Math.max(1, h - Math.round(barPeaks[pos] * (h - 6)) - 3);
            ctx.fillStyle = '#E9EDFA';
            ctx.fillRect(x, capY, barWidth, 2);
          }
        }
      }

      // 2. Circular mirrored spectrum around cover art with peak-hold caps
      if (rCtx && ringCanvas && !motion.isOff) {
        const rw = ringCanvas.width;
        const rh = ringCanvas.height;
        const cx = rw / 2;
        const cy = rh / 2;
        const baseR = Math.min(rw, rh) * 0.43;
        const maxLen = Math.min(rw, rh) * 0.065;
        rCtx.clearRect(0, 0, rw, rh);
        const halfRing = ringBars / 2;

        for (let i = 0; i < ringBars; i++) {
          const symIdx = i < halfRing ? i : ringBars - 1 - i;
          let val;
          if (hasLivePcm && bins) {
            val = bins[Math.min(bins.length - 1, Math.floor((symIdx / halfRing) * bins.length))] / 255;
          } else {
            val = 0.25 + 0.55 * Math.abs(Math.sin(now * 0.004 + symIdx * 0.38));
          }
          ringPeaks[i] = Math.max(val, ringPeaks[i] - decay * 0.85);
          const angle = (i / ringBars) * Math.PI * 2 - Math.PI / 2;
          const len = Math.max(3, val * maxLen);
          const x1 = cx + Math.cos(angle) * baseR;
          const y1 = cy + Math.sin(angle) * baseR;
          const x2 = cx + Math.cos(angle) * (baseR + len);
          const y2 = cy + Math.sin(angle) * (baseR + len);

          rCtx.strokeStyle = i % 2 === 0 ? c2 : c1;
          rCtx.lineWidth = 2.5;
          rCtx.lineCap = 'round';
          rCtx.beginPath();
          rCtx.moveTo(x1, y1);
          rCtx.lineTo(x2, y2);
          rCtx.stroke();

          const capR = baseR + ringPeaks[i] * maxLen + 3;
          rCtx.fillStyle = 'rgba(255,255,255,0.85)';
          rCtx.beginPath();
          rCtx.arc(cx + Math.cos(angle) * capR, cy + Math.sin(angle) * capR, 1.4, 0, Math.PI * 2);
          rCtx.fill();
        }
      }
    }, { active: true, element: canvas || ringCanvas });

    return () => {
      task.destroy();
      clearCanvases();
    };
  }, [open, playing, source, analyserNode, motion.isOff, palette]);

  useEffect(() => {
    const pCanvas = particleCanvasRef.current;
    if (!open || !playing || motion.isOff || !pCanvas) return;
    const ctx = pCanvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      pCanvas.width = Math.max(1, pCanvas.parentElement?.clientWidth || window.innerWidth);
      pCanvas.height = Math.max(1, pCanvas.parentElement?.clientHeight || window.innerHeight);
    };
    resize();

    const pCount = clampParticleCount(motion.isExtreme ? 44 : 18, motion.effective, motion.isMobile);
    const particles = Array.from({ length: pCount }, () => ({
      x: Math.random() * pCanvas.width,
      y: Math.random() * pCanvas.height,
      r: 1.4 + Math.random() * 2.6,
      vy: 0.25 + Math.random() * 0.55,
      vx: (Math.random() - 0.5) * 0.28,
      alpha: 0.16 + Math.random() * 0.28,
      phase: Math.random() * Math.PI * 2
    }));

    const task = registerCanvasTask((_now, dt) => {
      const w = pCanvas.width;
      const h = pCanvas.height;
      const boost = 1 + (audioLevelRef.current || 0.2) * 2.6;
      const stepScale = Math.min(2.4, dt / 16.67) * boost;
      ctx.clearRect(0, 0, w, h);
      for (const p of particles) {
        p.phase += 0.025 * stepScale;
        p.y -= p.vy * stepScale;
        p.x += (p.vx + Math.sin(p.phase) * 0.18) * stepScale;
        if (p.y < -12) {
          p.y = h + 10;
          p.x = Math.random() * w;
        }
        ctx.fillStyle = `rgba(255, 255, 255, ${(p.alpha * (0.65 + 0.35 * Math.sin(p.phase))).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }, { active: true, element: pCanvas });

    window.addEventListener('resize', resize, { passive: true });
    return () => {
      task.destroy();
      window.removeEventListener('resize', resize);
    };
  }, [open, playing, motion.effective, motion.isOff, motion.isMobile, motion.isExtreme]);

  const [vinylMode, setVinylMode] = useState(false);
  const vinylRotorRef = useRef(null);
  const vinylAngleRef = useRef(0);
  const vinylVelRef = useRef(0);
  const tiltWrapRef = useRef(null);
  const tiltRafRef = useRef(0);
  const lrcListRef = useRef(null);
  const shellRef = useRef(null);
  const swipeStartRef = useRef(null);
  const [swipeDragY, setSwipeDragY] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);

  // Smooth Vinyl turntable rotation (decelerates gently on pause via JS velocity lerp)
  useEffect(() => {
    if (!open || !vinylMode || motion.isOff) {
      vinylVelRef.current = 0;
      return;
    }
    const targetVel = playing ? 0.042 : 0;
    const task = registerCanvasTask((_now, dt) => {
      const target = playing ? 0.042 : 0;
      const lerp = Math.min(1, dt * 0.0055);
      vinylVelRef.current += (target - vinylVelRef.current) * lerp;
      if (Math.abs(vinylVelRef.current) < 0.0002 && !playing) {
        vinylVelRef.current = 0;
        task.setActive(false);
        return;
      }
      vinylAngleRef.current = (vinylAngleRef.current + vinylVelRef.current * dt) % 360;
      if (vinylRotorRef.current) {
        vinylRotorRef.current.style.transform = `rotate(${vinylAngleRef.current.toFixed(2)}deg)`;
      }
    }, { active: playing || Math.abs(vinylVelRef.current) > 0.0002 });
    if (playing) vinylVelRef.current = Math.max(vinylVelRef.current, targetVel * 0.12);
    return () => task.destroy();
  }, [open, vinylMode, playing, motion.isOff]);

  // 3D tilt from mobile device orientation
  useEffect(() => {
    if (!open || motion.isOff || !motion.isMobile || typeof window === 'undefined') return;
    const onOrient = (e) => {
      if (!tiltWrapRef.current || e.beta == null || e.gamma == null) return;
      const rx = Math.max(-10, Math.min(10, (e.beta - 42) * 0.28));
      const ry = Math.max(-10, Math.min(10, e.gamma * 0.28));
      tiltWrapRef.current.style.setProperty('--tilt-rx', `${rx.toFixed(2)}deg`);
      tiltWrapRef.current.style.setProperty('--tilt-ry', `${ry.toFixed(2)}deg`);
      tiltWrapRef.current.style.setProperty('--spec-x', `${Math.round(50 + ry * 2.5)}%`);
      tiltWrapRef.current.style.setProperty('--spec-y', `${Math.round(50 - rx * 2.5)}%`);
    };
    window.addEventListener('deviceorientation', onOrient, { passive: true });
    return () => window.removeEventListener('deviceorientation', onOrient);
  }, [open, motion.isOff, motion.isMobile]);

  useEffect(() => () => {
    if (tiltRafRef.current) cancelAnimationFrame(tiltRafRef.current);
  }, []);

  function handleArtPointerMove(e) {
    if (motion.isOff || motion.isMobile || !tiltWrapRef.current) return;
    const el = tiltWrapRef.current;
    const cx = e.clientX;
    const cy = e.clientY;
    if (tiltRafRef.current) return;
    tiltRafRef.current = requestAnimationFrame(() => {
      tiltRafRef.current = 0;
      const rect = el.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (cx - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(0, Math.min(1, (cy - rect.top) / Math.max(1, rect.height)));
      const maxDeg = motion.isExtreme ? 12 : 7;
      el.style.setProperty('--tilt-rx', `${((0.5 - ny) * maxDeg).toFixed(2)}deg`);
      el.style.setProperty('--tilt-ry', `${((nx - 0.5) * maxDeg).toFixed(2)}deg`);
      el.style.setProperty('--spec-x', `${Math.round(nx * 100)}%`);
      el.style.setProperty('--spec-y', `${Math.round(ny * 100)}%`);
    });
  }

  function handleArtPointerLeave() {
    if (!tiltWrapRef.current) return;
    tiltWrapRef.current.style.setProperty('--tilt-rx', '0deg');
    tiltWrapRef.current.style.setProperty('--tilt-ry', '0deg');
    tiltWrapRef.current.style.setProperty('--spec-x', '50%');
    tiltWrapRef.current.style.setProperty('--spec-y', '20%');
  }

  const cleanedMeta = useMemo(() => {
    if (!current) return { title: '', artist: '', album: '' };
    return cleanTrackTitle(current.title || current.filename, current.artist || '', current.album || '');
  }, [current?.id, current?.title, current?.filename, current?.artist, current?.album]);

  const rawLyrics = String(current?.lyrics || '').trim();
  const hasLyrics = Boolean(rawLyrics);
  const tamilAvailable = hasLyrics && hasTamilScript(rawLyrics);
  const lrc = useMemo(() => (hasLyrics ? parseLrcLyrics(rawLyrics) : { isSynced: false, lines: [] }), [hasLyrics, rawLyrics]);

  const activeLrcIdx = useMemo(() => {
    if (!lrc.isSynced || !lrc.lines.length) return -1;
    let found = -1;
    for (let i = 0; i < lrc.lines.length; i++) {
      if (currentTime >= lrc.lines[i].time) found = i;
      else break;
    }
    return found;
  }, [lrc, currentTime]);

  useEffect(() => {
    if (!open || !lyricsOpen || activeLrcIdx < 0 || !lrcListRef.current) return;
    const container = lrcListRef.current;
    const activeRow = container.children[activeLrcIdx];
    if (!activeRow) return;
    const targetTop = activeRow.offsetTop - container.clientHeight / 2 + activeRow.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: motion.isOff ? 'auto' : 'smooth'
    });
  }, [open, lyricsOpen, activeLrcIdx, motion.isOff]);

  function onSwipeStart(e) {
    if (e.target.closest('button, input, a, .im-np-lyrics-box, .im-np-queue-drawer')) return;
    const pt = e.touches ? e.touches[0] : e;
    swipeStartRef.current = { y: pt.clientY, x: pt.clientX };
    setIsSwiping(true);
  }

  function onSwipeMove(e) {
    if (!swipeStartRef.current) return;
    const pt = e.touches ? e.touches[0] : e;
    const rawDy = pt.clientY - swipeStartRef.current.y;
    const dx = Math.abs(pt.clientX - swipeStartRef.current.x);
    if (dx > Math.abs(rawDy) && Math.abs(rawDy) < 16) return;
    const damped = rawDy >= 0 ? rawDy : -Math.pow(-rawDy, 0.52);
    setSwipeDragY(damped);
  }

  function onSwipeEnd() {
    if (!swipeStartRef.current) return;
    swipeStartRef.current = null;
    setIsSwiping(false);
    if (swipeDragY > 110) {
      setSwipeDragY(0);
      onClose?.();
    } else {
      setSwipeDragY(0);
    }
  }

  if (!open || !current) return null;

  const isPersonal = source === 'personal';
  const isYouTube = source === 'youtube';
  const isSpotify = source === 'spotify';
  const isEmbed = isYouTube || isSpotify;
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const displayLyrics = transliterate && tamilAvailable ? transliterateTamilToLatin(rawLyrics) : rawLyrics;

  const bgStyle = dynamicBgEnabled && Array.isArray(palette)
    ? {
        '--np-c1': palette[0],
        '--np-c2': palette[1],
        background: `radial-gradient(circle at 22% 18%, ${palette[0]}, transparent 60%), linear-gradient(160deg, ${palette[0]} 0%, ${palette[1]} 55%, #070A12 100%)`
      }
    : undefined;

  return (
    <div
      className={`im-np-backdrop im-np-flip-enter ${playing ? 'is-playing' : 'is-idle'}`}
      style={bgStyle}
      role="dialog"
      aria-modal="true"
      aria-label="Now Playing"
    >
      {!motion.isOff && <div className={`im-np-aurora ${playing ? 'is-playing' : 'is-idle'}`} aria-hidden="true" />}
      {!motion.isOff && playing && <canvas ref={particleCanvasRef} className="im-np-particles" aria-hidden="true" />}
      <RainCanvas active={open && playing} dropCount={28} />
      <div className="im-np-scrim" />
      <div
        ref={shellRef}
        className={`im-np-shell ${isSwiping ? 'is-swiping' : ''}`}
        style={swipeDragY ? { transform: `translate3d(0, ${swipeDragY.toFixed(1)}px, 0)` } : undefined}
        onTouchStart={onSwipeStart}
        onTouchMove={onSwipeMove}
        onTouchEnd={onSwipeEnd}
        onTouchCancel={onSwipeEnd}
        onPointerDown={e => { if (e.pointerType === 'touch') onSwipeStart(e); }}
        onPointerMove={e => { if (e.pointerType === 'touch') onSwipeMove(e); }}
        onPointerUp={e => { if (e.pointerType === 'touch') onSwipeEnd(); }}
      >
        <div className="im-np-drag-handle" aria-hidden="true"><span /></div>
        <header className="im-np-topbar">
          <button
            type="button"
            className="im-np-icon-btn"
            onClick={onClose}
            title="Minimize Now Playing (Esc)"
            aria-label="Minimize Now Playing"
          >
            <ChevronDown size={22} />
          </button>
          <div className="im-np-top-meta">
            <span className="im-np-kicker">NOW PLAYING</span>
            <span className={`im-source-pill is-${source}`}>{sourceLabel}</span>
          </div>
          <button
            type="button"
            className={`im-np-icon-btn ${queueDrawerOpen ? 'is-active' : ''}`}
            data-im-queue-target="np"
            onClick={() => setQueueDrawerOpen(v => !v)}
            title="Slide-over Queue (Q)"
            aria-label="Toggle Slide-over Queue"
          >
            <ListMusic size={20} />
            {queueCount > 0 && <span className="im-np-badge">{queueCount}</span>}
          </button>
        </header>

        <div className="im-np-body">
          <div className="im-np-art-col">
            <div
              ref={tiltWrapRef}
              className={`im-np-tilt-stage ${vinylMode ? 'is-vinyl-mode' : ''}`}
              onPointerMove={handleArtPointerMove}
              onPointerLeave={handleArtPointerLeave}
            >
              <div ref={artFrameRef} className={`im-np-art-frame ${playing ? 'is-playing' : 'is-idle'} ${vinylMode ? 'is-vinyl' : ''}`}>
                {!motion.isOff && <span className={`im-np-halo ${playing ? 'is-playing' : 'is-idle'}`} aria-hidden="true" />}
                {!motion.isOff && (
                  <canvas
                    ref={ringCanvasRef}
                    width={376}
                    height={376}
                    className="im-np-ring-spectrum"
                    aria-hidden="true"
                  />
                )}
                <div key={current.id} className="im-np-cover-stage im-np-track-enter">
                  {!motion.isOff && <span className="im-np-wash" aria-hidden="true" />}
                  <div ref={vinylRotorRef} className={`im-vinyl-rotor ${vinylMode ? 'is-vinyl' : ''}`}>
                    <TrackArtwork track={{ ...current, title: cleanedMeta.title }} size={320} className="im-np-artwork" />
                    {vinylMode && (
                      <>
                        <span className="im-vinyl-grooves" aria-hidden="true" />
                        <span className="im-vinyl-spindle" aria-hidden="true" />
                      </>
                    )}
                  </div>
                  <span className="im-np-specular" aria-hidden="true" />
                </div>
                {vinylMode && (
                  <div className={`im-vinyl-tonearm ${playing ? 'is-engaged' : 'is-parked'}`} aria-hidden="true">
                    <span className="im-tonearm-pivot" />
                    <span className="im-tonearm-shaft" />
                    <span className="im-tonearm-head" />
                  </div>
                )}
              </div>
            </div>

            <div className="im-np-visualizer-wrap" title={!useLiveSpectrum || isEmbed ? 'Audio-reactive spectrum' : 'Live audio spectrum'}>
              <canvas
                ref={canvasRef}
                width={280}
                height={42}
                className={`im-np-spectrum ${playing && !motion.isOff ? 'is-visible' : 'is-hidden'}`}
                aria-hidden="true"
              />
              {(!playing || motion.isOff) && (
                <div className={`im-np-deco-bars ${playing ? 'is-playing' : ''}`} aria-hidden="true">
                  {Array.from({ length: 16 }, (_, idx) => (
                    <span key={idx} style={{ '--idx': idx }} />
                  ))}
                </div>
              )}
            </div>

            {isYouTube && (
              <button type="button" className="im-np-yt-hint" onClick={onOpenYouTubeVideo}>
                Switch / View Official YouTube Player
              </button>
            )}
            {isSpotify && (
              <p className="im-np-yt-hint" style={{ cursor: 'default' }}>
                Playing via Official Spotify Embed (controls live inside docked embed)
              </p>
            )}
          </div>

          <div className="im-np-info-col">
            <div key={`title-${current.id}`} className="im-np-heading im-np-track-enter">
              <div className="im-np-titles">
                <span className={`im-np-title-mask ${cleanedMeta.title.length > 26 ? 'im-marquee-wrap' : ''}`}>
                  <h2 className={cleanedMeta.title.length > 26 ? 'im-marquee-track' : ''}>{cleanedMeta.title}</h2>
                </span>
                <span className="im-np-title-mask">
                  {(cleanedMeta.artist || isYouTube || cleanedMeta.album) && (
                    <p>
                      {[cleanedMeta.artist || (isYouTube ? 'YouTube' : ''), cleanedMeta.album].filter(Boolean).join(' \u00b7 ')}
                    </p>
                  )}
                </span>
              </div>
              {isPersonal && (
                <button
                  type="button"
                  className={`im-np-fav im-heart-btn ${current.favorite ? 'liked' : ''}`}
                  onClick={() => onToggleFav(current)}
                  title={current.favorite ? 'Remove from Favourites (L)' : 'Add to Favourites (L)'}
                  aria-label="Toggle favourite"
                >
                  <Heart size={22} fill={current.favorite ? 'currentColor' : 'none'} />
                </button>
              )}
              {onOpenContextMenu && (
                <button
                  type="button"
                  className="im-np-fav"
                  onClick={(e) => { e.stopPropagation(); onOpenContextMenu(e, 'song', current); }}
                  title="Song options"
                  aria-label={`More actions for ${cleanedMeta.title}`}
                >
                  <MoreHorizontal size={21} />
                </button>
              )}
            </div>

            <div className="im-np-seek">
              <div
                className="im-seek-track-wrap"
                onMouseMove={(e) => {
                  if (!duration) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                  setSeekHover({ pct: ratio * 100, time: ratio * duration });
                }}
                onMouseLeave={() => setSeekHover(null)}
              >
                <div className="im-seek-rail" aria-hidden="true">
                  <div className="im-seek-buffered" style={{ width: `${Math.min(100, Math.max(0, bufferedPercent))}%` }} />
                  <div className="im-seek-fill" style={{ width: `${progressPct}%` }} />
                </div>
                {seekHover && (
                  <span className="im-seek-tooltip" style={{ left: `${seekHover.pct}%` }}>
                    {formatDuration(seekHover.time)}
                  </span>
                )}
                <input
                  type="range"
                  aria-label="Seek position"
                  min="0"
                  max={duration || 0}
                  step="0.1"
                  value={Math.min(currentTime, duration || 0)}
                  onChange={e => onSeek(Number(e.target.value))}
                />
              </div>
              <div className="im-np-times">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(duration)}</span>
              </div>
            </div>

            <div className="im-np-controls">
              <button
                type="button"
                className={`im-np-ctl ${shuffle ? 'is-active' : ''}`}
                onClick={onToggleShuffle}
                title="Shuffle"
                aria-label="Toggle shuffle"
              >
                <Shuffle size={19} />
              </button>
              <button
                type="button"
                className="im-np-ctl"
                onClick={onPrev}
                title="Previous (Ctrl+Left)"
                aria-label="Previous track"
              >
                <SkipBack size={24} />
              </button>
              <button
                type="button"
                className="im-np-play-btn im-play-morph"
                onClick={onTogglePlay}
                title={playing ? 'Pause (Space)' : 'Play (Space)'}
                aria-label={playing ? 'Pause' : 'Play'}
              >
                {playing ? <Pause size={26} /> : <Play size={26} />}
              </button>
              <button
                type="button"
                className="im-np-ctl"
                onClick={onNext}
                title="Next (Ctrl+Right)"
                aria-label="Next track"
              >
                <SkipForward size={24} />
              </button>
              <button
                type="button"
                className={`im-np-ctl ${repeatMode !== 'off' ? 'is-active' : ''}`}
                onClick={onCycleRepeat}
                title={`Repeat: ${repeatMode}`}
                aria-label={`Repeat mode: ${repeatMode}`}
              >
                {repeatMode === 'one' ? <Repeat1 size={19} /> : <Repeat size={19} />}
              </button>
            </div>

            <div className="im-np-volume-row">
              <button
                type="button"
                className="im-np-ctl"
                onClick={onToggleMute}
                title={muted ? 'Unmute (M)' : 'Mute (M)'}
                aria-label={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
              <input
                type="range"
                className="im-np-volume-slider"
                aria-label="Volume"
                min="0"
                max="1"
                step="0.01"
                value={muted ? 0 : volume}
                onChange={e => onVolumeChange(Number(e.target.value))}
              />
            </div>

            <div className="im-np-actions-bar">
              <button
                type="button"
                className={vinylMode ? 'is-active' : ''}
                onClick={() => setVinylMode(v => !v)}
                title="Toggle Vinyl turntable mode"
              >
                <Disc3 size={16} /> Vinyl
              </button>
              <button type="button" onClick={() => onAddToQueue(current)} title="Add current track to queue">
                <ListPlus size={16} /> Add to Queue
              </button>
              {isPersonal && (
                <button type="button" onClick={() => onAddToPlaylist(current)} title="Add to playlist">
                  <Plus size={16} /> Add to Playlist
                </button>
              )}
              <button
                type="button"
                className={lyricsOpen ? 'is-active' : ''}
                onClick={() => setLyricsOpen(v => !v)}
                title={hasLyrics ? 'Show/hide lyrics' : 'Lyrics'}
              >
                <Mic2 size={16} /> {lyricsOpen ? 'Hide Lyrics' : 'Lyrics'}
              </button>
              <button
                type="button"
                className={queueDrawerOpen ? 'is-active' : ''}
                onClick={() => setQueueDrawerOpen(v => !v)}
                title="Slide-over upcoming queue"
              >
                <ListMusic size={16} /> Queue {queueCount > 0 ? `(${queueCount})` : ''}
              </button>
            </div>

            {lyricsOpen && (
              <div className="im-np-lyrics-box">
                <div className="im-np-lyrics-head">
                  <b>{lrc.isSynced ? 'Synced Lyrics' : 'Lyrics'}</b>
                  <div className="im-np-lyrics-tools">
                    {tamilAvailable && (
                      <button
                        type="button"
                        className={transliterate ? 'is-active' : ''}
                        onClick={() => setTransliterate(v => !v)}
                        title="Toggle Romanized transliteration"
                      >
                        <Languages size={14} /> {transliterate ? 'Tamil Script' : 'Transliterate'}
                      </button>
                    )}
                    {isPersonal && (
                      <button type="button" onClick={() => onEditLyrics(current)}>
                        {hasLyrics ? 'Edit lyrics' : 'Add lyrics'}
                      </button>
                    )}
                  </div>
                </div>
                {hasLyrics ? (
                  lrc.isSynced ? (
                    <div ref={lrcListRef} className="im-np-lrc-list">
                      {lrc.lines.map((line, i) => {
                        const text = transliterate && hasTamilScript(line.text)
                          ? transliterateTamilToLatin(line.text)
                          : line.text;
                        const isActive = i === activeLrcIdx;
                        const isPast = activeLrcIdx >= 0 && i < activeLrcIdx;
                        const isNext = activeLrcIdx >= 0 && i > activeLrcIdx;
                        const nextLineTime = lrc.lines[i + 1]?.time ?? (duration || line.time + 4);
                        const span = Math.max(0.5, nextLineTime - line.time);
                        const sweepPct = isActive
                          ? Math.min(100, Math.max(0, ((currentTime - line.time) / span) * 100))
                          : (isPast ? 100 : 0);
                        return (
                          <button
                            key={i}
                            type="button"
                            className={`im-np-lrc-line ${isActive ? 'is-active' : ''} ${isPast ? 'is-past' : ''} ${isNext ? 'is-next' : ''}`}
                            style={{ '--lrc-progress': `${sweepPct.toFixed(1)}%` }}
                            onClick={() => onSeek?.(line.time)}
                          >
                            <span>{text || '\u266A'}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <pre className="im-np-lyrics-text">{displayLyrics}</pre>
                  )
                ) : (
                  <p className="im-np-lyrics-empty">
                    {isPersonal
                      ? 'No lyrics saved for this song yet. Click "Add lyrics" to attach them.'
                      : 'Lyrics are not available for this online track.'}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {queueDrawerOpen && (
        <aside className="im-np-queue-drawer im-glass" aria-label="Slide-over queue">
          <div className="im-np-drawer-head">
            <div>
              <strong>Up Next ({smartQueue.length})</strong>
              <small>Drag or use arrows to reorder</small>
            </div>
            <div className="im-np-drawer-actions">
              {smartQueue.length > 1 && <button type="button" onClick={onShuffleQueue}>Shuffle</button>}
              {smartQueue.length > 0 && <button type="button" onClick={onClearQueue}>Clear</button>}
              <button type="button" aria-label="Close queue drawer" onClick={() => setQueueDrawerOpen(false)}>
                <X size={16} />
              </button>
            </div>
          </div>

          {smartQueue.length ? (
            <ol className="im-queue-list">
              {smartQueue.map((q, i) => {
                const src = getTrackSource ? getTrackSource(q) : 'personal';
                const s = (src === 'personal' ? songs.find(x => x.id === q.id) : null) || q;
                const clean = cleanTrackTitle(s.title || s.filename, s.artist || '');
                return (
                  <li
                    key={`${q.id}-${i}`}
                    className={`im-queue-row ${dragIdx === i ? 'is-dragging' : ''} ${dragOverIdx === i && dragIdx !== i ? 'is-drag-over' : ''}`}
                    draggable
                    onDragStart={(e) => {
                      setDragIdx(i);
                      e.dataTransfer?.setData('text/plain', String(i));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragIdx !== null && dragOverIdx !== i) setDragOverIdx(i);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = dragIdx !== null ? dragIdx : Number(e.dataTransfer?.getData('text/plain'));
                      if (Number.isInteger(from) && from !== i) onMoveQueueItem?.(from, i);
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    onDragEnd={() => {
                      setDragIdx(null);
                      setDragOverIdx(null);
                    }}
                    onContextMenu={onOpenContextMenu ? (e) => onOpenContextMenu(e, 'queue', { item: s, index: i }) : undefined}
                  >
                    <span className="im-q-grip" aria-hidden="true"><GripVertical size={14} /></span>
                    <button
                      type="button"
                      className="im-q-title"
                      onClick={() => onPlayQueueItem?.(s, i)}
                    >
                      <span className={`im-source-pill is-${src}`}>
                        {getSourceBadgeLabel ? getSourceBadgeLabel(s) : src}
                      </span>
                      <span className="im-q-text">
                        <b>{clean.title}</b>
                        {clean.artist && <small>{clean.artist}</small>}
                      </span>
                    </button>
                    <div className="im-q-controls">
                      <button type="button" className="im-q-move" disabled={i === 0} onClick={() => onMoveQueueItem?.(i, i - 1)} aria-label="Move up"><ChevronUp size={14} /></button>
                      <button type="button" className="im-q-move" disabled={i === smartQueue.length - 1} onClick={() => onMoveQueueItem?.(i, i + 1)} aria-label="Move down"><ChevronDown size={14} /></button>
                      <button type="button" className="im-q-x" onClick={() => onRemoveQueueItem?.(i)} aria-label="Remove">&times;</button>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="im-queue-empty">Queue is empty. Add songs to queue them next.</p>
          )}
        </aside>
      )}
    </div>
  );
}
