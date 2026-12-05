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
