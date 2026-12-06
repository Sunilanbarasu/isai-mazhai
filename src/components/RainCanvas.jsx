import React, { useEffect, useRef } from 'react';

export default function RainCanvas({ active = true, className = '', dropCount = 26 }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return;

    const reduceMotion = typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      width = parent ? parent.clientWidth : window.innerWidth;
      height = parent ? parent.clientHeight : 320;
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);
    };
    resize();

    const drops = Array.from({ length: dropCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      len: 14 + Math.random() * 24,
      speed: 0.7 + Math.random() * 1.1,
      alpha: 0.05 + Math.random() * 0.09
    }));

    const draw = () => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      ctx.clearRect(0, 0, width, height);
      ctx.lineWidth = 1;
      for (const d of drops) {
        ctx.strokeStyle = `rgba(34, 211, 238, ${d.alpha})`;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - 3, d.y + d.len);
        ctx.stroke();

        d.y += d.speed;
        d.x -= d.speed * 0.12;
        if (d.y > height + 24) {
          d.y = -d.len;
          d.x = Math.random() * (width + 40);
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    const handleVisibility = () => {
      if (!document.hidden && !rafId) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [active, dropCount]);

  return <canvas ref={canvasRef} className={`im-rain-canvas ${className}`.trim()} aria-hidden="true" />;
}
