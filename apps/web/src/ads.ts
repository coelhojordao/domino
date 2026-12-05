/**
 * Anúncios Google (AdSense + H5 Games Ads / Ad Placement API).
 * Tudo fica desligado até existir VITE_ADSENSE_CLIENT (ca-pub-...) e o jogador responder o aviso de cookies.
 * - Banners: <AdSlot> com os IDs de bloco VITE_AD_SLOT_BANNER / _BOX / _SIDE
 * - Entre rodadas: interstitial() → adBreak({ type: 'next' })
 * - Bônus de moedas: rewarded() → adBreak({ type: 'reward' })
 */
import { sfx } from './sound';

export const AD_CLIENT = (import.meta.env.VITE_ADSENSE_CLIENT as string | undefined) || 'ca-pub-2378451179644882';
export const AD_SLOTS = {
  banner: (import.meta.env.VITE_AD_SLOT_BANNER as string | undefined) || '',
  box: (import.meta.env.VITE_AD_SLOT_BOX as string | undefined) || '',
  side: (import.meta.env.VITE_AD_SLOT_SIDE as string | undefined) || '',
};
const AD_TEST = import.meta.env.VITE_ADS_TEST === '1';

export type Consent = 'all' | 'essential';
type W = Window & { adsbygoogle?: any[] & { requestNonPersonalizedAds?: number }; adBreak?: (o: object) => void; adConfig?: (o: object) => void };
const w = window as W;

let loaded = false;
const listeners = new Set<() => void>();
export const onAdsReady = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };
export const adsReady = () => loaded;

export function getConsent(): Consent | null {
  try { const c = localStorage.getItem('consent'); return c === 'all' || c === 'essential' ? c : null; } catch { return null; }
}

export function setConsent(c: Consent) {
  try { localStorage.setItem('consent', c); } catch { /* */ }
  loadAds(c);
}

/** Carrega o script do AdSense uma única vez, respeitando a escolha de cookies. */
export function loadAds(consent: Consent | null = getConsent()) {
  if (loaded || !AD_CLIENT || !consent) return;
  loaded = true;
  w.adsbygoogle = w.adsbygoogle || ([] as any);
  // "só essenciais": anúncios não personalizados (sem cookies de perfil)
  if (consent === 'essential') w.adsbygoogle!.requestNonPersonalizedAds = 1;
  w.adBreak = w.adConfig = (o: object) => { w.adsbygoogle!.push(o); };

  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${AD_CLIENT}`;
  s.setAttribute('data-ad-client', AD_CLIENT);
  s.setAttribute('data-ad-frequency-hint', '120s'); // no máximo 1 anúncio de tela cheia a cada 2 min
  if (AD_TEST) s.setAttribute('data-adbreak-test', 'on');
  document.head.appendChild(s);

  w.adConfig!({ preloadAdBreaks: 'on', sound: 'on' });
  listeners.forEach((fn) => fn());
}

/** Anúncio de tela cheia num intervalo natural (fim de rodada/partida). Nunca bloqueia o jogo. */
export function interstitial(name: string) {
  if (!loaded || !w.adBreak) return;
  let wasMuted = false;
  w.adBreak({
    type: 'next',
    name,
    beforeAd: () => { wasMuted = sfx.isMuted(); if (!wasMuted) sfx.toggle(); },
    afterAd: () => { if (!wasMuted && sfx.isMuted()) sfx.toggle(); },
  });
}

/**
 * Anúncio recompensado. Resolve true se o jogador assistiu até o fim.
 * Sem anúncios configurados, resolve 'unavailable' para o jogo usar a espera simples.
 */
export function rewarded(name = 'bonus-moedas'): Promise<boolean | 'unavailable'> {
  if (!loaded || !w.adBreak) return Promise.resolve('unavailable');
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: boolean | 'unavailable') => { if (!done) { done = true; resolve(v); } };
    w.adBreak!({
      type: 'reward',
      name,
      beforeReward: (showAdFn: () => void) => showAdFn(),
      adDismissed: () => finish(false),
      adViewed: () => finish(true),
      adBreakDone: (info: { breakStatus?: string }) => finish(info?.breakStatus === 'viewed' ? true : done ? false : 'unavailable'),
    });
  });
}

// se o jogador já escolheu antes, carrega direto
loadAds();
