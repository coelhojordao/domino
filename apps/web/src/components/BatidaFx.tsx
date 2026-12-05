import { useEffect, useMemo } from 'react';
import { PIP_COLORS } from './Tile';

const TITLE: Record<string, string> = {
  simples: 'BATEU!', carroca: 'CARROÇA!', 'la-e-lo': 'LÁ E LÔ!', cruzada: 'CRUZADA!', trancado: 'TRANCOU!', 'cinco-carrocas': '5 CARROÇAS!',
};
const DURATION: Record<string, number> = { simples: 1700, carroca: 2000, 'la-e-lo': 2200, cruzada: 2600, trancado: 2100, 'cinco-carrocas': 2600 };

/**
 * Efeito em tela cheia quando a rodada termina. Cada batida tem a sua "assinatura":
 * simples = onda de choque · carroça = duas pancadas · lá-e-lô = setas dos dois lados
 * cruzada = feixes em X + fogos + tremor forte · trancado = cadeado batendo.
 */
export function BatidaFx({ kind, subtitle, good, onDone }: {
  kind: string; subtitle: string; good: boolean | null; onDone: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(onDone, DURATION[kind] ?? 1800);
    return () => clearTimeout(t);
  }, [kind, onDone]);

  const confetti = useMemo(() => {
    const n = kind === 'cruzada' || kind === 'cinco-carrocas' ? 90 : kind === 'la-e-lo' ? 60 : kind === 'trancado' ? 0 : 30;
    const colors = Object.values(PIP_COLORS);
    return Array.from({ length: n }, (_, i) => {
      const ang = Math.random() * Math.PI * 2;
      const dist = 180 + Math.random() * (kind === 'cruzada' ? 520 : 360);
      return {
        i,
        style: {
          '--dx': `${Math.cos(ang) * dist}px`,
          '--dy': `${Math.sin(ang) * dist - 80}px`,
          '--rot': `${Math.random() * 720 - 360}deg`,
          '--delay': `${(kind === 'cruzada' && i % 3 === 0 ? 450 : 120) + Math.random() * 150}ms`,
          background: colors[i % colors.length],
          width: `${6 + Math.random() * 8}px`,
          height: `${6 + Math.random() * 8}px`,
          borderRadius: i % 2 ? '50%' : '2px',
        } as React.CSSProperties,
      };
    });
  }, [kind]);

  return (
    <div className={`fx fx-${kind} ${good === false ? 'fx-bad' : ''}`} onClick={onDone}>
      <div className="fx-flash" />
      {kind === 'simples' && <><div className="fx-ring" /><div className="fx-ring r2" /></>}
      {kind === 'carroca' && (
        <div className="fx-doubles">
          <span className="fx-dbl d1" /><span className="fx-dbl d2" />
        </div>
      )}
      {kind === 'cinco-carrocas' && (
        <div className="fx-doubles five">
          {[0, 1, 2, 3, 4].map((i) => <span key={i} className="fx-dbl" style={{ animationDelay: `${i * 0.16}s` }} />)}
        </div>
      )}
      {kind === 'la-e-lo' && (
        <>
          <div className="fx-arrow left">➜</div>
          <div className="fx-arrow right">➜</div>
        </>
      )}
      {kind === 'cruzada' && (
        <>
          <div className="fx-beam b1" /><div className="fx-beam b2" />
          <div className="fx-ring" /><div className="fx-ring r2" /><div className="fx-ring r3" />
        </>
      )}
      {kind === 'trancado' && (
        <svg className="fx-lock" viewBox="0 0 64 64" width="150" height="150">
          <path d="M20 28v-8a12 12 0 0 1 24 0v8" fill="none" stroke="#d9dee5" strokeWidth="6" strokeLinecap="round" />
          <rect x="12" y="28" width="40" height="30" rx="6" fill="#9aa5b1" stroke="#3b4652" strokeWidth="2" />
          <circle cx="32" cy="41" r="4" fill="#3b4652" /><rect x="30" y="43" width="4" height="8" rx="2" fill="#3b4652" />
        </svg>
      )}
      <div className="fx-confetti">{confetti.map((c) => <i key={c.i} style={c.style} />)}</div>
      <div className="fx-text">
        <div className="fx-title">{TITLE[kind] ?? 'FIM!'}</div>
        <div className="fx-sub">{subtitle}</div>
      </div>
    </div>
  );
}
