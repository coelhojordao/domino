import { useEffect, useRef, useState } from 'react';
import { AD_CLIENT, AD_SLOTS, adsReady, onAdsReady } from '../ads';

/**
 * Bloco de anúncio. Com AdSense configurado e o aviso de cookies respondido, mostra o anúncio real;
 * senão, um espaço reservado. Usar só no lobby, entre rodadas e na lateral, nunca durante a jogada.
 */
export function AdSlot({ kind }: { kind: 'banner' | 'box' | 'side' }) {
  const slot = AD_SLOTS[kind];
  const [ready, setReady] = useState(adsReady());
  const pushed = useRef(false);
  useEffect(() => { const off = onAdsReady(() => setReady(true)); return () => { off(); }; }, []);
  useEffect(() => {
    if (!ready || !slot || pushed.current) return;
    pushed.current = true;
    try { ((window as any).adsbygoogle = (window as any).adsbygoogle || []).push({}); } catch { /* bloqueador de anúncio */ }
  }, [ready, slot]);

  if (!AD_CLIENT || !slot || !ready) {
    return <div className={`ad-slot ad-${kind}`} aria-label="Publicidade"><span>Publicidade</span></div>;
  }
  return (
    <div className={`ad-slot real ad-${kind}`} aria-label="Publicidade">
      <ins className="adsbygoogle" style={{ display: 'block', width: '100%', height: '100%' }}
        data-ad-client={AD_CLIENT} data-ad-slot={slot}
        data-ad-format={kind === 'banner' ? 'horizontal' : 'auto'} data-full-width-responsive="true" />
    </div>
  );
}
