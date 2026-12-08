import { useEffect, useState } from 'react';
import { CATALOG, ACHIEVEMENTS, avatarEmoji, levelFromXp, REWARDS, type ItemSlot } from '@domino/engine';
import { api, type Profile, type Ranking, type RankPeriod } from '../player';
import { rewarded } from '../ads';
import { Icon } from './Icon';
import { Tile } from './Tile';
import { GoogleButton } from './GoogleButton';
import { AdSlot } from './AdSlot';

type Tab = 'perfil' | 'ranking' | 'loja';

export function PlayerAvatar({ avatar, name, size = 44, team }: { avatar?: string; name: string; size?: number; team?: number }) {
  const emoji = avatarEmoji(avatar);
  return (
    <div className={`avatar ${team !== undefined ? `t${team}` : 'tme'}`} style={{ width: size, height: size, fontSize: emoji ? size * 0.55 : size * 0.42 }}>
      {emoji ?? (name || '?').slice(0, 1).toUpperCase()}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return <div className="stat"><b>{value}</b><span>{label}</span></div>;
}

function ProfileTab({ p, onGoogle, onLogout }: { p: Profile; onGoogle: (c: string) => void; onLogout: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const lvl = p.level;
  const curr = 8 * (lvl - 1) ** 2, next = 8 * lvl ** 2;
  const pct = Math.min(100, ((p.xp - curr) / (next - curr)) * 100);
  const winRate = p.games ? Math.round((p.wins / p.games) * 100) : 0;
  const stats = { games: p.games, wins: p.wins, roundsWon: p.roundsWon, bestStreak: p.bestStreak, google: p.google, unlocked: p.unlocked.length, batidas: p.batidas };
  const achieved = ACHIEVEMENTS.filter((a) => a.value(stats) >= a.goal).length;
  return (
    <div className="hall-profile">
      <div className="hp-head">
        <PlayerAvatar avatar={p.equipped.avatar} name={p.nick} size={76} />
        <div className="hp-info">
          <h3>{p.nick}</h3>
          <div className="lvl">Nível <b>{lvl}</b></div>
          <div className="xp-bar"><div style={{ width: `${pct}%` }} /></div>
          <small>{p.xp - curr} / {next - curr} XP para o nível {lvl + 1}</small>
        </div>
        <div className="coins big"><span className="coin" />{p.coins}</div>
      </div>
      <div className="stats-grid">
        <Stat label="Partidas" value={p.games} />
        <Stat label="Vitórias" value={p.wins} />
        <Stat label="Aproveitamento" value={`${winRate}%`} />
        <Stat label="Rodadas ganhas" value={p.roundsWon} />
        <Stat label="Sequência atual" value={p.streak} />
        <Stat label="Melhor sequência" value={p.bestStreak} />
      </div>
      <h4>Suas batidas</h4>
      <div className="stats-grid batidas">
        <Stat label="Simples" value={p.batidas.simples} />
        <Stat label="Carroça" value={p.batidas.carroca} />
        <Stat label="Lá-e-lô" value={p.batidas.laELo} />
        <Stat label="Cruzada" value={p.batidas.cruzada} />
        <Stat label="5 carroças" value={p.batidas.cinco} />
        <Stat label="Trancado" value={p.batidas.trancado} />
      </div>
      <h4>Conquistas <small>{achieved}/{ACHIEVEMENTS.length}</small></h4>
      <div className="ach-grid">
        {ACHIEVEMENTS.map((a) => {
          const v = Math.min(a.goal, a.value(stats));
          const ok = v >= a.goal;
          return (
            <div key={a.key} className={`ach ${ok ? 'ok' : ''}`} title={a.desc}>
              <span className="ach-icon">{a.icon}</span>
              <b>{a.title}</b>
              <small>{a.desc}</small>
              {!ok && a.goal > 1 && <div className="ach-bar"><div style={{ width: `${(v / a.goal) * 100}%` }} /><em>{v}/{a.goal}</em></div>}
            </div>
          );
        })}
      </div>

      <div className="account-box">
        {p.google ? (
          <>
            <div><b>✓ Conta Google conectada</b><small>Seu progresso fica salvo e você pode jogar em qualquer aparelho.</small></div>
            {confirm
              ? <div className="row-btns"><button className="btn-ghost small" onClick={onLogout}>Sair mesmo</button><button className="btn-ghost small" onClick={() => setConfirm(false)}>Cancelar</button></div>
              : <button className="btn-ghost small" onClick={() => setConfirm(true)}>Sair da conta Google</button>}
          </>
        ) : (
          <>
            <div><b>Salve seu progresso (opcional)</b><small>Entre com o Google para não perder moedas e ranking se trocar de celular ou limpar o navegador.</small></div>
            <GoogleButton onCredential={onGoogle} />
          </>
        )}
      </div>
      <p className="hint">O progresso conta nas partidas online e contra bots no servidor. Partidas só contra bots dão moedas e XP, mas não contam no ranking.</p>
    </div>
  );
}

const PERIODS: { k: RankPeriod; label: string; title: string; empty: string }[] = [
  { k: 'dia', label: 'Hoje', title: 'Ranking do dia', empty: 'Ninguém pontuou hoje ainda.' },
  { k: 'semana', label: 'Semana', title: 'Ranking da semana', empty: 'Ninguém pontuou ainda esta semana.' },
  { k: 'geral', label: 'Geral', title: 'Ranking geral', empty: 'Ninguém pontuou ainda.' },
];
function readRankingCache(k: RankPeriod): Ranking | null {
  try {
    const c = JSON.parse(localStorage.getItem(`rankingCache:${k}`) ?? 'null') as { at: number; data: Ranking } | null;
    if (!c) return null;
    // dia/semana: cache de um período que já acabou não serve
    if (c.data.endsAt && new Date(c.data.endsAt + 'T00:00:00-03:00').getTime() <= Date.now()) return null;
    return Date.now() - c.at < 24 * 3600_000 ? c.data : null;
  } catch { return null; }
}
function writeRankingCache(k: RankPeriod, data: Ranking) {
  try { localStorage.setItem(`rankingCache:${k}`, JSON.stringify({ at: Date.now(), data })); } catch { /* */ }
}

function RankingTab() {
  const [period, setPeriod] = useState<RankPeriod>('semana');
  // mostra na hora o último ranking salvo e atualiza por trás
  const [byPeriod, setByPeriod] = useState<Partial<Record<RankPeriod, Ranking>>>(() => {
    const o: Partial<Record<RankPeriod, Ranking>> = {};
    PERIODS.forEach(({ k }) => { const c = readRankingCache(k); if (c) o[k] = c; });
    return o;
  });
  const [err, setErr] = useState(false);
  useEffect(() => {
    setErr(false);
    api.ranking(period)
      .then((x) => { setByPeriod((o) => ({ ...o, [period]: x })); writeRankingCache(period, x); })
      .catch(() => setErr(true));
  }, [period]);
  const r = byPeriod[period];
  const info = PERIODS.find((p) => p.k === period)!;
  const tabs = (
    <div className="rk-tabs">
      {PERIODS.map((p) => <button key={p.k} className={p.k === period ? 'on' : ''} onClick={() => setPeriod(p.k)}>{p.label}</button>)}
    </div>
  );
  if (!r) return <div className="hall-ranking">{tabs}{err ? <div className="hall-empty">Não deu para carregar o ranking agora.</div> : <div className="hall-empty"><div className="spinner" /></div>}</div>;
  const left = r.endsAt ? new Date(r.endsAt + 'T00:00:00-03:00').getTime() - Date.now() : 0;
  const days = Math.max(0, Math.ceil(left / 86_400_000));
  const hours = Math.max(0, Math.ceil(left / 3_600_000));
  const sub = period === 'geral' ? 'Desde o começo' : period === 'dia'
    ? `Zera à meia-noite · faltam ${hours}h`
    : `Zera toda segunda-feira · ${days <= 1 ? 'termina hoje' : `faltam ${days} dias`}`;
  return (
    <div className="hall-ranking">
      {tabs}
      <div className="rk-head">
        <div><b>{info.title}</b><small>{sub}</small></div>
        {r.me && <div className="rk-me">Você: {r.me.position ? <b>{r.me.position}º</b> : 'sem posição'} · {r.me.points} pts</div>}
      </div>
      {!r.top.length && <div className="hall-empty">{info.empty} Seja o primeiro! 🏆</div>}
      <ol className="rk-list">
        {r.top.map((t) => (
          <li key={`${t.position}-${t.nick}`} className={`${t.isMe ? 'me' : ''} pos${t.position}`}>
            <span className="rk-pos">{t.position <= 3 ? ['🥇', '🥈', '🥉'][t.position - 1] : `${t.position}º`}</span>
            <PlayerAvatar avatar={t.avatar} name={t.nick} size={34} />
            <span className="rk-nick">{t.nick}{t.isMe && <em> (você)</em>}</span>
            <span className="rk-sub">{t.wins}V · {t.games}P</span>
            <b className="rk-pts">{t.points}</b>
          </li>
        ))}
      </ol>
      <p className="hint">Pontos: cada rodada que seu time ganha vale 1, vencer a partida vale +5. Só contam partidas com pelo menos 2 pessoas.</p>
    </div>
  );
}

const SLOT_LABEL: Record<ItemSlot, string> = { tile: 'Peças', table: 'Mesas', avatar: 'Avatares' };

function Preview({ slot, k, emoji }: { slot: ItemSlot; k: string; emoji?: string }) {
  if (slot === 'avatar') return <div className="pv-avatar">{emoji ?? 'A'}</div>;
  if (slot === 'tile') return <div className={`pv-tile skin-${k}`}><Tile a={6} b={3} size={26} /></div>;
  return <div className={`pv-table table-${k}`}><div className="pv-felt" /></div>;
}

function ShopTab({ p, buy, equip, adReward }: {
  p: Profile; buy: (id: string) => Promise<Profile>; equip: (id: string) => Promise<Profile>; adReward: () => Promise<Profile>;
}) {
  const [slot, setSlot] = useState<ItemSlot>('tile');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [adRunning, setAdRunning] = useState(0);

  const act = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id); setMsg('');
    try { await fn(); setMsg(ok); } catch (e) {
      const c = (e as Error).message;
      setMsg(c === 'saldo' ? 'Moedas insuficientes.' : c === 'limite' ? 'Você já pegou todos os bônus de hoje.' : 'Não deu certo, tente de novo.');
    } finally { setBusy(null); }
  };

  // Anúncio recompensado do Google; sem anúncios configurados, vira um bônus com 5s de espera.
  const watchAd = async () => {
    const r = await rewarded();
    if (r === true) { void act('ad', adReward, `+${REWARDS.adCoins} moedas! Obrigado por apoiar o jogo.`); return; }
    if (r === false) { setMsg('O anúncio foi fechado antes do fim, então não deu o bônus.'); return; }
    setAdRunning(5);
    const i = setInterval(() => setAdRunning((s) => {
      if (s <= 1) { clearInterval(i); void act('ad', adReward, `+${REWARDS.adCoins} moedas!`); return 0; }
      return s - 1;
    }), 1000);
  };

  const equippedKey = p.equipped[slot];
  return (
    <div className="hall-shop">
      <div className="shop-top">
        <div className="coins big"><span className="coin" />{p.coins}</div>
        <button className="btn-ghost ad-btn" disabled={!p.adRewardsLeft || adRunning > 0} onClick={watchAd}>
          {adRunning ? `Aguarde ${adRunning}s…` : `🎁 Bônus +${REWARDS.adCoins} moedas (${p.adRewardsLeft}/${REWARDS.adPerDay} hoje)`}
        </button>
      </div>
      {adRunning > 0 && <AdSlot kind="box" />}
      <div className="seg shop-tabs">
        {(Object.keys(SLOT_LABEL) as ItemSlot[]).map((s) => (
          <button key={s} className={slot === s ? 'on' : ''} onClick={() => setSlot(s)}>{SLOT_LABEL[s]}</button>
        ))}
      </div>
      {msg && <div className="shop-msg">{msg}</div>}
      <div className="shop-grid">
        {CATALOG.filter((i) => i.slot === slot).map((it) => {
          const owned = p.unlocked.includes(it.id);
          const using = equippedKey === it.key;
          return (
            <div key={it.id} className={`shop-item ${using ? 'using' : ''}`}>
              <Preview slot={it.slot} k={it.key} emoji={it.emoji} />
              <div className="si-name">{it.name}</div>
              {using ? <span className="si-tag">Em uso</span>
                : owned ? <button className="btn-ghost small" disabled={busy === it.id} onClick={() => act(it.id, () => equip(it.id), `${it.name} equipado!`)}>Usar</button>
                  : <button className="btn-buy" disabled={busy === it.id || p.coins < it.price} onClick={() => act(it.id, () => buy(it.id), `${it.name} liberado!`)}>
                    <span className="coin" />{it.price}
                  </button>}
            </div>
          );
        })}
      </div>
      <p className="hint">Itens são só visuais. Ganhe moedas jogando: quanto mais pontos a partida exige para vencer, mais moedas ela paga (vitória vale bem mais que derrota).</p>
    </div>
  );
}

export function Hall({ player, initialTab = 'perfil', onClose, onGoogle }: {
  player: { profile: Profile | null; offline: boolean; buy: (id: string) => Promise<Profile>; equip: (id: string) => Promise<Profile>; adReward: () => Promise<Profile>; logout: () => Promise<Profile | null> };
  initialTab?: Tab; onClose: () => void; onGoogle: (credential: string) => void;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const p = player.profile;
  return (
    <div className="hall-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="hall">
        <div className="hall-tabs">
          {([['perfil', 'Meu perfil'], ['ranking', 'Ranking'], ['loja', 'Loja']] as [Tab, string][]).map(([t, l]) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{l}</button>
          ))}
          <button className="icon-btn" onClick={onClose} title="Fechar"><Icon name="close" /></button>
        </div>
        <div className="hall-body">
          {!p ? (
            <div className="hall-empty">
              {player.offline
                ? <>O servidor está acordando ou fora do ar.<br />O hall volta assim que ele responder.</>
                : <div className="spinner" />}
            </div>
          ) : tab === 'perfil' ? <ProfileTab p={p} onGoogle={onGoogle} onLogout={() => { void player.logout(); }} />
            : tab === 'ranking' ? <RankingTab />
              : <ShopTab p={p} buy={player.buy} equip={player.equip} adReward={player.adReward} />}
        </div>
      </div>
    </div>
  );
}

export { levelFromXp };
