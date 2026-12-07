import { describe, expect, it } from 'vitest';
import {
  applyMove, batidaKind, BATIDA_POINTS, botMove, createGame, DEFAULT_CONFIG, fullSet, legalMoves, locksGame, nextRound, viewFor,
  type GameConfig, type GameState, type Tile,
} from '../src';

function seeded(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
}
const bots = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `b${i}`, name: `Bot ${i}`, isBot: true }));

function playMatch(config: GameConfig, seed: number, level: 'facil' | 'medio' | 'dificil' = 'medio') {
  const rng = seeded(seed);
  const n = config.mode === '1x1' ? 2 : 4;
  const g = createGame(config, bots(n), rng);
  let guard = 0;
  while (g.status !== 'matchOver') {
    if (g.status === 'roundOver') { nextRound(g, rng); continue; }
    applyMove(g, botMove(g, level, rng));
    checkInvariants(g);
    if (++guard > 20000) throw new Error('loop');
  }
  return g;
}

function checkInvariants(g: GameState) {
  const all = [...g.board.map((p) => p.tile), ...g.boneyard, ...g.seats.flatMap((s) => s.hand)];
  expect(all.length).toBe(28);
  expect(new Set(all.map((t) => t.join('-'))).size).toBe(28);
  for (let i = 1; i < g.board.length; i++) expect(g.board[i - 1].right).toBe(g.board[i].left);
}

describe('motor', () => {
  it('tem 28 peças', () => expect(fullSet()).toHaveLength(28));

  it('no 2x2 começa quem tem a 6-6 e é obrigado a jogá-la', () => {
    const g = createGame(DEFAULT_CONFIG, bots(4), seeded(1));
    expect(g.seats[g.current].hand.some((t) => t[0] === 6 && t[1] === 6)).toBe(true);
    expect(legalMoves(g)).toEqual([{ type: 'play', tile: [6, 6], side: 'right' }]);
  });

  it('rejeita jogada inválida', () => {
    const g = createGame(DEFAULT_CONFIG, bots(4), seeded(2));
    expect(() => applyMove(g, { type: 'pass' })).toThrow();
  });

  it('classifica as batidas', () => {
    const g = createGame(DEFAULT_CONFIG, bots(4), seeded(3));
    const set = (l: number, r: number) => { g.board = [{ tile: [l, r] as Tile, left: l, right: r }]; };
    set(3, 5); expect(batidaKind(g, [3, 5])).toBe('la-e-lo');
    set(3, 5); expect(batidaKind(g, [1, 5])).toBe('simples');
    set(4, 4); expect(batidaKind(g, [4, 4])).toBe('cruzada');
    set(4, 2); expect(batidaKind(g, [2, 2])).toBe('carroca');
  });

  for (const mode of ['1x1', '2x2', '4-individual'] as const) {
    for (const scoring of ['batidas', 'pontos'] as const) {
      for (const draw of [false, true]) {
        it(`partida completa ${mode} ${scoring} compra=${draw}`, () => {
          for (let seed = 1; seed <= 15; seed++) {
            const target = scoring === 'batidas' ? 5 : 60;
            const g = playMatch({ ...DEFAULT_CONFIG, mode, scoring, draw, target }, seed);
            expect(Math.max(...g.scores)).toBeGreaterThanOrEqual(target);
            expect(g.scores.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
          }
        });
      }
    }
  }

  it('bot difícil ganha do fácil na maioria das partidas', () => {
    let wins = 0, losses = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const rng = seeded(seed);
      const g = createGame({ ...DEFAULT_CONFIG, target: 1 }, bots(4), rng);
      while (g.status === 'playing') applyMove(g, botMove(g, g.current % 2 === 0 ? 'dificil' : 'facil', rng));
      if (g.scores[0] > g.scores[1]) wins++; else if (g.scores[1] > g.scores[0]) losses++;
    }
    expect(wins).toBeGreaterThan(losses);
  });
});

describe('regra das 5 carroças', () => {
  it('quem recebe 5+ carroças ganha a rodada na hora, sem mudar a distribuição', () => {
    let found = 0;
    for (let seed = 1; seed <= 4000 && found < 3; seed++) {
      const g = createGame({ ...DEFAULT_CONFIG, target: 10 }, bots(4), seeded(seed));
      const lucky = g.seats.findIndex((s) => s.hand.filter((t) => t[0] === t[1]).length >= 5);
      if (lucky < 0) { expect(g.status).toBe('playing'); continue; }
      found++;
      expect(g.status).toBe('roundOver');
      expect(g.lastResult?.kind).toBe('cinco-carrocas');
      expect(g.lastResult?.winnerSeat).toBe(lucky);
      expect(g.scores[g.seats[lucky].team]).toBe(4);
      expect(g.board).toHaveLength(0);
      // a mão continua do jeito que foi dada (7 peças cada)
      g.seats.forEach((s) => expect(s.hand).toHaveLength(7));
      nextRound(g, seeded(seed + 1));
      expect(g.current).toBe(lucky);
    }
    expect(found).toBeGreaterThan(0);
  });
});

describe('variação: valor das 5 carroças', () => {
  for (const v of [0, 2] as const) {
    it(`fiveDoubles = ${v}`, () => {
      for (let seed = 1; seed <= 4000; seed++) {
        const probe = createGame({ ...DEFAULT_CONFIG, target: 10 }, bots(4), seeded(seed));
        if (probe.lastResult?.kind !== 'cinco-carrocas') continue;
        const g = createGame({ ...DEFAULT_CONFIG, target: 10, fiveDoubles: v }, bots(4), seeded(seed));
        if (v === 0) { expect(g.status).toBe('playing'); expect(g.lastResult).toBeNull(); }
        else { expect(g.lastResult?.points).toBe(2); }
        return;
      }
      throw new Error('nenhum sorteio com 5 carroças');
    });
  }
});

import { missionsForDay, MISSIONS } from '../src';
describe('missões do dia', () => {
  it('sorteia 3 missões diferentes, iguais no mesmo dia', () => {
    for (const d of ['2026-12-05', '2026-12-06', '2027-01-01', '2027-03-15']) {
      const a = missionsForDay(d), b = missionsForDay(d);
      expect(a).toHaveLength(3);
      expect(new Set(a.map((m) => m.key)).size).toBe(3);
      expect(a.map((m) => m.key)).toEqual(b.map((m) => m.key));
      expect(a[0].key.startsWith('jogar')).toBe(true);
    }
    expect(MISSIONS.length).toBeGreaterThan(5);
  });
});

describe('ajustes de regra (dez/2026)', () => {
  it('lá-e-lô só com pontas diferentes; pontas iguais é batida simples', () => {
    const g = createGame({ ...DEFAULT_CONFIG, mode: '1x1' }, bots(2), seeded(1));
    expect(batidaKind(g, [4, 2], [4, 2])).toBe('la-e-lo');
    expect(batidaKind(g, [4, 1], [4, 4])).toBe('simples');
    expect(batidaKind(g, [4, 4], [4, 4])).toBe('cruzada');
  });

  it('a partida acaba quando alguém chega nos pontos para vencer', () => {
    const g = playMatch({ ...DEFAULT_CONFIG, target: 4 }, 11);
    const w = g.scores.findIndex((s) => s >= 4);
    expect(w).toBeGreaterThanOrEqual(0);
    expect(g.series[w]).toBe(1);
  });

  it('lá-e-lô vale 2 pontos', () => expect(BATIDA_POINTS['la-e-lo']).toBe(2));

  /** monta uma mesa 1x1 controlada: pontas 2 e 3 */
  function mesa(myHand: Tile[], otherHand: Tile[]): GameState {
    const g = createGame({ ...DEFAULT_CONFIG, mode: '1x1', draw: false }, bots(2), seeded(3));
    g.board = [{ tile: [2, 3], left: 2, right: 3 }];
    g.origin = 0; g.mustPlay = null; g.current = 0; g.boneyard = []; g.status = 'playing';
    g.seats[0].hand = myHand; g.seats[1].hand = otherHand;
    return g;
  }

  it('não deixa trancar quando há outra jogada', () => {
    // jogar 3-2 na direita deixa pontas 2-2; ninguém tem 2 → tranca. A 3-5 não tranca.
    const g = mesa([[2, 3], [3, 5], [6, 6]], [[5, 6], [4, 4]]);
    expect(locksGame(g, 0, [2, 3], 'right')).toBe(true);
    const moves = legalMoves(g);
    expect(moves.some((m) => m.type === 'play' && m.tile[0] === 2 && m.tile[1] === 3 && m.side === 'right')).toBe(false);
    expect(moves.some((m) => m.type === 'play' && m.tile[1] === 5)).toBe(true);
  });

  it('deixa trancar quando é a única opção', () => {
    const g = mesa([[2, 3], [6, 6]], [[5, 6], [4, 4]]);
    const moves = legalMoves(g);
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.every((m) => m.type === 'play' && locksGame(g, 0, m.tile, m.side))).toBe(true);
  });

  it('a visão do cliente traz as jogadas válidas calculadas com todas as mãos', () => {
    const g = mesa([[2, 3], [3, 5], [6, 6]], [[5, 6], [4, 4]]);
    const v = viewFor(g, 0);
    expect(v.allowed).toEqual(legalMoves(g));
    expect(viewFor(g, 1).allowed).toBeUndefined();
  });

  it('placar geral: 1 ponto para quem vence a partida e segue na revanche', () => {
    const g = playMatch({ ...DEFAULT_CONFIG, target: 4 }, 7);
    const max = Math.max(...g.scores);
    const leaders = g.scores.filter((s) => s === max).length;
    expect(g.series.reduce((a, b) => a + b, 0)).toBe(leaders === 1 ? 1 : 0);
    const again = createGame(g.config, bots(4), seeded(8), g.series);
    expect(again.series).toEqual(g.series);
    expect(again.scores).toEqual([0, 0]);
  });
});

describe('moedas por partida', () => {
  it('partida curta paga menos e vitória paga mais que derrota', async () => {
    const { matchCoins } = await import('../src');
    const curta = matchCoins({ roundsWon: 3, won: true, target: 4, scoring: 'batidas' });
    const longa = matchCoins({ roundsWon: 8, won: true, target: 10, scoring: 'batidas' });
    const derrota = matchCoins({ roundsWon: 1, won: false, target: 4, scoring: 'batidas' });
    expect(curta).toBeLessThan(longa);
    expect(derrota).toBeLessThan(curta);
    expect(derrota).toBeGreaterThanOrEqual(1);
  });
});
