import React, { useEffect, useRef } from 'react';
import { clampParticleCount, registerCanvasTask, useMotion } from '../utils/motion.js';

export default function RainCanvas({
  active = true,
  className = '',
  dropCount = 26,
  glintCount = 0
}) {
  const canvasRef = useRef(null);
  const motion = useMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active || motion.isOff) {
      const c = canvas?.getContext?.('2d');
      if (c && canvas) c.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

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

    const targetTotal = clampParticleCount(
      motion.isExtreme ? Math.max(dropCount + glintCount, Math.round((dropCount + glintCount) * 1.6)) : dropCount + glintCount,
      motion.effective,
      motion.isMobile
    );
    const glintsNum = glintCount > 0 ? Math.min(Math.max(3, glintCount), Math.floor(targetTotal * 0.35)) : 0;
    const dropsNum = Math.max(0, targetTotal - glintsNum);

    const drops = Array.from({ length: dropsNum }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      len: 14 + Math.random() * 24,
      speed: 0.75 + Math.random() * 1.15,
      alpha: 0.06 + Math.random() * 0.1
    }));

    const glints = Array.from({ length: glintsNum }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.5 + Math.random() * 2.2,
      vy: 0.22 + Math.random() * 0.42,
      phase: Math.random() * Math.PI * 2,
      isNote: idx % 3 === 0,
      alpha: 0.16 + Math.random() * 0.2
    }));

    const task = registerCanvasTask((_now, dt) => {
      const scale = Math.min(2.5, dt / 16.67);
      ctx.clearRect(0, 0, width, height);
      ctx.lineWidth = 1;

      for (const d of drops) {
        ctx.strokeStyle = `rgba(34, 211, 238, ${d.alpha})`;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - 3, d.y + d.len);
        ctx.stroke();

        d.y += d.speed * scale;
        d.x -= d.speed * 0.12 * scale;
        if (d.y > height + 24) {
          d.y = -d.len;
          d.x = Math.random() * (width + 40);
        }
      }

      if (glints.length) {
        ctx.font = '12px sans-serif';
        for (const g of glints) {
          g.phase += 0.03 * scale;
          g.y -= g.vy * scale;
          g.x += Math.sin(g.phase) * 0.25 * scale;
          if (g.y < -18) {
            g.y = height + 14;
            g.x = Math.random() * width;
          }
          const pulseAlpha = g.alpha * (0.65 + 0.35 * Math.sin(g.phase * 1.4));
          ctx.fillStyle = g.isNote
            ? `rgba(255, 184, 77, ${pulseAlpha.toFixed(3)})`
            : `rgba(124, 92, 255, ${pulseAlpha.toFixed(3)})`;
          if (g.isNote) {
            ctx.fillText('\u266A', g.x, g.y);
          } else {
            ctx.beginPath();
            ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }, { active: true, element: canvas });

    window.addEventListener('resize', resize, { passive: true });
    return () => {
      task.destroy();
      window.removeEventListener('resize', resize);
    };
  }, [active, dropCount, glintCount, motion.effective, motion.isMobile, motion.isOff, motion.isExtreme]);

  if (motion.isOff) return null;
  return <canvas ref={canvasRef} className={`im-rain-canvas ${className}`.trim()} aria-hidden="true" />;
}
