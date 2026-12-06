import { useEffect, useState } from 'react';

let currentPlaybackTime = 0;
let lastNotifyMs = 0;
const listeners = new Set();

export function getPlaybackTime() {
  return currentPlaybackTime;
}

export function publishPlaybackTime(nextTime, force = false) {
  const safeTime = Number.isFinite(nextTime) && nextTime >= 0 ? nextTime : 0;
  currentPlaybackTime = safeTime;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!force && now - lastNotifyMs < 250) return;
  lastNotifyMs = now;
  listeners.forEach((fn) => {
    try { fn(safeTime); } catch {}
  });
}

export function usePlaybackTime(active = true) {
  const [time, setTime] = useState(currentPlaybackTime);
  useEffect(() => {
    if (!active) return;
    setTime(currentPlaybackTime);
    const handler = (val) => setTime(val);
    listeners.add(handler);
    return () => { listeners.delete(handler); };
  }, [active]);
  return time;
}
