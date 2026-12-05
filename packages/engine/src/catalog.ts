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
  coinsPerMatch: 3,
  coinsPerRoundWon: 2,
  coinsPerWin: 10,
  adCoins: 20,
  adPerDay: 5,
};

/** Pontos do ranking semanal: rodadas ganhas pelo time + 5 por vitória. Contra só bots vale metade. */
export function rankingPoints(roundsWon: number, won: boolean, soloVsBots: boolean) {
  const p = roundsWon + (won ? 5 : 0);
  return soloVsBots ? Math.floor(p / 2) : p;
}

/** Nível a partir do XP (XP = soma dos pontos de ranking de todas as semanas). */
export const levelFromXp = (xp: number) => Math.floor(Math.sqrt(xp / 8)) + 1;
