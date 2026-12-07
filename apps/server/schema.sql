create table if not exists players (
  id uuid primary key default gen_random_uuid(), token_hash text not null unique, nick text not null default 'Jogador', google_sub text unique,
  created_at timestamptz not null default now(), last_seen timestamptz not null default now(), coins int not null default 50, xp int not null default 0,
  games int not null default 0, wins int not null default 0, rounds_won int not null default 0, b_simples int not null default 0, b_carroca int not null default 0,
  b_la_e_lo int not null default 0, b_cruzada int not null default 0, b_cinco int not null default 0, b_trancado int not null default 0,
  streak int not null default 0, best_streak int not null default 0,
  unlocked text[] not null default array['tile:classico','table:verde','avatar:letra'],
  equipped jsonb not null default '{"tile":"classico","table":"verde","avatar":"letra"}', ad_rewards_day date, ad_rewards_count int not null default 0);
create table if not exists weekly_scores (player_id uuid not null references players(id) on delete cascade, week_start date not null,
  points int not null default 0, games int not null default 0, wins int not null default 0, primary key (player_id, week_start));
create index if not exists weekly_scores_rank_idx on weekly_scores (week_start, points desc);
create table if not exists player_tokens (
  token_hash text primary key,
  player_id uuid not null references players(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Desempenho e consultas prontas (rodar depois das tabelas)
create index if not exists weekly_scores_ranking_idx on weekly_scores (week_start, points desc, wins desc, games asc) include (player_id);
create index if not exists player_tokens_player_idx on player_tokens (player_id);
create index if not exists players_last_seen_idx on players (last_seen);

-- Ranking com posição já calculada (empate em pontos = mesma posição)
create or replace view ranking_semanal as
select
  ws.week_start as semana,
  rank() over (partition by ws.week_start order by ws.points desc)::int as posicao,
  ws.player_id, p.nick, p.equipped->>'avatar' as avatar, (p.google_sub is not null) as conta_google,
  ws.points as pontos, ws.wins as vitorias, ws.games as partidas
from weekly_scores ws join players p on p.id = ws.player_id
where ws.points > 0;

-- Painel rápido: select * from estatisticas_gerais;
create or replace view estatisticas_gerais as
select
  count(*)::int as jogadores_total,
  count(*) filter (where last_seen > now() - interval '1 day')::int as ativos_24h,
  count(*) filter (where last_seen > now() - interval '7 days')::int as ativos_7d,
  count(*) filter (where google_sub is not null)::int as com_google,
  coalesce(sum(games), 0)::int as partidas_total,
  coalesce(sum(coins), 0)::int as moedas_em_circulacao,
  (select coalesce(sum(games), 0)::int from weekly_scores
     where week_start = (date_trunc('week', now() at time zone 'America/Sao_Paulo'))::date) as partidas_semana
from players;
alter table players add column if not exists daily_last date;
alter table players add column if not exists daily_streak int not null default 0;
alter table players add column if not exists chat_banned_until timestamptz;
create table if not exists mission_progress (player_id uuid not null references players(id) on delete cascade, day date not null, key text not null, progress int not null default 0, claimed boolean not null default false, primary key (player_id, day, key));
create table if not exists reports (id bigserial primary key, reporter_id uuid references players(id) on delete set null, reported_id uuid not null references players(id) on delete cascade, room text, reason text, messages jsonb, created_at timestamptz not null default now());
create index if not exists reports_reported_idx on reports (reported_id, created_at desc);

-- Ranking do dia (dez/2026). O ranking geral soma o weekly_scores.
create table if not exists daily_scores (player_id uuid not null references players(id) on delete cascade, day date not null,
  points int not null default 0, games int not null default 0, wins int not null default 0, primary key (player_id, day));
create index if not exists daily_scores_ranking_idx on daily_scores (day, points desc, wins desc, games asc) include (player_id);
create index if not exists weekly_scores_player_idx on weekly_scores (player_id);
