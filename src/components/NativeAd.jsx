import React, { useEffect, useRef } from 'react';

const NATIVE_AD_CONTAINER_ID = 'container-69460756181fafcbbf5a66510e5891d7';
const NATIVE_AD_SRC = 'https://bauval.org/21/69460756181fafcbbf5a66510e5891d7';

export default function NativeAd() {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const existing = container.querySelector(`script[src="${NATIVE_AD_SRC}"]`)
      || document.querySelector(`script[src="${NATIVE_AD_SRC}"]`);

    if (existing) {
      return () => {
        container.innerHTML = '';
      };
    }

    const script = document.createElement('script');
    script.async = true;
    script.setAttribute('data-cfasync', 'false');
    script.src = NATIVE_AD_SRC;
    container.appendChild(script);

    return () => {
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
      container.innerHTML = '';
    };
  }, []);

  return <div id={NATIVE_AD_CONTAINER_ID} ref={containerRef} className="im-native-ad" />;
}
