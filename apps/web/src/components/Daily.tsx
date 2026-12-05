import { useState } from 'react';
import type { Profile } from '../player';

/** Bônus diário: aparece ao abrir o jogo quando há moedas para pegar. */
export function DailyBonus({ p, onClaim, onClose }: { p: Profile; onClaim: () => Promise<number>; onClose: () => void }) {
  const [got, setGot] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const day = p.daily.nextDay;
  const claim = async () => {
    setBusy(true);
    try { setGot(await onClaim()); setTimeout(onClose, 1600); } catch { onClose(); } finally { setBusy(false); }
  };
  return (
    <div className="hall-bg" onClick={(e) => { if (e.target === e.currentTarget && got !== null) onClose(); }}>
      <div className="daily">
        <h2>🎁 Bônus diário</h2>
        <p>Entre todo dia para ganhar mais. A sequência recomeça se você pular um dia.</p>
        <div className="daily-days">
          {p.daily.rewards.map((r, i) => {
            const d = i + 1;
            const state = d < day ? 'done' : d === day ? (got !== null ? 'done now' : 'now') : '';
            return (
              <div key={d} className={`dd ${state} ${d === 7 ? 'big' : ''}`}>
                <small>Dia {d}</small>
                <span className="coin" />
                <b>{r}</b>
              </div>
            );
          })}
        </div>
        {got === null
          ? <button className="btn-play" disabled={busy} onClick={claim}>Pegar +{p.daily.rewards[day - 1]} moedas</button>
          : <div className="daily-got">+{got} moedas! Volte amanhã 😉</div>}
      </div>
    </div>
  );
}

/** Missões do dia, com barra de progresso e botão de resgate. */
export function Missions({ p, onClaim }: { p: Profile; onClaim: (key: string) => Promise<number> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const done = p.missions.filter((m) => m.claimed).length;
  return (
    <section className="missions card">
      <div className="ms-head"><b>🎯 Missões do dia</b><small>{done}/{p.missions.length} concluídas · renovam à meia-noite</small></div>
      {p.missions.map((m) => {
        const complete = m.progress >= m.goal;
        return (
          <div key={m.key} className={`ms ${m.claimed ? 'claimed' : complete ? 'complete' : ''}`}>
            <div className="ms-info">
              <span>{m.title}</span>
              <div className="ms-bar"><div style={{ width: `${(m.progress / m.goal) * 100}%` }} /></div>
            </div>
            <span className="ms-count">{m.progress}/{m.goal}</span>
            {m.claimed ? <span className="ms-ok">✓</span>
              : complete ? (
                <button className="btn-buy" disabled={busy === m.key} onClick={async () => {
                  setBusy(m.key);
                  try { await onClaim(m.key); setFlash(m.key); setTimeout(() => setFlash(null), 1500); } finally { setBusy(null); }
                }}><span className="coin" />{m.reward}</button>
              ) : <span className="ms-reward"><span className="coin" />{m.reward}</span>}
            {flash === m.key && <span className="ms-flash">+{m.reward}</span>}
          </div>
        );
      })}
    </section>
  );
}
