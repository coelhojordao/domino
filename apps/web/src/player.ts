import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_EQUIPPED, type Equipped } from '@domino/engine';

export const SERVER_URL = (import.meta.env.VITE_SERVER_URL as string | undefined) || 'ws://localhost:2567';
const API = SERVER_URL.replace(/^ws/, 'http') + '/api';

/** Conta automática: um token secreto aleatório guardado no navegador. */
export function playerToken() {
  try {
    let t = localStorage.getItem('playerToken');
    if (!t) {
      t = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)) + (crypto.randomUUID?.() ?? Date.now().toString(36));
      localStorage.setItem('playerToken', t);
    }
    return t;
  } catch { return ''; }
}

export interface Profile {
  id: string; nick: string; coins: number; xp: number; level: number; games: number; wins: number; roundsWon: number;
  batidas: { simples: number; carroca: number; laELo: number; cruzada: number; cinco: number; trancado: number };
  streak: number; bestStreak: number; unlocked: string[]; equipped: Equipped; adRewardsLeft: number;
  week: { points: number; games: number; wins: number; position: number | null };
  google: boolean;
  daily: { available: boolean; streak: number; nextDay: number; rewards: number[] };
  missions: { key: string; title: string; goal: number; progress: number; reward: number; claimed: boolean }[];
  chatBannedUntil: string | null;
}
export type RankPeriod = 'dia' | 'semana' | 'geral';
export interface Ranking {
  period?: RankPeriod; weekStart: string; endsAt: string;
  top: { position: number; nick: string; avatar: string; points: number; games: number; wins: number; isMe: boolean }[];
  me: { position: number | null; points: number } | null;
}

async function post<T>(path: string, body: object): Promise<T> {
  const r = await fetch(`${API}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: playerToken(), ...body }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? 'erro');
  return data as T;
}

export const api = {
  me: (nick: string) => post<Profile>('/me', { nick }),
  buy: (item: string) => post<Profile>('/buy', { item }),
  equip: (item: string) => post<Profile>('/equip', { item }),
  adReward: () => post<Profile>('/ad-reward', {}),
  ranking: (period: RankPeriod = 'semana') => post<Ranking>('/ranking', { period }),
  online: () => fetch(`${API}/online`).then((r) => r.json() as Promise<{ online: number; db: boolean }>),
  config: () => fetch(`${API}/config`).then((r) => r.json() as Promise<{ googleClientId: string | null }>),
  google: (credential: string, nick: string) => post<Profile>('/google', { credential, nick }),
  daily: () => post<{ reward: number; streak: number; profile: Profile }>('/daily', {}),
  mission: (key: string) => post<{ reward: number; profile: Profile }>('/mission', { key }),
};

/** Aplica pele das peças e da mesa na página inteira. */
export function applyCosmetics(eq: Equipped) {
  const b = document.body;
  b.className = b.className.replace(/\b(skin|table)-\S+/g, '').trim();
  b.classList.add(`skin-${eq.tile}`, `table-${eq.table}`);
  try { localStorage.setItem('equipped', JSON.stringify(eq)); } catch { /* */ }
}
// aplica o último visual salvo já na abertura (antes do servidor responder)
try { applyCosmetics({ ...DEFAULT_EQUIPPED, ...JSON.parse(localStorage.getItem('equipped') ?? '{}') }); } catch { applyCosmetics(DEFAULT_EQUIPPED); }

// ---- cópia do perfil no navegador (evita ir ao servidor a cada recarregamento) ----
const CACHE_KEY = 'profileCache';
const CACHE_MS = 10 * 60 * 1000; // 10 minutos
interface Cached { at: number; token: string; nick: string; profile: Profile }

function readCache(): Cached | null {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as Cached | null;
    return c && c.token === playerToken() ? c : null;
  } catch { return null; }
}
function writeCache(p: Profile, nick: string) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), token: playerToken(), nick, profile: p })); } catch { /* */ }
}
/** Chamar quando algo muda no servidor (fim de partida, compra em outra aba…). */
export function invalidateProfile() {
  try { localStorage.removeItem(CACHE_KEY); ['dia', 'semana', 'geral'].forEach((k) => localStorage.removeItem(`rankingCache:${k}`)); } catch { /* */ }
}

/** Perfil do jogador: mostra na hora a cópia salva e só consulta o servidor quando precisa. */
export function usePlayer(nick: string) {
  const [profile, setProfile] = useState<Profile | null>(() => readCache()?.profile ?? null);
  const [offline, setOffline] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const refresh = useCallback(async (n = nick) => {
    try {
      const p = await api.me(n.trim());
      setProfile(p); setOffline(false); applyCosmetics(p.equipped);
      writeCache(p, n.trim());
      return p;
    } catch { setOffline(true); return null; }
  }, [nick]);

  // atualiza o apelido no servidor um pouco depois de parar de digitar
  useEffect(() => {
    clearTimeout(timer.current);
    // cópia recente e mesmo apelido: não precisa ir ao servidor
    const c = readCache();
    if (c && Date.now() - c.at < CACHE_MS && c.nick === nick.trim()) return;
    timer.current = setTimeout(() => { void refresh(nick); }, profile ? 900 : 0);
    return () => clearTimeout(timer.current);
  }, [nick]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (fn: () => Promise<Profile>) => {
    const p = await fn();
    setProfile(p); applyCosmetics(p.equipped);
    writeCache(p, nick.trim());
    return p;
  };

  /** Sai da conta Google: este navegador ganha uma conta automática nova (o progresso fica na conta Google). */
  const logout = async () => {
    try { localStorage.removeItem('playerToken'); } catch { /* */ }
    invalidateProfile();
    playerToken();
    return refresh(nick);
  };

  return {
    profile, offline, refresh, logout,
    google: (credential: string) => run(() => api.google(credential, nick.trim())),
    claimDaily: async () => { const r = await api.daily(); await run(async () => r.profile); return r.reward; },
    claimMission: async (key: string) => { const r = await api.mission(key); await run(async () => r.profile); return r.reward; },
    buy: (id: string) => run(() => api.buy(id)),
    equip: (id: string) => run(() => api.equip(id)),
    adReward: () => run(() => api.adReward()),
  };
}
