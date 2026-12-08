import { Room, type Client } from 'colyseus';
import {
  applyMove, botMove, createGame, DEFAULT_CONFIG, defaultTarget, matchTarget, nextRound, seatCount, viewFor,
  type BotLevel, type GameConfig, type GameState, type Move,
} from '@domino/engine';
import { identify, recordMatch, reportPlayer, chatBannedUntil, censor, type MatchResult } from './players';

/** Quantos humanos estão conectados em todas as salas (para o "X jogando agora"). */
export const presence = { online: 0 };

const BOT_NAMES = ['Zé Carroça', 'Dona Lurdes', 'Tião', 'Marquinhos', 'Cida', 'Seu Bené', 'Toninho', 'Neide'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem 0/O/1/I para não confundir
const PUBLIC_WAIT_MS = 15_000; // tempo esperando gente na sala pública antes de completar com bots

interface SeatSlot {
  sessionId: string | null; name: string; connected: boolean; isBot: boolean; playerId?: string; avatar?: string; bannedUntil?: number | null;
  /** quem saiu no meio da partida (o bot está segurando o lugar até ele voltar) */
  left?: { name: string; playerId?: string; avatar?: string };
}

export interface RoomOptions {
  kind: 'public' | 'private' | 'solo';
  token?: string;
  mode?: GameConfig['mode'];
  config?: Partial<GameConfig>;
  level?: BotLevel;
  name?: string;
}

const clean = (s: unknown, max: number) => String(s ?? '').replace(/[<>]/g, '').trim().slice(0, max);

function sanitizeConfig(c: Partial<GameConfig> = {}): GameConfig {
  const mode = (['1x1', '2x2', '4-individual'] as const).includes(c.mode as never) ? c.mode! : DEFAULT_CONFIG.mode;
  return {
    mode,
    draw: !!c.draw && mode === '1x1',
    scoring: c.scoring === 'pontos' ? 'pontos' : 'batidas',
    target: Math.min(500, Math.max(1, Math.floor(Number(c.target) || defaultTarget(c.scoring === 'pontos' ? 'pontos' : 'batidas')))),
    turnSeconds: [0, 10, 20, 30].includes(Number(c.turnSeconds)) ? Number(c.turnSeconds) : 20,
    pauseSeconds: [0, 3, 5, 10].includes(Number(c.pauseSeconds)) ? Number(c.pauseSeconds) : 5,
    fiveDoubles: c.fiveDoubles === 0 || c.fiveDoubles === 2 ? c.fiveDoubles : 4,
  };
}

export class DominoRoom extends Room {
  kind: 'public' | 'private' | 'solo' = 'public';
  recorded = false;
  humansAtStart = 0;
  config: GameConfig = DEFAULT_CONFIG;
  level: BotLevel = 'medio';
  slots: SeatSlot[] = [];
  hostSeat = 0;
  phase: 'waiting' | 'playing' | 'finished' = 'waiting';
  game: GameState | null = null;
  timers: ReturnType<typeof setTimeout>[] = [];
  startAt: number | null = null;
  turnEndsAt: number | null = null;
  nextRoundAt: number | null = null;
  lastChat = new Map<string, number>();
  /** últimas mensagens de cada assento (vão junto na denúncia) e controle de repetição */
  recentMsgs = new Map<number, string[]>();
  reported = new Set<string>();
  /** assentos que já clicaram em "Próxima rodada" */
  ready = new Set<number>();

  async onCreate(options: RoomOptions) {
    this.kind = options.kind === 'private' || options.kind === 'solo' ? options.kind : 'public';
    this.config = this.kind === 'public'
      ? { ...DEFAULT_CONFIG, mode: sanitizeConfig({ mode: options.mode }).mode, target: 4, turnSeconds: 20 }
      : sanitizeConfig(options.config);
    this.level = (['facil', 'medio', 'dificil'] as const).includes(options.level as never) ? options.level! : 'medio';
    const n = seatCount(this.config);
    // folga para quem atualiza a página (a conexão antiga fica reservada enquanto espera reconectar);
    // a lotação de verdade é controlada no onJoin
    this.maxClients = this.kind === 'solo' ? 2 : n * 2;
    this.slots = Array.from({ length: n }, () => ({ sessionId: null, name: '', connected: false, isBot: false }));

    if (this.kind === 'solo') await this.setPrivate(true);
    if (this.kind === 'private') {
      // código curto para mandar no WhatsApp
      this.roomId = Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
      await this.setPrivate(true);
    }
    await this.setMetadata({ mode: this.config.mode, kind: this.kind });

    this.onMessage('move', (client, move: Move) => this.handleMove(client, move));
    // o cliente pede o estado assim que registra os handlers
    this.onMessage('hello', () => this.sync());
    this.onMessage('chat', (client, text: string) => this.handleChat(client, text));
    this.onMessage('start', (client, data: { level?: BotLevel }) => {
      if (this.seatOf(client) !== this.hostSeat || this.phase !== 'waiting') return;
      if (data?.level && ['facil', 'medio', 'dificil'].includes(data.level)) this.level = data.level;
      this.startMatch();
    });
    this.onMessage('ready', (client) => {
      const seat = this.seatOf(client);
      if (seat < 0 || this.game?.status !== 'roundOver') return;
      this.ready.add(seat);
      if (this.allReady()) this.advanceRound(); else this.sync();
    });
    this.onMessage('report', (client, data: { seat?: number; reason?: string }) => { void this.handleReport(client, data); });
    this.onMessage('rematch', (client) => {
      if (this.phase !== 'finished' || this.seatOf(client) < 0) return;
      this.startMatch();
    });
  }

  async onJoin(client: Client, options: RoomOptions) {
    const who = await identify(options?.token);
    const name = clean(options?.name, 16) || 'Jogador';
    if (this.phase !== 'waiting') { await this.rejoin(client, who, name); return; }
    // sala de espera: se a própria pessoa caiu (atualizou a página), volta para o mesmo lugar
    const own = this.slots.findIndex((s) => s.sessionId && !s.connected && ((!!who?.id && s.playerId === who.id) || s.name === name));
    if (own >= 0) {
      this.dropOld(this.slots[own].sessionId);
      this.slots[own] = { ...this.slots[own], sessionId: client.sessionId, connected: true };
      this.sync();
      return;
    }
    const seat = this.slots.findIndex((s) => !s.sessionId && !s.isBot);
    if (seat < 0) throw new Error('Mesa cheia');
    if (this.slots[seat].sessionId) throw new Error('Mesa cheia'); // outro entrou enquanto consultava o banco
    this.slots[seat] = {
      sessionId: client.sessionId, name, connected: true, isBot: false,
      playerId: who?.id, avatar: who?.avatar, bannedUntil: await chatBannedUntil(who?.id),
    };
    presence.online += 1;
    if (this.kind === 'solo') { this.startMatch(); return; }
    if (!this.slots.some((s, i) => i !== seat && s.sessionId)) this.hostSeat = seat;

    if (this.kind === 'public' && this.phase === 'waiting') {
      if (this.slots.every((s) => s.sessionId)) this.startMatch();
      else if (!this.startAt) {
        this.startAt = Date.now() + PUBLIC_WAIT_MS;
        this.later(PUBLIC_WAIT_MS, () => { if (this.phase === 'waiting') this.startMatch(); });
      }
    }
    this.sync();
  }

  onDrop(client: Client) {
    const seat = this.seatOf(client);
    if (seat < 0) return;
    // caiu ou atualizou a página: segura o lugar (inclusive na sala de espera, e mesmo sendo o dono)
    this.slots[seat].connected = false;
    this.sync();
    if (this.phase !== 'waiting') this.schedule(); // se era a vez dele, o bot assume
    const pending = this.allowReconnection(client, this.phase === 'waiting' ? 60 : 45);
    this.pendingReconnect.set(client.sessionId, pending);
    pending.then(() => this.pendingReconnect.delete(client.sessionId), () => this.pendingReconnect.delete(client.sessionId));
  }

  /** Quem voltou por outra conexão: libera a reserva da antiga. */
  private pendingReconnect = new Map<string, { reject: (e?: unknown) => void }>();
  private dropOld(sessionId: string | null) {
    if (!sessionId) return;
    const p = this.pendingReconnect.get(sessionId);
    this.pendingReconnect.delete(sessionId);
    try { p?.reject(new Error('substituido')); } catch { /* */ }
  }

  onReconnect(client: Client) {
    const seat = this.seatOf(client);
    if (seat < 0) return;
    this.slots[seat].connected = true;
    this.sync();
    this.schedule();
  }

  onLeave(client: Client) {
    const seat = this.seatOf(client);
    if (seat < 0) return;
    presence.online = Math.max(0, presence.online - 1);
    if (this.phase === 'waiting') {
      this.slots[seat] = { sessionId: null, name: '', connected: false, isBot: false };
    } else {
      // saiu no meio da partida: um bot assume o lugar
      const prev = this.slots[seat];
      const name = `${prev.name} (bot)`;
      this.slots[seat] = { sessionId: null, name, connected: false, isBot: true, left: { name: prev.name, playerId: prev.playerId, avatar: prev.avatar } };
      if (this.game) { this.game.seats[seat].isBot = true; this.game.seats[seat].botLevel = 'medio'; this.game.seats[seat].name = name; }
    }
    this.updateLock();
    if (seat === this.hostSeat) {
      const next = this.slots.findIndex((s) => s.sessionId);
      if (next >= 0) this.hostSeat = next;
    }
    this.sync();
    this.schedule();
  }

  onDispose() { this.clearTimers(); }

  // ---------------------------------------------------------------

  /**
   * Volta para a partida em andamento: ocupa o lugar que um humano largou (o bot sai).
   * Prioridade para a própria pessoa (mesma conta ou mesmo apelido); na sala privada,
   * quem tem o código também pode assumir um lugar vago de quem saiu.
   */
  private async rejoin(client: Client, who: { id: string; avatar: string } | null, name: string) {
    const same = (n: string, id?: string) => (!!who?.id && id === who.id) || n === name;
    const all = this.slots.map((s, i) => ({ s, i }));
    // qualquer lugar de bot pode ser assumido por uma pessoa (de quem saiu ou bot desde o início)
    const open = all.filter(({ s }) => s.isBot && !s.sessionId);
    // a própria pessoa: lugar que ela largou, ou o dela que ainda está "caído" (fechou a aba e abriu de novo)
    const mine = open.find(({ s }) => s.left && same(s.left.name, s.left.playerId))
      ?? all.find(({ s }) => s.sessionId && !s.connected && !s.isBot && same(s.name, s.playerId));
    const pick = mine ?? open.find(({ s }) => s.left) ?? open[0];
    if (!pick) throw new Error('Partida em andamento, mesa cheia');
    const seat = pick.i;
    const avatar = pick.s.left?.avatar ?? pick.s.avatar;
    if (pick.s.sessionId) { presence.online = Math.max(0, presence.online - 1); this.dropOld(pick.s.sessionId); } // a conexão antiga deixa de contar
    this.slots[seat] = {
      sessionId: client.sessionId, name, connected: true, isBot: false,
      playerId: who?.id, avatar: who?.avatar ?? avatar, bannedUntil: await chatBannedUntil(who?.id),
    };
    if (this.game) {
      const gs = this.game.seats[seat];
      gs.isBot = false; gs.botLevel = undefined; gs.name = name; gs.id = client.sessionId;
    }
    presence.online += 1;
    if (!this.slots.some((s, i) => i !== seat && s.sessionId)) this.hostSeat = seat;
    this.humansAtStart = Math.max(this.humansAtStart, this.slots.filter((s) => !s.isBot).length);
    this.updateLock();
    this.sync();
    this.schedule();
  }

  /** Sala em jogo só aceita entrada se tem lugar de bot para assumir; a privada nunca tranca (entra pelo código). */
  private updateLock() {
    if (this.kind === 'solo' || this.kind === 'private') return;
    const playing = this.phase !== 'waiting';
    const hasBotSeat = this.slots.some((s) => s.isBot && !s.sessionId);
    if (playing && !hasBotSeat) void this.lock(); else if (playing) void this.unlock();
  }

  private seatOf(client: Client) { return this.slots.findIndex((s) => s.sessionId === client.sessionId); }

  private later(ms: number, fn: () => void) { this.timers.push(setTimeout(fn, ms)); }
  private clearTimers() { this.timers.forEach(clearTimeout); this.timers = []; }

  private startMatch() {
    this.clearTimers();
    const names = BOT_NAMES.filter((b) => !this.slots.some((s) => s.name === b)).sort(() => Math.random() - 0.5);
    this.slots.forEach((s) => {
      if (!s.sessionId && !s.isBot) { s.isBot = true; s.name = names.pop() ?? 'Bot'; }
    });
    this.game = createGame(this.config, this.slots.map((s, i) => ({
      id: s.sessionId ?? `bot${i}`, name: s.name, isBot: s.isBot, botLevel: s.isBot ? this.level : undefined,
    })), Math.random, this.game?.series); // revanche mantém o placar geral da mesa
    this.phase = 'playing';
    this.ready.clear();
    this.recorded = false;
    this.humansAtStart = this.slots.filter((s) => !s.isBot).length;
    this.startAt = null;
    this.updateLock();
    this.sync();
    this.schedule();
  }

  private autoRematch() {
    if (this.phase === 'finished' && this.slots.some((s) => s.sessionId)) this.startMatch();
  }

  /** Agenda o próximo passo: jogada de bot, tempo esgotado ou próxima rodada. */
  private schedule() {
    this.clearTimers();
    this.turnEndsAt = null;
    const g = this.game;
    if (g && this.phase === 'finished' && this.nextRoundAt) {
      // alguém entrou/saiu durante a tela de fim: mantém a contagem da próxima partida
      this.later(Math.max(0, this.nextRoundAt - Date.now()), () => this.autoRematch());
      return;
    }
    this.nextRoundAt = null;
    if (!g || this.phase !== 'playing') return;

    if (g.status === 'roundOver') {
      // efeito da batida (~2s) + pausa configurada; com 0, espera todos clicarem em "Próxima"
      if (this.allReady()) { this.advanceRound(); return; }
      const pause = this.config.pauseSeconds;
      if (pause > 0) {
        const ms = 2000 + pause * 1000;
        this.nextRoundAt = Date.now() + ms;
        this.later(ms, () => this.advanceRound());
      }
      return;
    }
    if (g.status === 'matchOver') {
      this.phase = 'finished';
      // nova partida começa sozinha (subplacar zera, placar geral fica); "Revanche" adianta
      const ms = 4000 + Math.max(this.config.pauseSeconds, 6) * 1000;
      this.nextRoundAt = Date.now() + ms;
      this.later(ms, () => this.autoRematch());
      this.sync();
      void this.recordResults();
      return;
    }

    const seat = g.current;
    const slot = this.slots[seat];
    if (slot.isBot || !slot.connected) {
      const level = slot.isBot ? this.level : 'medio';
      this.later(700 + Math.random() * 700, () => this.apply(botMove(g, level)));
    } else if (this.config.turnSeconds) {
      this.turnEndsAt = Date.now() + this.config.turnSeconds * 1000;
      this.later(this.config.turnSeconds * 1000, () => this.apply(botMove(g, 'medio')));
    }
  }

  /** Grava estatísticas, moedas e ranking de cada humano que terminou a partida. */
  private async recordResults() {
    const g = this.game;
    if (!g || this.recorded) return;
    this.recorded = true;
    const results = g.log.flatMap((e) => (e.type === 'roundOver' ? [e.result] : []));
    const max = Math.max(...g.scores);
    const winners = g.scores.map((s, t) => (s === max ? t : -1)).filter((t) => t >= 0);
    for (const [seat, slot] of this.slots.entries()) {
      if (slot.isBot || !slot.playerId) continue;
      const team = g.seats[seat].team;
      const batidas: MatchResult['batidas'] = {};
      for (const r of results) if (r.winnerSeat === seat) batidas[r.kind] = (batidas[r.kind] ?? 0) + 1;
      try {
        const reward = await recordMatch({
          playerId: slot.playerId,
          won: winners.length === 1 && winners[0] === team,
          roundsWon: results.filter((r) => r.winnerTeam === team).length,
          batidas,
          soloVsBots: this.humansAtStart <= 1,
          target: matchTarget(this.config),
          scoring: this.config.scoring,
          mode: this.config.mode,
          kind: this.kind,
        });
        const client = this.clients.find((c) => c.sessionId === slot.sessionId);
        if (reward && client) client.send('rewards', reward);
      } catch (e) { console.error('Falha ao gravar partida', e); }
    }
  }

  /** Todos os humanos conectados clicaram em "Próxima rodada"? */
  private allReady() {
    const humans = this.slots.map((s, i) => (!s.isBot && s.connected ? i : -1)).filter((i) => i >= 0);
    return humans.length > 0 && humans.every((i) => this.ready.has(i));
  }

  private advanceRound() {
    if (!this.game || this.game.status !== 'roundOver') return;
    this.ready.clear();
    nextRound(this.game);
    this.sync();
    this.schedule();
  }

  private apply(move: Move) {
    if (!this.game) return false;
    try { applyMove(this.game, move); } catch { return false; }
    this.sync();
    this.schedule();
    return true;
  }

  private handleMove(client: Client, move: Move) {
    const seat = this.seatOf(client);
    if (!this.game || this.phase !== 'playing' || seat !== this.game.current) return;
    if (!move || !['play', 'pass', 'draw'].includes(move.type)) return;
    this.apply(move);
  }

  private handleChat(client: Client, text: string) {
    const seat = this.seatOf(client);
    const now = Date.now();
    if (seat < 0 || now - (this.lastChat.get(client.sessionId) ?? 0) < 800) return;
    const banned = this.slots[seat].bannedUntil;
    if (banned && banned > now) { client.send('chat-blocked', { until: banned }); return; }
    const raw = clean(text, 80);
    if (!raw) return;
    // anti-spam: a mesma mensagem 3 vezes seguidas é ignorada
    const recent = this.recentMsgs.get(seat) ?? [];
    if (recent.length >= 2 && recent.slice(-2).every((m) => m === raw)) return;
    this.recentMsgs.set(seat, [...recent.slice(-9), raw]);
    this.lastChat.set(client.sessionId, now);
    this.broadcast('chat', { seat, text: censor(raw), at: now });
  }

  /** Denúncia de um jogador da mesa (uma por pessoa denunciada, por sala). */
  private async handleReport(client: Client, data: { seat?: number; reason?: string }) {
    const from = this.seatOf(client);
    const seat = Number(data?.seat);
    const target = this.slots[seat];
    if (from < 0 || !target || seat === from || target.isBot || !target.playerId) return;
    const key = `${client.sessionId}:${target.playerId}`;
    if (this.reported.has(key)) { client.send('report-ok', { seat, again: true }); return; }
    this.reported.add(key);
    try {
      const r = await reportPlayer(this.slots[from].playerId, target.playerId, this.roomId, clean(data?.reason, 60) || 'ofensa', this.recentMsgs.get(seat) ?? []);
      if (r.banned) target.bannedUntil = Date.now() + 24 * 3600_000;
    } catch (e) { console.error('Falha ao registrar denúncia', e); }
    client.send('report-ok', { seat });
  }

  /** Manda para cada jogador só o que ele pode ver. */
  private sync() {
    const now = Date.now();
    for (const client of this.clients) {
      const seat = this.seatOf(client);
      client.send('state', {
        kind: this.kind,
        code: this.roomId,
        phase: this.phase,
        config: this.config,
        level: this.level,
        mySeat: seat,
        hostSeat: this.hostSeat,
        slots: this.slots.map((s) => ({ name: s.name, isBot: s.isBot, connected: s.connected, empty: !s.sessionId && !s.isBot, avatar: s.avatar })),
        game: this.game ? viewFor(this.game, seat) : null,
        turnMs: this.turnEndsAt ? this.turnEndsAt - now : null,
        startInMs: this.startAt ? this.startAt - now : null,
        nextRoundInMs: this.nextRoundAt ? this.nextRoundAt - now : null,
        readySeats: [...this.ready],
      });
    }
  }
}
