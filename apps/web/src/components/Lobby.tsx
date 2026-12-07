import { useEffect, useRef, useState } from 'react';
import { DEFAULT_CONFIG, defaultTarget, matchTarget, type BotLevel, type GameConfig, type Mode, type Scoring } from '@domino/engine';
import { Tile } from './Tile';
import { AdSlot } from './AdSlot';
import { Hall, PlayerAvatar } from './Hall';
import { api, usePlayer } from '../player';
import { GoogleButton } from './GoogleButton';
import { SettingsPanel } from './SettingsPanel';
import { DailyBonus, Missions } from './Daily';
import { Icon } from './Icon';

export interface LobbyResult { config: GameConfig; level: BotLevel; name: string }
export type OnlineRequest =
  | { type: 'public'; mode: Mode; name: string }
  | { type: 'create'; config: GameConfig; level: BotLevel; name: string }
  | { type: 'join'; code: string; name: string }
  | { type: 'solo'; config: GameConfig; level: BotLevel; name: string };

function Seg<T extends string | number>({ value, options, onChange }: {
  value: T; options: { v: T; label: string; hint?: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={String(o.v)} className={o.v === value ? 'on' : ''} onClick={() => onChange(o.v)} title={o.hint}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Lobby({ onPlay, onOnline, error }: {
  onPlay: (r: LobbyResult) => void; onOnline: (r: OnlineRequest) => void; error?: string;
}) {
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('sala') ?? '');
  const saved = JSON.parse(localStorage.getItem('lobby') || 'null') as LobbyResult | null;
  const [config, setConfig] = useState<GameConfig>(() => { const c = { ...DEFAULT_CONFIG, ...(saved?.config ?? {}) }; return { ...c, target: matchTarget(c) }; });
  const [level, setLevel] = useState<BotLevel>(saved?.level ?? 'medio');
  const [name, setName] = useState(() => { try { return localStorage.getItem('nick') ?? (saved?.name !== 'Você' ? saved?.name : '') ?? ''; } catch { return ''; } });
  const set = (p: Partial<GameConfig>) => setConfig((c) => ({ ...c, ...p }));
  const player = usePlayer(name);
  const [hall, setHall] = useState<null | 'perfil' | 'ranking' | 'loja'>(null);
  const [showSettings, setShowSettings] = useState(false);
  // bônus diário abre sozinho uma vez por sessão
  const [dailyOpen, setDailyOpen] = useState(false);
  useEffect(() => {
    if (!player.profile?.daily.available) return;
    try { if (sessionStorage.getItem('dailyShown')) return; sessionStorage.setItem('dailyShown', '1'); } catch { /* */ }
    setDailyOpen(true);
  }, [player.profile?.daily.available]); // eslint-disable-line react-hooks/exhaustive-deps
  const [online, setOnline] = useState(0);
  useEffect(() => {
    const load = () => api.online().then((o) => setOnline(o.online)).catch(() => setOnline(0));
    load();
    const i = setInterval(load, 60_000);
    return () => clearInterval(i);
  }, []);
  const p = player.profile;
  // apelido é obrigatório (mínimo 2 letras); o login com Google é opcional
  const nickOk = name.trim().length >= 2;
  const [nickWarn, setNickWarn] = useState(false);
  const nickRef = useRef<HTMLInputElement>(null);
  const needNick = (fn: () => void) => () => {
    if (!nickOk) { setNickWarn(true); nickRef.current?.focus(); nickRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
    fn();
  };
  const changeNick = (v: string) => { setName(v); if (v.trim().length >= 2) setNickWarn(false); try { localStorage.setItem('nick', v.trim()); } catch { /* sem storage */ } };
  const [gErr, setGErr] = useState('');
  // campo vazio neste navegador, mas a conta já tem apelido: preenche sozinho
  useEffect(() => {
    if (p && !name.trim() && p.nick && p.nick !== 'Jogador') changeNick(p.nick);
  }, [p?.id, p?.nick]); // eslint-disable-line react-hooks/exhaustive-deps
  const onGoogle = async (credential: string) => {
    setGErr('');
    try {
      const prof = await player.google(credential);
      // a conta Google traz o apelido dela (ex.: entrou num aparelho novo)
      if (prof.nick && prof.nick !== 'Jogador' && prof.nick !== name.trim()) changeNick(prof.nick);
    } catch { setGErr('Não foi possível entrar com o Google. Tente de novo.'); }
  };

  const save = () => {
    const r = { config, level, name: name.trim() || 'Você' };
    localStorage.setItem('lobby', JSON.stringify(r));
    return r;
  };
  const start = () => { const r = save(); onOnline({ type: 'solo', config: r.config, level: r.level, name: r.name }); };
  void onPlay;
  const nick = () => save().name;

  return (
    <div className="lobby">
      <header className="hero">
        <div className="logo-tiles">
          <Tile a={6} b={6} size={30} vertical />
          <Tile a={6} b={3} size={30} />
          <Tile a={3} b={1} size={30} vertical />
        </div>
        <h1>Dominó<em>Brasil</em><span>.online</span></h1>
        <p>Jogue grátis com amigos, contra gente de todo o Brasil ou contra bots.</p>
      </header>

      <div className="player-bar">
        <button className="pb-me" onClick={() => setHall('perfil')}>
          <PlayerAvatar avatar={p?.equipped.avatar} name={name || 'J'} size={42} />
          <span className="pb-name">{name || 'Seu apelido'}<small>{p ? `Nível ${p.level} · ${p.week.points} pts na semana` : player.offline ? 'Progresso offline' : 'Carregando…'}</small></span>
        </button>
        {p && <button className="coins" onClick={() => setHall('loja')} title="Loja"><span className="coin" />{p.coins}</button>}
        {p && !p.google && <GoogleButton onCredential={onGoogle} compact />}
        {p?.google && <span className="g-chip" title="Progresso salvo na sua conta Google">✓ Conta Google</span>}
        <div className="pb-actions">
          <button className="btn-ghost" onClick={() => setHall('ranking')}>🏆 Ranking</button>
          <button className="btn-ghost" onClick={() => setHall('loja')}>🛍️ Loja</button>
          <button className="btn-ghost icon-only" onClick={() => setShowSettings(true)} title="Configurações"><Icon name="gear" size={18} /></button>
        </div>
        {online >= 2 && <span className="online-dot">{online} jogando agora</span>}
      </div>
      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}
      {dailyOpen && p && <DailyBonus p={p} onClaim={player.claimDaily} onClose={() => setDailyOpen(false)} />}
      {p?.daily.available && !dailyOpen && (
        <button className="daily-pill" onClick={() => setDailyOpen(true)}>🎁 Seu bônus diário está esperando! Pegar agora</button>
      )}
      {p && <Missions p={p} onClaim={player.claimMission} />}
      {hall && <Hall player={player} initialTab={hall} onClose={() => setHall(null)} onGoogle={onGoogle} />}

      {gErr && <div className="error-box">{gErr}</div>}
      {error && <div className="error-box">{error}</div>}
      {code && <div className="invite-box">Você foi convidado para a sala <b>{code}</b>. Escolha seu apelido e clique em <b>Entrar</b>.</div>}
      <AdSlot kind="banner" />

      <section className="card">
        <label className="field">
          <span>Seu apelido <em className="req">obrigatório</em></span>
          <input ref={nickRef} className={nickWarn ? 'invalid' : ''} value={name} maxLength={16} placeholder="Ex.: Rei da Carroça" onChange={(e) => changeNick(e.target.value)} />
          {nickWarn && <small className="warn">Escolha um apelido com pelo menos 2 letras para jogar.</small>}
        </label>

        <div className="field">
          <span>Modalidade</span>
          <Seg<Mode> value={config.mode} onChange={(mode) => set({ mode })} options={[
            { v: '2x2', label: 'Duplas 2x2' },
            { v: '1x1', label: '1x1' },
            { v: '4-individual', label: '4 individual' },
          ]} />
        </div>

        <div className="field">
          <span>Pontuação</span>
          <Seg<Scoring> value={config.scoring} onChange={(scoring) => set({ scoring, target: defaultTarget(scoring) })} options={[
            { v: 'batidas', label: 'Por batida', hint: 'Simples 1 · Carroça 2 · Lá-e-lô 3 · Cruzada 4' },
            { v: 'pontos', label: 'Soma das peças', hint: 'Quem bate leva a soma das peças dos adversários' },
          ]} />
          <small>{config.scoring === 'batidas'
            ? 'Simples 1 · Carroça 2 · Lá-e-lô 3 · Cruzada 4 · Trancado 1'
            : 'Quem bate soma os pontos das peças que sobraram com os adversários'}</small>
        </div>

        {config.mode === '1x1' && (
          <div className="field">
            <span>Monte</span>
            <Seg<string> value={config.draw ? 'sim' : 'nao'} onChange={(v) => set({ draw: v === 'sim' })} options={[
              { v: 'nao', label: 'Sem compra (passa)' },
              { v: 'sim', label: 'Compra do monte' },
            ]} />
          </div>
        )}

        <div className="row2">
          <div className="field">
            <span>Pontos para vencer</span>
            <div className="stepper">
              <button onClick={() => set({ target: Math.max(config.scoring === 'batidas' ? 1 : 10, config.target - (config.scoring === 'batidas' ? 1 : 10)) })}>−</button>
              <b>{config.target}</b>
              <button onClick={() => set({ target: Math.min(config.scoring === 'batidas' ? 30 : 500, config.target + (config.scoring === 'batidas' ? 1 : 10)) })}>+</button>
            </div>
          </div>
          <div className="field">
            <span>Tempo por jogada</span>
            <Seg<number> value={config.turnSeconds} onChange={(turnSeconds) => set({ turnSeconds })} options={[
              { v: 10, label: '10s' }, { v: 20, label: '20s' }, { v: 30, label: '30s' }, { v: 0, label: '∞' },
            ]} />
          </div>
        </div>
        <div className="field">
          <span>Pausa entre rodadas</span>
          <Seg<number> value={config.pauseSeconds} onChange={(pauseSeconds) => set({ pauseSeconds })} options={[
            { v: 3, label: '3s' }, { v: 5, label: '5s' }, { v: 10, label: '10s' }, { v: 0, label: 'Só no botão' },
          ]} />
          <small>Conta depois do efeito da batida. "Próxima rodada" pula a espera (online, quando todos clicarem).</small>
        </div>
        <div className="field">
          <span>5 carroças na mão</span>
          <Seg<number> value={config.fiveDoubles ?? 4} onChange={(v) => set({ fiveDoubles: v as 0 | 2 | 4 })} options={[
            { v: 4, label: 'Ganha · 4 pts' }, { v: 2, label: 'Ganha · 2 pts' }, { v: 0, label: 'Desligada' },
          ]} />
          <small>Quem recebe 5 ou mais carroças ganha a rodada na hora. Vale nas salas privadas e contra bots.</small>
        </div>
      </section>

      <section className="modes">
        <div className="mode-card primary">
          <h3>🤖 Contra bots</h3>
          <Seg<BotLevel> value={level} onChange={setLevel} options={[
            { v: 'facil', label: 'Fácil' }, { v: 'medio', label: 'Médio' }, { v: 'dificil', label: 'Difícil' },
          ]} />
          <button className="btn-play" onClick={needNick(start)}>Jogar agora</button>
        </div>
        <div className="mode-card">
          <h3>🌎 Sala pública</h3>
          <p>Joga com gente de todo lugar na modalidade escolhida. Se faltar gente em 15s, bots completam a mesa.</p>
          <button className="btn-play alt" onClick={needNick(() => onOnline({ type: 'public', mode: config.mode, name: nick() }))}>Procurar mesa</button>
        </div>
        <div className="mode-card">
          <h3>🔒 Sala privada</h3>
          <p>Cria uma sala com as regras acima e manda o link para os amigos.</p>
          <button className="btn-play alt" onClick={needNick(() => onOnline({ type: 'create', config, level, name: nick() }))}>Criar sala</button>
          <form className="join-code" onSubmit={(e) => { e.preventDefault(); if (code.trim()) needNick(() => onOnline({ type: 'join', code, name: nick() }))(); }}>
            <input value={code} maxLength={8} placeholder="Código" onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button type="submit">Entrar</button>
          </form>
        </div>
      </section>

      <footer className="foot">
        <a href="regras.html">Regras do dominó</a> · <a href="estrategias.html">Estratégias</a> · <a href="variacoes.html">Variações</a> · <a href="historia.html">História</a> · <a href="privacidade.html">Privacidade</a> · <a href="termos.html">Termos de uso</a>
        {' · '}<button className="link" onClick={() => { try { localStorage.removeItem('consent'); } catch { /* */ } location.reload(); }}>Cookies</button>
      </footer>
    </div>
  );
}
