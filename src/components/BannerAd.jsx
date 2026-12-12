import React, { useEffect, useState } from 'react';
import { ADS_ENABLED } from '../config/ads.js';

const BANNER_SRC_DOC = `<!doctype html><html><head><meta charset="utf-8"/><style>html,body{margin:0;padding:0;overflow:hidden;background:transparent;}</style></head><body><script>atOptions = {'key':'82f8402632b7d8cccebe19e302de25f0','format':'iframe','height':60,'width':468,'params':{}};</script><script src="https://bauval.org/22/82f8402632b7d8cccebe19e302de25f0"></script></body></html>`;

export default function BannerAd() {
  const [wideEnough, setWideEnough] = useState(() => (
    typeof window === 'undefined' ? true : window.innerWidth >= 480
  ));

  useEffect(() => {
    if (!ADS_ENABLED) return undefined;
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(min-width: 480px)');
    const sync = () => setWideEnough(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    mq.addListener(sync);
    return () => mq.removeListener(sync);
  }, []);

  if (!ADS_ENABLED || !wideEnough) return null;

  return (
    <div className="im-banner-ad-wrap">
      <iframe
        title="Advertisement"
        srcDoc={BANNER_SRC_DOC}
        width={468}
        height={60}
        scrolling="no"
        frameBorder="0"
        style={{
          border: 0,
          width: 468,
          height: 60,
          maxWidth: '100%',
          display: 'block',
          overflow: 'hidden'
        }}
      />
    </div>
  );
}
