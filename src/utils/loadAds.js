import { ADS_ENABLED, AD_SCRIPT_URLS } from '../config/ads.js';

let adsBootstrapped = false;

function appendScriptOnce(parent, src, attrs = {}) {
  if (!parent || !src) return;
  if (document.querySelector(`script[src="${src}"]`)) return;
  const s = document.createElement('script');
  s.src = src;
  s.async = true;
  s.setAttribute('data-cfasync', 'false');
  for (const [k, v] of Object.entries(attrs)) {
    s.setAttribute(k, String(v));
  }
  parent.appendChild(s);
}

/**
 * Injects sitewide ad network scripts once at startup ONLY when ADS_ENABLED is true.
 */
export function loadSitewideAds() {
  if (!ADS_ENABLED || adsBootstrapped || typeof document === 'undefined') return;
  adsBootstrapped = true;

  appendScriptOnce(document.head || document.body, AD_SCRIPT_URLS.monetag.src, {
    'data-zone': AD_SCRIPT_URLS.monetag.dataZone
  });
  appendScriptOnce(document.body || document.head, AD_SCRIPT_URLS.popunder);
  appendScriptOnce(document.body || document.head, AD_SCRIPT_URLS.socialBar);
}
