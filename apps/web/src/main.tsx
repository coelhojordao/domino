import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Client, type Room } from '@colyseus/sdk';
import { Lobby, type LobbyResult, type OnlineRequest } from './components/Lobby';
import { Table } from './components/Table';
import { WaitingRoom } from './components/WaitingRoom';
import { onlineCtrl, useLocalCtrl, useRoom } from './controller';
import { ConsentBanner } from './components/ConsentBanner';
import './styles.css';

import { SERVER_URL, playerToken } from './player';

function LocalGame({ m, onExit }: { m: LobbyResult; onExit: () => void }) {
  const ctrl = useLocalCtrl(m.config, m.level, m.name);
  return <Table ctrl={ctrl} onExit={onExit} />;
}

// ---- voltar para a sala depois de atualizar a página ou cair a internet
const LAST_ROOM = 'lastRoom';
type LastRoom = { roomId: string; token: string; name: string; at: number };
function saveLastRoom(room: Room, name: string) {
  try { sessionStorage.setItem(LAST_ROOM, JSON.stringify({ roomId: room.roomId, token: room.reconnectionToken, name, at: Date.now() })); } catch { /* */ }
}
function readLastRoom(): LastRoom | null {
  try {
    const r = JSON.parse(sessionStorage.getItem(LAST_ROOM) ?? 'null') as LastRoom | null;
    return r && Date.now() - r.at < 6 * 3600_000 ? r : null;
  } catch { return null; }
}
function clearLastRoom() { try { sessionStorage.removeItem(LAST_ROOM); } catch { /* */ } }

/** Tenta reconectar com o token (mesma conexão); se não der, entra de novo pelo código e retoma o lugar. */
async function resumeRoom(last: LastRoom): Promise<Room> {
  const client = new Client(SERVER_URL);
  try {
    return await client.reconnect(last.token);
  } catch {
    return await client.joinById(last.roomId, { name: last.name, token: playerToken() });
  }
}

function OnlineGame({ room, onExit, onResume }: { room: Room; onExit: () => void; onResume: () => void }) {
  const { snap, recvAt, msgs, dropped, rewards, clearRewards } = useRoom(room);
  const phase = snap?.phase;
  useEffect(() => { if (phase === 'playing') clearRewards(); }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  if (dropped) {
    return (
      <div className="center-msg">
        <h2>Conexão perdida</h2>
        <p>A internet caiu ou o servidor reiniciou. Seu lugar fica guardado por alguns instantes.</p>
        <button className="btn-play" onClick={onResume}>Voltar para a sala</button>
        <button className="btn-ghost" onClick={onExit}>Voltar ao menu</button>
      </div>
    );
  }
  if (!snap) return <div className="center-msg"><div className="spinner" /><p>Entrando na sala…</p></div>;
  if (snap.phase === 'waiting' || !snap.game) return <WaitingRoom room={room} snap={snap} recvAt={recvAt} onExit={onExit} />;
  return <Table ctrl={onlineCtrl(room, snap, recvAt, msgs, rewards)} onExit={onExit} roomCode={snap.kind === 'private' ? snap.code : undefined} />;
}

type Screen =
  | { kind: 'lobby'; error?: string }
  | { kind: 'resuming' }
  | { kind: 'local'; m: LobbyResult; key: number }
  | { kind: 'connecting'; req: OnlineRequest }
  | { kind: 'online'; room: Room };

function App() {
  const [screen, setScreen] = useState<Screen>(() => (readLastRoom() ? { kind: 'resuming' } : { kind: 'lobby' }));
  const [slow, setSlow] = useState(false);
  const cancelled = useRef(false);

  useEffect(() => {
    if (screen.kind !== 'connecting') { setSlow(false); return; }
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, [screen.kind]);

  // atualizou a página no meio de uma sala: volta sozinho para ela
  const resume = async () => {
    const last = readLastRoom();
    if (!last) { setScreen({ kind: 'lobby' }); return; }
    setScreen({ kind: 'resuming' });
    try {
      const room = await resumeRoom(last);
      saveLastRoom(room, last.name);
      setScreen({ kind: 'online', room });
    } catch {
      clearLastRoom();
      setScreen({ kind: 'lobby', error: 'A sala em que você estava já terminou.' });
    }
  };
  useEffect(() => { if (screen.kind === 'resuming') void resume(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async (req: OnlineRequest) => {
    cancelled.current = false;
    setScreen({ kind: 'connecting', req });
    try {
      const client = new Client(SERVER_URL);
      const token = playerToken();
      const room = req.type === 'public'
        ? await client.joinOrCreate('publica', { mode: req.mode, name: req.name, token })
        : req.type === 'create'
          ? await client.create('privada', { config: req.config, level: req.level, name: req.name, token })
          : req.type === 'solo'
            ? await client.create('solo', { config: req.config, level: req.level, name: req.name, token })
            : await client.joinById(req.code.toUpperCase().trim(), { name: req.name, token });
      if (cancelled.current) { void room.leave(); return; }
      if (req.type === 'join') history.replaceState(null, '', location.pathname);
      saveLastRoom(room, req.name);
      setScreen({ kind: 'online', room });
    } catch (e) {
      if (cancelled.current) return;
      // contra bots: se o servidor não responde, joga no navegador mesmo (sem contar progresso)
      if (req.type === 'solo') { setScreen({ kind: 'local', m: req, key: Date.now() }); return; }
      const msg = String((e as Error)?.message ?? e);
      setScreen({
        kind: 'lobby',
        error: req.type === 'join' && /not found|locked|full|cheia/i.test(msg)
          ? 'Sala não encontrada, cheia ou já começou. Confira o código.'
          : 'Não deu para conectar ao servidor. Tente de novo em instantes.',
      });
    }
  };

  const exit = () => {
    clearLastRoom();
    if (screen.kind === 'online') void screen.room.leave();
    setScreen({ kind: 'lobby' });
  };

  if (screen.kind === 'local') return <LocalGame key={screen.key} m={screen.m} onExit={exit} />;
  if (screen.kind === 'online') return <OnlineGame room={screen.room} onExit={exit} onResume={() => void resume()} />;
  if (screen.kind === 'resuming') return <div className="center-msg"><div className="spinner" /><p>Voltando para a sala…</p></div>;
  if (screen.kind === 'connecting') {
    return (
      <div className="center-msg">
        <div className="spinner" />
        <p>Conectando ao servidor…</p>
        {slow && <small>O servidor gratuito dorme quando ninguém está jogando. Pode levar até 1 minuto para acordar.</small>}
        {slow && screen.req.type === 'solo' && (
          <button className="btn-ghost" onClick={() => { cancelled.current = true; setScreen({ kind: 'local', m: screen.req as LobbyResult, key: Date.now() }); }}>
            Jogar offline agora (não conta no ranking)
          </button>
        )}
        <button className="btn-ghost" onClick={() => { cancelled.current = true; setScreen({ kind: 'lobby' }); }}>Cancelar</button>
      </div>
    );
  }
  return (
    <Lobby error={screen.error}
      onPlay={(m) => setScreen({ kind: 'local', m, key: Date.now() })}
      onOnline={connect} />
  );
}

createRoot(document.getElementById('root')!).render(<><App /><ConsentBanner /></>);
