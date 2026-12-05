import { useState } from 'react';
import { getConsent, setConsent } from '../ads';

/** Aviso de cookies (LGPD). Aparece uma vez; a escolha pode ser revista na página de Privacidade. */
export function ConsentBanner() {
  const [open, setOpen] = useState(() => getConsent() === null);
  if (!open) return null;
  const choose = (c: 'all' | 'essential') => { setConsent(c); setOpen(false); };
  return (
    <div className="consent" role="dialog" aria-label="Aviso de cookies">
      <p>
        Usamos o armazenamento do navegador para guardar seu apelido e seu progresso. Com a sua permissão, nossos
        parceiros de anúncio (Google) também usam cookies para mostrar anúncios personalizados, que mantêm o jogo grátis.{' '}
        <a href="privacidade.html" target="_blank" rel="noreferrer">Saiba mais</a>
      </p>
      <div className="consent-btns">
        <button className="btn-ghost" onClick={() => choose('essential')}>Só o essencial</button>
        <button className="btn-play small" onClick={() => choose('all')}>Aceitar todos</button>
      </div>
    </div>
  );
}
