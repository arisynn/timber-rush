-- TIMBER RUSH multiplayer & arcade schema
-- Isolated timber_* tables alongside existing blocade_* tables

create table if not exists public.timber_profiles (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  telegram_id bigint unique,
  display_name text not null default 'Lumberjack' check (char_length(display_name) between 1 and 24),
  username text,
  avatar_url text,
  best_score integer not null default 0 check (best_score >= 0),
  coins integer not null default 0 check (coins >= 0),
  xp integer not null default 0 check (xp >= 0),
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  matches_played integer not null default 0 check (matches_played >= 0),
  unlocked_players jsonb not null default '["classic"]'::jsonb,
  unlocked_trees jsonb not null default '["pine"]'::jsonb,
  equipped_player text not null default 'classic',
  equipped_tree text not null default 'pine',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_timber_profiles_user_id
  on public.timber_profiles (user_id);

create index if not exists idx_timber_profiles_leaderboard
  on public.timber_profiles (best_score desc, xp desc, updated_at asc);

alter table public.timber_profiles enable row level security;

grant select on public.timber_profiles to anon, authenticated;

drop policy if exists "Public can read timber leaderboard profiles" on public.timber_profiles;
create policy "Public can read timber leaderboard profiles"
  on public.timber_profiles
  for select
  to anon, authenticated
  using (true);

create table if not exists public.timber_rooms (
  id bigint generated always as identity primary key,
  code text not null unique,
  is_public boolean not null default true,
  status text not null default 'waiting' check (status in ('waiting', 'countdown', 'playing', 'finished')),
  seed integer not null,
  host_id uuid not null,
  host_name text not null default 'Player 1' check (char_length(host_name) between 1 and 24),
  host_player_skin text not null default 'classic',
  host_tree_skin text not null default 'pine',
  host_score integer not null default 0 check (host_score >= 0),
  host_alive boolean not null default true,
  guest_id uuid,
  guest_name text check (guest_name is null or char_length(guest_name) between 1 and 24),
  guest_player_skin text,
  guest_tree_skin text,
  guest_score integer not null default 0 check (guest_score >= 0),
  guest_alive boolean not null default true,
  winner_role text check (winner_role is null or winner_role in ('host', 'guest', 'draw')),
  started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_timber_rooms_waiting_public
  on public.timber_rooms (status, is_public, created_at desc);

create index if not exists idx_timber_rooms_host_id
  on public.timber_rooms (host_id);

create index if not exists idx_timber_rooms_guest_id
  on public.timber_rooms (guest_id);

create or replace function public.set_timber_rooms_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_timber_rooms_updated_at on public.timber_rooms;
create trigger trg_timber_rooms_updated_at
  before update on public.timber_rooms
  for each row
  execute function public.set_timber_rooms_updated_at();

create or replace function public.guard_timber_room_players()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.host_id is distinct from old.host_id then
    raise exception 'host_id cannot be changed';
  end if;
  if old.guest_id is not null and new.guest_id is distinct from old.guest_id then
    raise exception 'guest_id cannot be changed once joined';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_timber_room_players on public.timber_rooms;
create trigger trg_guard_timber_room_players
  before update on public.timber_rooms
  for each row
  execute function public.guard_timber_room_players();

alter table public.timber_rooms enable row level security;

grant select, insert, update on public.timber_rooms to authenticated;
grant select on public.timber_rooms to anon;

drop policy if exists "Authenticated users can view timber rooms" on public.timber_rooms;
create policy "Authenticated users can view timber rooms"
  on public.timber_rooms
  for select
  to authenticated
  using (status in ('waiting', 'countdown', 'playing', 'finished'));

drop policy if exists "Anon can view public timber rooms" on public.timber_rooms;
create policy "Anon can view public timber rooms"
  on public.timber_rooms
  for select
  to anon
  using (status in ('waiting', 'finished') and is_public = true);

drop policy if exists "Authenticated users can create a timber room" on public.timber_rooms;
create policy "Authenticated users can create a timber room"
  on public.timber_rooms
  for insert
  to authenticated
  with check (
    host_id = (select auth.uid())
    and status = 'waiting'
    and guest_id is null
  );

drop policy if exists "Players can join waiting timber room or update own match" on public.timber_rooms;
create policy "Players can join waiting timber room or update own match"
  on public.timber_rooms
  for update
  to authenticated
  using (
    (status = 'waiting' and guest_id is null)
    or (select auth.uid()) in (host_id, guest_id)
  )
  with check (
    (select auth.uid()) in (host_id, guest_id)
  );

create table if not exists public.timber_runs (
  id bigint generated always as identity primary key,
  profile_id bigint not null references public.timber_profiles(id) on delete cascade,
  user_id uuid not null,
  mode text not null check (mode in ('solo', 'online')),
  score integer not null default 0 check (score >= 0),
  level_reached integer not null default 1 check (level_reached >= 1),
  coins_earned integer not null default 0 check (coins_earned >= 0),
  player_skin text not null default 'classic',
  tree_skin text not null default 'pine',
  created_at timestamptz not null default now()
);

create index if not exists idx_timber_runs_profile_created
  on public.timber_runs (profile_id, created_at desc);

create index if not exists idx_timber_runs_user_id
  on public.timber_runs (user_id);

alter table public.timber_runs enable row level security;

grant select on public.timber_runs to anon, authenticated;

drop policy if exists "Public can read timber runs" on public.timber_runs;
create policy "Public can read timber runs"
  on public.timber_runs
  for select
  to anon, authenticated
  using (true);

create or replace function public.upsert_timber_profile(
  p_display_name text,
  p_telegram_id bigint default null,
  p_username text default null,
  p_avatar_url text default null
)
returns public.timber_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := left(coalesce(nullif(btrim(p_display_name), ''), 'Lumberjack'), 24);
  v_user text := left(nullif(btrim(p_username), ''), 32);
  v_avatar text := left(nullif(btrim(p_avatar_url), ''), 512);
  v_row public.timber_profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_telegram_id is not null then
    select * into v_row
    from public.timber_profiles
    where telegram_id = p_telegram_id
    limit 1;

    if found then
      update public.timber_profiles
      set user_id = v_uid,
          display_name = v_name,
          username = coalesce(v_user, username),
          avatar_url = coalesce(v_avatar, avatar_url),
          updated_at = now()
      where id = v_row.id
      returning * into v_row;

      return v_row;
    end if;
  end if;

  select * into v_row
  from public.timber_profiles
  where user_id = v_uid
  order by telegram_id is not null desc, xp desc, id asc
  limit 1;

  if found then
    update public.timber_profiles
    set telegram_id = coalesce(p_telegram_id, telegram_id),
        display_name = v_name,
        username = coalesce(v_user, username),
        avatar_url = coalesce(v_avatar, avatar_url),
        updated_at = now()
    where id = v_row.id
    returning * into v_row;

    return v_row;
  end if;

  insert into public.timber_profiles (user_id, telegram_id, display_name, username, avatar_url)
  values (v_uid, p_telegram_id, v_name, v_user, v_avatar)
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.record_timber_run(
  p_mode text,
  p_score integer,
  p_level integer,
  p_coins integer,
  p_player_skin text,
  p_tree_skin text,
  p_won boolean default null,
  p_display_name text default 'Lumberjack',
  p_telegram_id bigint default null,
  p_username text default null,
  p_avatar_url text default null
)
returns table (
  xp_delta integer,
  coins_added integer,
  profile jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.timber_profiles;
  v_safe_score integer := greatest(0, least(coalesce(p_score, 0), 50000));
  v_safe_level integer := greatest(1, least(coalesce(p_level, 1), 500));
  v_safe_coins integer := greatest(0, least(coalesce(p_coins, 0), v_safe_score + 120));
  v_xp integer := 0;
  v_won_inc integer := 0;
  v_loss_inc integer := 0;
  v_match_inc integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_profile := public.upsert_timber_profile(p_display_name, p_telegram_id, p_username, p_avatar_url);

  if p_mode = 'online' then
    v_xp := v_safe_score + (v_safe_level * 5) + (case when coalesce(p_won, false) then 60 else 15 end);
    v_safe_coins := v_safe_coins + (case when coalesce(p_won, false) then 35 else 10 end);
    v_match_inc := 1;
    if p_won is true then
      v_won_inc := 1;
    elsif p_won is false then
      v_loss_inc := 1;
    end if;
  else
    v_xp := v_safe_score + (v_safe_level * 4);
  end if;

  insert into public.timber_runs (
    profile_id, user_id, mode, score, level_reached, coins_earned, player_skin, tree_skin
  ) values (
    v_profile.id, v_uid, case when p_mode = 'online' then 'online' else 'solo' end,
    v_safe_score, v_safe_level, v_safe_coins,
    coalesce(nullif(p_player_skin, ''), 'classic'),
    coalesce(nullif(p_tree_skin, ''), 'pine')
  );

  update public.timber_profiles
  set best_score = greatest(best_score, v_safe_score),
      coins = coins + v_safe_coins,
      xp = xp + v_xp,
      wins = wins + v_won_inc,
      losses = losses + v_loss_inc,
      matches_played = matches_played + v_match_inc,
      updated_at = now()
  where id = v_profile.id
  returning * into v_profile;

  return query select v_xp, v_safe_coins, to_jsonb(v_profile);
end;
$$;

create or replace function public.unlock_timber_cosmetic(
  p_kind text,
  p_skin_id text
)
returns public.timber_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.timber_profiles;
  v_cost integer := -1;
  v_list jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_kind = 'player' then
    v_cost := case p_skin_id
      when 'classic' then 0
      when 'abe' then 50
      when 'ronin' then 120
      when 'cyber' then 200
      when 'viking' then 300
      when 'king' then 500
      else -1
    end;
  elsif p_kind = 'tree' then
    v_cost := case p_skin_id
      when 'pine' then 0
      when 'sakura' then 80
      when 'palm' then 140
      when 'bamboo' then 200
      when 'birch' then 260
      when 'redwood' then 380
      else -1
    end;
  end if;

  if v_cost < 0 then
    raise exception 'Unknown cosmetic item';
  end if;

  select * into v_profile
  from public.timber_profiles
  where user_id = v_uid
  order by telegram_id is not null desc, xp desc, id asc
  limit 1;

  if not found then
    v_profile := public.upsert_timber_profile('Lumberjack', null, null, null);
  end if;

  v_list := case when p_kind = 'player' then v_profile.unlocked_players else v_profile.unlocked_trees end;

  if v_list ? p_skin_id then
    -- Already unlocked: just equip it
    if p_kind = 'player' then
      update public.timber_profiles set equipped_player = p_skin_id, updated_at = now() where id = v_profile.id returning * into v_profile;
    else
      update public.timber_profiles set equipped_tree = p_skin_id, updated_at = now() where id = v_profile.id returning * into v_profile;
    end if;
    return v_profile;
  end if;

  if v_profile.coins < v_cost then
    raise exception 'Not enough Timber Coins';
  end if;

  if p_kind = 'player' then
    update public.timber_profiles
    set coins = coins - v_cost,
        unlocked_players = unlocked_players || jsonb_build_array(p_skin_id),
        equipped_player = p_skin_id,
        updated_at = now()
    where id = v_profile.id
    returning * into v_profile;
  else
    update public.timber_profiles
    set coins = coins - v_cost,
        unlocked_trees = unlocked_trees || jsonb_build_array(p_skin_id),
        equipped_tree = p_skin_id,
        updated_at = now()
    where id = v_profile.id
    returning * into v_profile;
  end if;

  return v_profile;
end;
$$;

create or replace function public.equip_timber_cosmetic(
  p_kind text,
  p_skin_id text
)
returns public.timber_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.timber_profiles;
  v_list jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_profile
  from public.timber_profiles
  where user_id = v_uid
  order by telegram_id is not null desc, xp desc, id asc
  limit 1;

  if not found then
    raise exception 'Profile not found';
  end if;

  v_list := case when p_kind = 'player' then v_profile.unlocked_players else v_profile.unlocked_trees end;
  if not (v_list ? p_skin_id) then
    raise exception 'Cosmetic not unlocked';
  end if;

  if p_kind = 'player' then
    update public.timber_profiles set equipped_player = p_skin_id, updated_at = now() where id = v_profile.id returning * into v_profile;
  elsif p_kind = 'tree' then
    update public.timber_profiles set equipped_tree = p_skin_id, updated_at = now() where id = v_profile.id returning * into v_profile;
  else
    raise exception 'Invalid cosmetic kind';
  end if;

  return v_profile;
end;
$$;

create or replace function public.request_timber_rematch(
  p_room_id bigint,
  p_new_seed integer
)
returns public.timber_rooms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.timber_rooms;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  update public.timber_rooms
  set seed = abs(p_new_seed),
      status = case when guest_id is not null then 'countdown' else 'waiting' end,
      host_score = 0,
      host_alive = true,
      guest_score = 0,
      guest_alive = true,
      winner_role = null,
      started_at = case when guest_id is not null then now() else null end,
      updated_at = now()
  where id = p_room_id
    and v_uid in (host_id, guest_id)
  returning * into v_room;

  if not found then
    raise exception 'Room not found or unauthorized';
  end if;

  return v_room;
end;
$$;

grant execute on function public.upsert_timber_profile(text, bigint, text, text) to authenticated;
grant execute on function public.record_timber_run(text, integer, integer, integer, text, text, boolean, text, bigint, text, text) to authenticated;
grant execute on function public.unlock_timber_cosmetic(text, text) to authenticated;
grant execute on function public.equip_timber_cosmetic(text, text) to authenticated;
grant execute on function public.request_timber_rematch(bigint, integer) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'timber_rooms'
  ) then
    alter publication supabase_realtime add table public.timber_rooms;
  end if;
end $$;
