import { createHash } from 'node:crypto';
import postgres from 'postgres';
import { OAuth2Client } from 'google-auth-library';
import {
  catalogItem, levelFromXp, rankingPoints, matchCoins, REWARDS, DAILY_REWARDS, missionsForDay, MISSIONS,
  type ItemSlot, type MatchFacts,
} from '@domino/engine';
import { censor, cleanNickname } from './moderation';

/**
 * Jogadores, estatísticas, loja e ranking semanal (Postgres no Neon).
 * Sem DATABASE_URL o jogo continua funcionando, só não guarda progresso.
 */
const url = process.env.DATABASE_URL;
export const sql = url ? postgres(url, { max: 5, idle_timeout: 20, connect_timeout: 15, ssl: url.includes('localhost') ? false : 'require' }) : null;
export const dbEnabled = !!sql;

/** O navegador guarda um token secreto aleatório; no banco fica só o hash dele. */
const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
const validToken = (t: unknown): t is string => typeof t === 'string' && t.length >= 20 && t.length <= 100;
const cleanNick = (n: unknown) => { const v = String(n ?? '').replace(/[<>]/g, '').trim().slice(0, 16); return v ? cleanNickname(v) : ''; };

/** Data de hoje no horário de Brasília (AAAA-MM-DD): vira o dia do bônus e das missões. */
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const yesterday = () => new Date(Date.now() - 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

// semana começa na segunda-feira, horário de Brasília
const WEEK = sql ? sql`(date_trunc('week', now() at time zone 'America/Sao_Paulo'))::date` : null;

export interface Profile {
  id: string;
  nick: string;
  coins: number;
  xp: number;
  level: number;
  games: number;
  wins: number;
  roundsWon: number;
  batidas: { simples: number; carroca: number; laELo: number; cruzada: number; cinco: number; trancado: number };
  streak: number;
  bestStreak: number;
  unlocked: string[];
  equipped: { tile: string; table: string; avatar: string };
  adRewardsLeft: number;
  week: { points: number; games: number; wins: number; position: number | null };
  /** conta ligada ao Google */
  google: boolean;
  daily: { available: boolean; streak: number; nextDay: number; rewards: number[] };
  missions: { key: string; title: string; goal: number; progress: number; reward: number; claimed: boolean }[];
  chatBannedUntil: string | null;
}

type Row = Record<string, any>;

async function toProfile(r: Row): Promise<Profile> {
  // pontos da semana + posição (a posição vem pronta da view ranking_semanal)
  const [w] = await sql!`
    select ws.points, ws.games, ws.wins, rs.posicao as position
    from weekly_scores ws
    left join ranking_semanal rs on rs.player_id = ws.player_id and rs.semana = ws.week_start
    where ws.player_id = ${r.id} and ws.week_start = ${WEEK!}`;
  const today = new Date().toISOString().slice(0, 10);
  const adsToday = r.ad_rewards_day && new Date(r.ad_rewards_day).toISOString().slice(0, 10) === today ? r.ad_rewards_count : 0;
  return {
    id: r.id,
    nick: r.nick,
    coins: r.coins,
    xp: r.xp,
    level: levelFromXp(r.xp),
    games: r.games,
    wins: r.wins,
    roundsWon: r.rounds_won,
    batidas: { simples: r.b_simples, carroca: r.b_carroca, laELo: r.b_la_e_lo, cruzada: r.b_cruzada, cinco: r.b_cinco, trancado: r.b_trancado },
    streak: r.streak,
    bestStreak: r.best_streak,
    unlocked: r.unlocked,
    equipped: r.equipped,
    adRewardsLeft: Math.max(0, REWARDS.adPerDay - adsToday),
    week: w ? { points: w.points, games: w.games, wins: w.wins, position: w.points > 0 ? w.position : null } : { points: 0, games: 0, wins: 0, position: null },
    google: !!r.google_sub,
    daily: dailyInfo(r),
    missions: await missionsOf(r.id),
    chatBannedUntil: r.chat_banned_until && new Date(r.chat_banned_until) > new Date() ? new Date(r.chat_banned_until).toISOString() : null,
  };
}

/**
 * Acha o jogador do aparelho. Um aparelho pode estar ligado a outra conta (login com Google
 * em mais de um aparelho) pela tabela player_tokens; senão vale a conta automática dele.
 */
async function byToken(token: string) {
  const h = hashToken(token);
  const [linked] = await sql!`select p.* from player_tokens t join players p on p.id = t.player_id where t.token_hash = ${h}`;
  if (linked) return linked as Row;
  const [r] = await sql!`select * from players where token_hash = ${h}`;
  return r as Row | undefined;
}

async function idOf(token: unknown) {
  if (!sql || !validToken(token)) throw new Error('token');
  // primeira ação de quem ainda é visitante (bônus, loja…) cria a conta
  const r = (await byToken(token)) ?? (await login(token, '', true), await byToken(token));
  if (!r) throw new Error('token');
  return r.id as string;
}

/** Entra (ou cria a conta automática) e atualiza o apelido. */
export async function login(token: unknown, nick: unknown, create = false): Promise<Profile> {
  if (!sql) throw new Error('db-off');
  if (!validToken(token)) throw new Error('token');
  // apelido vazio (aparelho novo, outra aba) nunca apaga o apelido que a conta já tem
  const n = cleanNick(nick);
  const existing = await byToken(token);
  if (existing) {
    const [r] = await sql`update players set nick = ${n || existing.nick}, last_seen = now() where id = ${existing.id} returning *`;
    return toProfile(r);
  }
  // Visitante sem apelido (e robôs do Google/AdSense, que abrem o site com navegador zerado):
  // não grava nada. A conta só nasce quando a pessoa digita um apelido ou faz alguma ação.
  if (!n && !create) return toProfile(await guestRow());
  const [r] = await sql`insert into players (token_hash, nick) values (${hashToken(token)}, ${n || 'Jogador'}) returning *`;
  return toProfile(r);
}

/** Perfil "de visitante": os valores padrão de um jogador novo, sem gravar no banco. */
const ROLLBACK = Symbol('rollback');
let guestCache: Row | null = null;
async function guestRow(): Promise<Row> {
  if (guestCache) return { ...guestCache };
  try {
    await sql!.begin(async (tx) => {
      const [r] = await tx`insert into players (token_hash, nick) values (${'guest:' + Date.now()}, 'Jogador') returning *`;
      guestCache = { ...r, id: '00000000-0000-0000-0000-000000000000' };
      throw ROLLBACK;
    });
  } catch (e) { if (e !== ROLLBACK) throw e; }
  return { ...guestCache! };
}

export async function profileOf(token: unknown) {
  if (!sql || !validToken(token)) return null;
  const r = await byToken(token);
  return r ? toProfile(r) : null;
}

/** Só o id e o avatar, usados pela sala ao entrar. */
export async function identify(token: unknown): Promise<{ id: string; avatar: string } | null> {
  if (!sql || !validToken(token)) return null;
  try {
    const r = await byToken(token);
    return r ? { id: r.id, avatar: r.equipped?.avatar ?? 'letra' } : null;
  } catch { return null; }
}

export async function buy(token: unknown, itemId: unknown): Promise<Profile> {
  const id = await idOf(token);
  const it = catalogItem(String(itemId));
  if (!it) throw new Error('item');
  const [r] = await sql!`
    update players set coins = coins - ${it.price}, unlocked = array_append(unlocked, ${it.id})
    where id = ${id} and coins >= ${it.price} and not (${it.id} = any(unlocked))
    returning *`;
  if (!r) throw new Error('saldo');
  return toProfile(r);
}

export async function equip(token: unknown, itemId: unknown): Promise<Profile> {
  const id = await idOf(token);
  const it = catalogItem(String(itemId));
  if (!it) throw new Error('item');
  const slot: ItemSlot = it.slot;
  const [r] = await sql!`
    update players set equipped = jsonb_set(equipped, ${[slot]}, to_jsonb(${it.key}::text))
    where id = ${id} and ${it.id} = any(unlocked)
    returning *`;
  if (!r) throw new Error('bloqueado');
  return toProfile(r);
}

/** Moedas por anúncio recompensado, com limite diário. */
export async function adReward(token: unknown): Promise<Profile> {
  const id = await idOf(token);
  const [r] = await sql!`
    update players set
      coins = coins + ${REWARDS.adCoins},
      ad_rewards_count = case when ad_rewards_day = current_date then ad_rewards_count + 1 else 1 end,
      ad_rewards_day = current_date
    where id = ${id}
      and (ad_rewards_day is distinct from current_date or ad_rewards_count < ${REWARDS.adPerDay})
    returning *`;
  if (!r) throw new Error('limite');
  return toProfile(r);
}

export interface MatchResult {
  playerId: string;
  mode: MatchFacts['mode'];
  kind: MatchFacts['kind'];
  won: boolean;
  roundsWon: number; // rodadas ganhas pelo time
  batidas: Partial<Record<'simples' | 'carroca' | 'la-e-lo' | 'cruzada' | 'cinco-carrocas' | 'trancado', number>>;
  soloVsBots: boolean;
  target: number;
  scoring: 'batidas' | 'pontos';
}

/** Grava o fim de uma partida e devolve as moedas/pontos ganhos. */
export async function recordMatch(m: MatchResult) {
  if (!sql) return null;
  const coins = matchCoins(m);
  const points = rankingPoints(m.roundsWon, m.won, m.soloVsBots);
  const b = m.batidas;
  await sql.begin(async (tx) => {
    await tx`
      update players set
        games = games + 1,
        wins = wins + ${m.won ? 1 : 0},
        rounds_won = rounds_won + ${m.roundsWon},
        coins = coins + ${coins},
        xp = xp + ${points},
        b_simples = b_simples + ${b.simples ?? 0},
        b_carroca = b_carroca + ${b.carroca ?? 0},
        b_la_e_lo = b_la_e_lo + ${b['la-e-lo'] ?? 0},
        b_cruzada = b_cruzada + ${b.cruzada ?? 0},
        b_cinco = b_cinco + ${b['cinco-carrocas'] ?? 0},
        b_trancado = b_trancado + ${b.trancado ?? 0},
        streak = ${m.won ? sql`streak + 1` : 0},
        best_streak = greatest(best_streak, ${m.won ? sql`streak + 1` : 0}),
        last_seen = now()
      where id = ${m.playerId}`;
    // ranking (dia/semana/geral) só conta partida com pelo menos 2 pessoas; contra só bots fica fora
    if (!m.soloVsBots) await tx`
      insert into weekly_scores (player_id, week_start, points, games, wins)
      values (${m.playerId}, ${WEEK!}, ${points}, 1, ${m.won ? 1 : 0})
      on conflict (player_id, week_start) do update set
        points = weekly_scores.points + excluded.points,
        games = weekly_scores.games + 1,
        wins = weekly_scores.wins + excluded.wins`;
    if (!m.soloVsBots) await tx`
      insert into daily_scores (player_id, day, points, games, wins)
      values (${m.playerId}, (now() at time zone 'America/Sao_Paulo')::date, ${points}, 1, ${m.won ? 1 : 0})
      on conflict (player_id, day) do update set
        points = daily_scores.points + excluded.points,
        games = daily_scores.games + 1,
        wins = daily_scores.wins + excluded.wins`;
  });
  await advanceMissions(m.playerId, { won: m.won, roundsWon: m.roundsWon, batidas: m.batidas, mode: m.mode, kind: m.kind });
  invalidateRanking();
  return { coins, points };
}

export type RankPeriod = 'dia' | 'semana' | 'geral';

/** Início e fim do período no horário de Brasília (UTC-3, sem horário de verão), sem ir ao banco. */
function periodBounds(period: RankPeriod) {
  const now = new Date(Date.now() - 3 * 3600_000);
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  if (period === 'dia') return { start: iso(d), endsAt: iso(new Date(d.getTime() + 86_400_000)) };
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  if (period === 'semana') return { start: iso(d), endsAt: iso(new Date(d.getTime() + 7 * 86_400_000)) };
  return { start: '', endsAt: '' };
}

type TopRow = { id: string; position: number; nick: string; avatar: string; points: number; games: number; wins: number };
/** O top 20 é igual para todo mundo: fica na memória por 30 s (ou até terminar uma partida). */
const topCache = new Map<string, { at: number; rows: TopRow[] }>();
const TOP_TTL = 30_000;
export function invalidateRanking() { topCache.clear(); }

/** Pontos por jogador no período (subconsulta reaproveitada pelo top e pela posição). */
function scoresOf(period: RankPeriod, start: string) {
  if (period === 'dia') return sql!`select player_id, points, games, wins from daily_scores where day = ${start}`;
  if (period === 'semana') return sql!`select player_id, points, games, wins from weekly_scores where week_start = ${start}`;
  return sql!`select player_id, sum(points)::int as points, sum(games)::int as games, sum(wins)::int as wins from weekly_scores group by player_id`;
}

async function topOf(period: RankPeriod, start: string): Promise<TopRow[]> {
  const key = period + start;
  const hit = topCache.get(key);
  if (hit && Date.now() - hit.at < TOP_TTL) return hit.rows;
  const rows = await sql!`
    select s.player_id as id, rank() over (order by s.points desc)::int as position,
           p.nick, p.equipped->>'avatar' as avatar, s.points, s.games, s.wins
    from (${scoresOf(period, start)}) s join players p on p.id = s.player_id
    where s.points > 0
    order by s.points desc, s.wins desc, s.games asc
    limit 20`;
  topCache.set(key, { at: Date.now(), rows: rows as unknown as TopRow[] });
  return rows as unknown as TopRow[];
}

/** Só os pontos e a posição de quem pediu, numa consulta só. */
async function myRank(token: string, period: RankPeriod, start: string) {
  const h = hashToken(token);
  const [r] = await sql!`
    with me as (
      select coalesce((select player_id from player_tokens where token_hash = ${h}),
                      (select id from players where token_hash = ${h})) as id
    ), s as (${scoresOf(period, start)})
    select me.id, coalesce(mine.points, 0)::int as points,
           case when coalesce(mine.points, 0) > 0 then (select count(*)::int + 1 from s where s.points > mine.points) end as position
    from me left join s mine on mine.player_id = me.id
    where me.id is not null`;
  return r ? { id: r.id as string, points: r.points as number, position: r.position as number | null } : null;
}

/** Top do período (dia, semana ou geral) + a posição de quem pediu. */
export async function ranking(token: unknown, period: unknown = 'semana') {
  if (!sql) throw new Error('db-off');
  const p: RankPeriod = period === 'dia' || period === 'geral' ? period : 'semana';
  const { start, endsAt } = periodBounds(p);
  const [top, me] = await Promise.all([topOf(p, start), validToken(token) ? myRank(token, p, start) : null]);
  return {
    period: p,
    weekStart: start,
    endsAt,
    top: top.map((r) => ({ position: r.position, nick: r.nick, avatar: r.avatar, points: r.points, games: r.games, wins: r.wins, isMe: me?.id === r.id })),
    me: me ? { position: me.position, points: me.points } : null,
  };
}

// ------------------------------------------------------------------ login com Google (opcional)

export const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const oauth = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

/**
 * Liga o aparelho a uma conta Google.
 * - Se o Google ainda não tem conta no jogo: a conta atual (com todo o progresso) passa a ser dele.
 * - Se já tem (entrou em outro aparelho antes): este aparelho passa a usar aquela conta.
 * Guardamos só o identificador do Google (sub), nunca e-mail ou nome.
 */
export async function googleLogin(token: unknown, credential: unknown, nick: unknown): Promise<Profile> {
  if (!sql) throw new Error('db-off');
  if (!oauth) throw new Error('google-off');
  if (!validToken(token) || typeof credential !== 'string') throw new Error('token');
  let sub: string | undefined;
  try {
    const ticket = await oauth.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
    sub = ticket.getPayload()?.sub;
  } catch { throw new Error('google-invalido'); }
  if (!sub) throw new Error('google-invalido');
  return linkGoogle(token, sub, nick);
}

/** Liga o aparelho ao Google já verificado (separado para poder testar sem o Google). */
export async function linkGoogle(token: string, sub: string, nick: unknown): Promise<Profile> {
  if (!sql) throw new Error('db-off');
  const current = await byToken(token) ?? (await login(token, nick, true), await byToken(token))!;
  const [owner] = await sql`select * from players where google_sub = ${sub}`;
  if (!owner) {
    if (current.google_sub && current.google_sub !== sub) {
      // este aparelho estava numa conta de outro Google: começa uma conta nova ligada a este Google
      const [fresh] = await sql`insert into players (token_hash, nick, google_sub) values (${'g:' + sub}, ${cleanNick(nick) || current.nick}, ${sub}) returning *`;
      await linkDevice(token, fresh.id);
      return toProfile(fresh);
    }
    const local = cleanNick(nick);
    const [r] = await sql`update players set google_sub = ${sub}, nick = ${local || current.nick}, last_seen = now() where id = ${current.id} returning *`;
    return toProfile(r);
  }
  if (owner.id !== current.id) await linkDevice(token, owner.id);
  // a conta Google mantém o apelido dela; só assume o deste aparelho se ainda estiver como "Jogador"
  const local = cleanNick(nick);
  const nickFinal = owner.nick === 'Jogador' && local ? local : owner.nick;
  const [r] = await sql`update players set nick = ${nickFinal}, last_seen = now() where id = ${owner.id} returning *`;
  return toProfile(r);
}

async function linkDevice(token: string, playerId: string) {
  await sql!`insert into player_tokens (token_hash, player_id) values (${hashToken(token)}, ${playerId})
    on conflict (token_hash) do update set player_id = excluded.player_id`;
}

// ------------------------------------------------------------------ bônus diário

const dayStr = (d: unknown) => (d ? new Date(d as string).toISOString().slice(0, 10) : null);

function dailyInfo(r: Row) {
  const last = dayStr(r.daily_last);
  const available = last !== today();
  // sequência continua se pegou ontem; senão recomeça
  const nextStreak = last === yesterday() ? r.daily_streak + 1 : last === today() ? r.daily_streak : 1;
  return { available, streak: r.daily_streak, nextDay: ((nextStreak - 1) % DAILY_REWARDS.length) + 1, rewards: DAILY_REWARDS };
}

export async function claimDaily(token: unknown) {
  const id = await idOf(token);
  const [r] = await sql!`select * from players where id = ${id}`;
  const info = dailyInfo(r);
  if (!info.available) throw new Error('ja-pegou');
  const streak = dayStr(r.daily_last) === yesterday() ? r.daily_streak + 1 : 1;
  const reward = DAILY_REWARDS[(streak - 1) % DAILY_REWARDS.length];
  const [u] = await sql!`
    update players set coins = coins + ${reward}, daily_streak = ${streak}, daily_last = ${today()}
    where id = ${id} and (daily_last is distinct from ${today()}::date)
    returning *`;
  if (!u) throw new Error('ja-pegou');
  return { reward, streak, profile: await toProfile(u) };
}

// ------------------------------------------------------------------ missões do dia

async function missionsOf(playerId: string) {
  const day = today();
  const defs = missionsForDay(day);
  const rows = await sql!`select key, progress, claimed from mission_progress where player_id = ${playerId} and day = ${day}`;
  return defs.map((d) => {
    const r = rows.find((x) => x.key === d.key);
    return { key: d.key, title: d.title, goal: d.goal, reward: d.reward, progress: Math.min(d.goal, r?.progress ?? 0), claimed: !!r?.claimed };
  });
}

/** Soma o que a partida conta em cada missão do dia. */
async function advanceMissions(playerId: string, facts: MatchFacts) {
  const day = today();
  for (const d of missionsForDay(day)) {
    const n = d.count(facts);
    if (n <= 0) continue;
    await sql!`
      insert into mission_progress (player_id, day, key, progress) values (${playerId}, ${day}, ${d.key}, ${Math.min(n, d.goal)})
      on conflict (player_id, day, key) do update set progress = least(${d.goal}, mission_progress.progress + ${n})`;
  }
}

export async function claimMission(token: unknown, key: unknown) {
  const id = await idOf(token);
  const def = missionsForDay(today()).find((m) => m.key === key) ?? null;
  if (!def) throw new Error('missao');
  const [m] = await sql!`
    update mission_progress set claimed = true
    where player_id = ${id} and day = ${today()} and key = ${def.key} and progress >= ${def.goal} and not claimed
    returning key`;
  if (!m) throw new Error('incompleta');
  const [u] = await sql!`update players set coins = coins + ${def.reward} where id = ${id} returning *`;
  return { reward: def.reward, profile: await toProfile(u) };
}
void MISSIONS;

// ------------------------------------------------------------------ moderação

/** Denúncia de jogador. Com 3 denúncias de pessoas diferentes em 24h, o chat fica bloqueado por 24h. */
export async function reportPlayer(reporterId: string | undefined, reportedId: string, room: string, reason: string, messages: string[]) {
  if (!sql || reporterId === reportedId) return { banned: false };
  await sql`insert into reports (reporter_id, reported_id, room, reason, messages)
    values (${reporterId ?? null}, ${reportedId}, ${room}, ${reason.slice(0, 60)}, ${sql.json(messages.slice(-10))})`;
  const [{ n }] = await sql`select count(distinct coalesce(reporter_id::text, id::text))::int as n from reports
    where reported_id = ${reportedId} and created_at > now() - interval '24 hours'`;
  if (n >= 3) {
    await sql`update players set chat_banned_until = now() + interval '24 hours' where id = ${reportedId}`;
    return { banned: true };
  }
  return { banned: false };
}

export async function chatBannedUntil(playerId: string | undefined) {
  if (!sql || !playerId) return null;
  const [r] = await sql`select chat_banned_until from players where id = ${playerId} and chat_banned_until > now()`;
  return r ? new Date(r.chat_banned_until).getTime() : null;
}

export { censor };
