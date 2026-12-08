/** Itens visuais (só aparência, nunca dão vantagem no jogo). */
export type ItemSlot = 'tile' | 'table' | 'avatar';

export interface CatalogItem {
  id: string; // ex.: "tile:marfim"
  slot: ItemSlot;
  key: string; // ex.: "marfim"
  name: string;
  price: number; // 0 = já vem liberado
  emoji?: string; // avatares
}

const item = (slot: ItemSlot, key: string, name: string, price: number, emoji?: string): CatalogItem =>
  ({ id: `${slot}:${key}`, slot, key, name, price, emoji });

export const CATALOG: CatalogItem[] = [
  item('tile', 'classico', 'Branco clássico', 0),
  item('tile', 'colorido', 'Azul colorido', 150),
  item('tile', 'verde', 'Verde bilhar', 150),
  item('tile', 'preto', 'Preto fosco', 200),
  item('tile', 'madeira', 'Madeira', 250),
  item('tile', 'ouro', 'Ouro', 500),

  item('table', 'verde', 'Feltro verde', 0),
  item('table', 'azul', 'Feltro azul', 120),
  item('table', 'vinho', 'Feltro vinho', 150),
  item('table', 'madeira', 'Mesa de madeira', 250),
  item('table', 'bar', 'Mesa de bar', 300),

  item('avatar', 'letra', 'Inicial do nome', 0),
  item('avatar', 'galo', 'Galo', 60, '🐓'),
  item('avatar', 'dado', 'Dado', 60, '🎲'),
  item('avatar', 'cacto', 'Cacto', 60, '🌵'),
  item('avatar', 'leao', 'Leão', 80, '🦁'),
  item('avatar', 'oculos', 'Estiloso', 80, '😎'),
  item('avatar', 'tubarao', 'Tubarão', 100, '🦈'),
  item('avatar', 'fogo', 'Fogo', 120, '🔥'),
  item('avatar', 'coroa', 'Coroa', 200, '👑'),
];

export const catalogItem = (id: string) => CATALOG.find((i) => i.id === id);

export interface Equipped { tile: string; table: string; avatar: string }
export const DEFAULT_EQUIPPED: Equipped = { tile: 'classico', table: 'verde', avatar: 'letra' };

export const avatarEmoji = (key?: string) => (key ? CATALOG.find((i) => i.id === `avatar:${key}`)?.emoji : undefined);

/** Recompensas por partida online (o servidor é quem aplica). */
export const REWARDS = {
  coinsPerMatch: 2,
  coinsPerRoundWon: 1,
  coinsPerWin: 6,
  adCoins: 20,
  adPerDay: 5,
};

/** Pontos do ranking semanal: rodadas ganhas pelo time + 5 por vitória. Contra só bots vale metade (só para XP: essas partidas não entram no ranking). */
export function rankingPoints(roundsWon: number, won: boolean, soloVsBots: boolean) {
  const p = roundsWon + (won ? 5 : 0);
  return soloVsBots ? Math.floor(p / 2) : p;
}

/** Nível a partir do XP (XP = soma dos pontos de ranking de todas as semanas). */
export const levelFromXp = (xp: number) => Math.floor(Math.sqrt(xp / 8)) + 1;

// ------------------------------------------------------------------ bônus diário

/** Moedas por dia seguido de acesso (o 8º dia volta ao 1º valor). */
/**
 * Moedas de uma partida: proporcionais aos pontos para vencer (partida curta paga menos).
 * Referência: 10 pontos por batida (ou 250 na soma das peças) paga o valor cheio.
 */
export function matchCoins(m: { roundsWon: number; won: boolean; target: number; scoring: 'batidas' | 'pontos' }) {
  const full = m.scoring === 'batidas' ? 10 : 250;
  const scale = Math.min(1.5, Math.max(0.1, m.target / full));
  const base = REWARDS.coinsPerMatch + m.roundsWon * REWARDS.coinsPerRoundWon + (m.won ? REWARDS.coinsPerWin : 0);
  return Math.max(1, Math.round(base * scale));
}

export const DAILY_REWARDS = [10, 15, 20, 25, 30, 40, 60];

// ------------------------------------------------------------------ missões do dia

/** O que uma partida terminada conta para as missões. */
export interface MatchFacts {
  won: boolean;
  roundsWon: number;
  batidas: Partial<Record<'simples' | 'carroca' | 'la-e-lo' | 'cruzada' | 'cinco-carrocas' | 'trancado', number>>;
  mode: '1x1' | '2x2' | '4-individual';
  kind: 'public' | 'private' | 'solo';
}

export interface MissionDef {
  key: string;
  title: string;
  goal: number;
  reward: number;
  /** quanto esta partida avança a missão */
  count: (m: MatchFacts) => number;
}

export const MISSIONS: MissionDef[] = [
  { key: 'jogar3', title: 'Jogue 3 partidas', goal: 3, reward: 20, count: () => 1 },
  { key: 'jogar5', title: 'Jogue 5 partidas', goal: 5, reward: 35, count: () => 1 },
  { key: 'vencer1', title: 'Vença 1 partida', goal: 1, reward: 20, count: (m) => (m.won ? 1 : 0) },
  { key: 'vencer3', title: 'Vença 3 partidas', goal: 3, reward: 45, count: (m) => (m.won ? 1 : 0) },
  { key: 'rodadas8', title: 'Ganhe 8 rodadas', goal: 8, reward: 30, count: (m) => m.roundsWon },
  { key: 'laelo', title: 'Bata de lá-e-lô', goal: 1, reward: 30, count: (m) => m.batidas['la-e-lo'] ?? 0 },
  { key: 'carroca2', title: 'Bata de carroça 2 vezes', goal: 2, reward: 25, count: (m) => m.batidas.carroca ?? 0 },
  { key: 'cruzada', title: 'Bata de cruzada', goal: 1, reward: 50, count: (m) => m.batidas.cruzada ?? 0 },
  { key: 'trancar', title: 'Vença um jogo trancado', goal: 1, reward: 25, count: (m) => m.batidas.trancado ?? 0 },
  { key: 'dupla', title: 'Vença uma partida em dupla', goal: 1, reward: 30, count: (m) => (m.won && m.mode === '2x2' ? 1 : 0) },
  { key: 'publica', title: 'Jogue 2 partidas na sala pública', goal: 2, reward: 30, count: (m) => (m.kind === 'public' ? 1 : 0) },
  { key: 'amigos', title: 'Jogue com amigos numa sala privada', goal: 1, reward: 30, count: (m) => (m.kind === 'private' ? 1 : 0) },
  { key: 'batidas5', title: 'Bata 5 vezes (qualquer batida)', goal: 5, reward: 30,
    count: (m) => Object.entries(m.batidas).filter(([k]) => k !== 'trancado').reduce((s, [, v]) => s + (v ?? 0), 0) },
];

/** As 3 missões do dia: iguais para todo mundo, sorteadas pela data (AAAA-MM-DD). */
export function missionsForDay(day: string): MissionDef[] {
  let h = 0;
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pool = [...MISSIONS];
  const out: MissionDef[] = [];
  // sempre uma de "jogar", depois duas variadas
  const play = pool.filter((m) => m.key.startsWith('jogar'));
  out.push(play[h % play.length]);
  const rest = pool.filter((m) => !m.key.startsWith('jogar'));
  for (let i = 0; i < 2; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    out.push(rest.splice(h % rest.length, 1)[0]);
  }
  return out;
}

// ------------------------------------------------------------------ conquistas

export interface AchievementStats {
  games: number; wins: number; roundsWon: number; bestStreak: number; google: boolean; unlocked: number;
  batidas: { simples: number; carroca: number; laELo: number; cruzada: number; cinco: number; trancado: number };
}
export interface AchievementDef { key: string; icon: string; title: string; desc: string; goal: number; value: (s: AchievementStats) => number }

export const ACHIEVEMENTS: AchievementDef[] = [
  { key: 'estreia', icon: '🎲', title: 'Estreia', desc: 'Termine sua primeira partida', goal: 1, value: (s) => s.games },
  { key: 'vitoria', icon: '🏅', title: 'Primeira vitória', desc: 'Vença uma partida', goal: 1, value: (s) => s.wins },
  { key: 'veterano', icon: '🎖️', title: 'Veterano de praça', desc: 'Jogue 50 partidas', goal: 50, value: (s) => s.games },
  { key: 'centenario', icon: '💯', title: 'Centenário', desc: 'Jogue 100 partidas', goal: 100, value: (s) => s.games },
  { key: 'campeao', icon: '🏆', title: 'Campeão', desc: 'Vença 50 partidas', goal: 50, value: (s) => s.wins },
  { key: 'chamas', icon: '🔥', title: 'Em chamas', desc: 'Vença 3 partidas seguidas', goal: 3, value: (s) => s.bestStreak },
  { key: 'imparavel', icon: '⚡', title: 'Imparável', desc: 'Vença 7 partidas seguidas', goal: 7, value: (s) => s.bestStreak },
  { key: 'laelo', icon: '↔️', title: 'Lá e lô', desc: 'Bata de lá-e-lô', goal: 1, value: (s) => s.batidas.laELo },
  { key: 'mestrelaelo', icon: '🎯', title: 'Mestre do lá-e-lô', desc: 'Bata de lá-e-lô 10 vezes', goal: 10, value: (s) => s.batidas.laELo },
  { key: 'cruzada', icon: '✖️', title: 'Cruzada!', desc: 'Bata de cruzada', goal: 1, value: (s) => s.batidas.cruzada },
  { key: 'reicruzada', icon: '👑', title: 'Rei da cruzada', desc: 'Bata de cruzada 10 vezes', goal: 10, value: (s) => s.batidas.cruzada },
  { key: 'carroceiro', icon: '🛞', title: 'Carroceiro', desc: 'Bata de carroça 20 vezes', goal: 20, value: (s) => s.batidas.carroca },
  { key: 'sorte', icon: '🍀', title: 'Sorte grande', desc: 'Receba 5 carroças na mão', goal: 1, value: (s) => s.batidas.cinco },
  { key: 'trancador', icon: '🔒', title: 'Trancador', desc: 'Vença 10 jogos trancados', goal: 10, value: (s) => s.batidas.trancado },
  { key: 'rodadas', icon: '📈', title: 'Mão boa', desc: 'Ganhe 200 rodadas', goal: 200, value: (s) => s.roundsWon },
  { key: 'colecionador', icon: '🧳', title: 'Colecionador', desc: 'Libere 8 itens na loja', goal: 8, value: (s) => s.unlocked },
  { key: 'google', icon: '🔐', title: 'Progresso seguro', desc: 'Entre com o Google', goal: 1, value: (s) => (s.google ? 1 : 0) },
];
