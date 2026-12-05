import { useEffect, useRef, useState } from 'react';
import { api } from '../player';

/** Botão oficial "Fazer login com o Google" (Google Identity Services). Some se o servidor não tiver Client ID. */
let clientIdPromise: Promise<string | null> | null = null;
let scriptPromise: Promise<void> | null = null;

function loadScript() {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { scriptPromise = null; reject(new Error('gsi')); };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export function GoogleButton({ onCredential, compact }: { onCredential: (credential: string) => void; compact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    let alive = true;
    clientIdPromise ??= api.config().then((c) => c.googleClientId).catch(() => { clientIdPromise = null; return null; });
    void clientIdPromise.then(async (clientId) => {
      if (!alive) return;
      if (!clientId) { setAvailable(false); return; }
      try { await loadScript(); } catch { if (alive) setAvailable(false); return; }
      const g = (window as any).google?.accounts?.id;
      if (!g || !ref.current || !alive) return;
      g.initialize({ client_id: clientId, callback: (r: { credential: string }) => cb.current(r.credential), ux_mode: 'popup' });
      g.renderButton(ref.current, {
        theme: 'filled_black', size: compact ? 'medium' : 'large', shape: 'pill',
        text: 'signin_with', locale: 'pt-BR', logo_alignment: 'left',
      });
    });
    return () => { alive = false; };
  }, [compact]);

  if (!available) return null;
  return <div className="google-btn" ref={ref} />;
}
