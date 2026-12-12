import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' && typeof document?.createElement === 'function'
    ? useLayoutEffect
    : useEffect;

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}) {
  return (
    <button
      type={type}
      className={`im-btn im-btn-${variant} im-btn-${size} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}

export function IconButton({
  className = '',
  active = false,
  type = 'button',
  children,
  ...rest
}) {
  return (
    <button
      type={type}
      className={`iconbtn im-iconbtn ${active ? 'is-active' : ''} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Card({ className = '', interactive = false, children, ...rest }) {
  return (
    <div
      className={`im-card ${interactive ? 'is-interactive' : ''} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
}

export function Modal({ open, onClose, title, className = '', children }) {
  if (!open) return null;
  return (
    <div
      className="modal-backdrop im-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Dialog'}
      onClick={onClose}
    >
      <div
        className={`app-modal im-modal-panel im-glass ${className}`.trim()}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

export function Tabs({ items = [], value, onChange, className = '', ariaLabel = 'Tabs' }) {
  const activeIdx = Math.max(0, items.findIndex((it) => it.value === value));
  const count = Math.max(1, items.length);
  const rootRef = useRef(null);
  const [indicatorRect, setIndicatorRect] = useState({ left: 4, width: 0, ready: false });

  useIsomorphicLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const btn = root.querySelector('.im-seg-tab.is-active');
      if (!btn) return;
      setIndicatorRect({
        left: btn.offsetLeft,
        width: btn.offsetWidth,
        ready: btn.offsetWidth > 0
      });
    };
    measure();
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(measure);
      ro.observe(root);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [value, items.length]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const btn = root.querySelector('.im-seg-tab.is-active');
    if (btn) {
      if (btn.offsetWidth > 0) {
        setIndicatorRect({ left: btn.offsetLeft, width: btn.offsetWidth, ready: true });
      }
      try {
        btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      } catch {}
    }
  }, [value]);

  return (
    <div
      ref={rootRef}
      className={`im-seg-tabs ${indicatorRect.ready ? 'is-measured' : ''} ${className}`.trim()}
      role="tablist"
      aria-label={ariaLabel}
      style={{
        '--seg-count': count,
        '--seg-index': activeIdx,
        '--pill-left': `${indicatorRect.left}px`,
        '--pill-width': `${indicatorRect.width}px`
      }}
    >
      <span className="im-seg-indicator" aria-hidden="true" />
      {items.map((item) => {
        const isActive = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={`im-seg-tab ${isActive ? 'is-active' : ''}`}
            onClick={() => onChange?.(item.value)}
          >
            {item.icon ? <span className="im-seg-ico">{item.icon}</span> : null}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Skeleton({ width = '100%', height = 14, radius = 8, className = '' }) {
  return (
    <div
      aria-hidden="true"
      className={`im-skel-box ${className}`.trim()}
      style={{ width, height, borderRadius: radius }}
    />
  );
}

export function EqualizerBars({ playing = true, size = 'sm', className = '' }) {
  return (
    <span
      className={`im-eq-bars im-eq-${size} ${playing ? 'is-playing' : 'is-paused'} ${className}`.trim()}
      aria-hidden="true"
    >
      <i />
      <i />
      <i />
    </span>
  );
}
