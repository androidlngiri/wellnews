-- WellNews — Supabase Schema
-- Run this in Supabase SQL Editor

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Departments
create table if not exists departments (
  id text primary key,
  name text not null,
  color text not null default '#7d8ea1',
  head text,
  mission text,
  created_at timestamptz default now()
);

-- Agents
create table if not exists agents (
  id text primary key,
  name text not null,
  role text not null,
  dept text references departments(id),
  model text,
  salary integer default 0,
  autonomy integer default 1,
  tools text[] default '{}',
  kpi text,
  charter text,
  created_at timestamptz default now()
);

-- Stories
create table if not exists stories (
  id text primary key default ('s' || substr(md5(random()::text), 1, 8)),
  title text not null,
  beat text not null default 'समाज',
  agent_id text references agents(id),
  stage integer not null default 0,
  priority integer default 2,
  words integer default 0,
  minutes integer default 0,
  source text,
  url text,
  description text,
  body text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  published_at timestamptz
);

-- प्रकाशित हुँदा समय स्वतः सेट हुन्छ
create or replace function set_story_published_at()
returns trigger language plpgsql as $$
begin
  if new.stage = 5 and old.stage is distinct from 5 and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists trg_story_published on stories;
create trigger trg_story_published before update on stories
for each row execute function set_story_published_at();

-- Activity Feed
create table if not exists activity_feed (
  id uuid primary key default uuid_generate_v4(),
  agent_id text references agents(id),
  text text not null,
  tag text,
  created_at timestamptz default now()
);

-- Board Meetings
create table if not exists board_meetings (
  id text primary key,
  meeting_date date not null,
  meeting_type text,
  title text not null,
  decisions text[] default '{}',
  created_at timestamptz default now()
);

-- Breaking News
create table if not exists breaking_news (
  id uuid primary key default uuid_generate_v4(),
  text text not null,
  created_at timestamptz default now()
);

-- Desks
create table if not exists desks (
  id text primary key,
  name text not null,
  head text,
  color text,
  done integer default 0,
  target integer default 100,
  top_story text,
  updated_at timestamptz default now()
);

-- Revenue Sources
create table if not exists revenue_sources (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  pct integer default 0,
  created_at timestamptz default now()
);

-- Profiles (for auth)
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text default 'viewer',
  created_at timestamptz default now()
);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, role)
  values (new.id, new.email, 'viewer');
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- RLS Policies
alter table departments enable row level security;
alter table agents enable row level security;
alter table stories enable row level security;
alter table activity_feed enable row level security;
alter table board_meetings enable row level security;
alter table breaking_news enable row level security;
alter table desks enable row level security;
alter table revenue_sources enable row level security;
alter table profiles enable row level security;

-- Public read access for published content
create policy "Public read departments" on departments for select using (true);
create policy "Public read agents" on agents for select using (true);
create policy "Public read published stories" on stories for select using (stage = 5);
create policy "Public read activity_feed" on activity_feed for select using (true);
create policy "Public read board_meetings" on board_meetings for select using (true);
create policy "Public read breaking_news" on breaking_news for select using (true);
create policy "Public read desks" on desks for select using (true);
create policy "Public read revenue_sources" on revenue_sources for select using (true);

-- Admin full access (role = 'admin')
create policy "Admin full stories" on stories for all using (
  exists (select 1 from profiles where id = auth.uid() and role = 'admin')
);
create policy "Admin full activity_feed" on activity_feed for all using (
  exists (select 1 from profiles where id = auth.uid() and role = 'admin')
);
create policy "Admin full board_meetings" on board_meetings for all using (
  exists (select 1 from profiles where id = auth.uid() and role = 'admin')
);
create policy "Admin full breaking_news" on breaking_news for all using (
  exists (select 1 from profiles where id = auth.uid() and role = 'admin')
);
create policy "Admin full desks" on desks for all using (
  exists (select 1 from profiles where id = auth.uid() and role = 'admin')
);
create policy "Admin full revenue_sources" on revenue_sources for all using (
  exists (select 1 from profiles where id = auth.uid() and role = 'admin')
);
create policy "Admin full agents" on agents for all using (
  exists (select 1 from profiles where id = auth.uid() and role = 'admin')
);
create policy "Admin full departments" on departments for all using (
  exists (select 1 from profiles where id = auth.uid() and role = 'admin')
);
create policy "Users read own profile" on profiles for select using (auth.uid() = id);
create policy "Users update own profile" on profiles for update using (auth.uid() = id);

-- Indexes
create index if not exists idx_stories_stage on stories(stage);
create index if not exists idx_stories_beat on stories(beat);
create index if not exists idx_activity_feed_created on activity_feed(created_at desc);
create index if not exists idx_breaking_news_created on breaking_news(created_at desc);

-- Server pipeline run log (GitHub Actions cron → /api/pipeline)
create table if not exists pipeline_runs (
  id bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  fetched integer not null default 0,
  published integer not null default 0,
  errors integer not null default 0,
  status text not null default 'ok',
  detail jsonb
);
create index if not exists idx_pipeline_runs_ran_at on pipeline_runs(ran_at desc);
alter table pipeline_runs enable row level security;
create policy "pipeline runs readable" on pipeline_runs for select to anon, authenticated using (true);

-- अडियो बुलेटिन: फटाफट / बिहान / साँझ
create table if not exists audio_digests (
  id text primary key,
  kind text not null check (kind in ('fatafat','morning','evening')),
  title text not null,
  script text not null,
  audio_url text not null,
  duration_seconds integer not null default 0,
  story_ids text[] not null default '{}',
  headlines text[] not null default '{}',
  headline_count integer not null default 0,
  engine text,
  slot date,
  created_at timestamptz not null default now()
);
create index if not exists idx_audio_digests_created on audio_digests (created_at desc);
create unique index if not exists idx_audio_digests_kind_slot
  on audio_digests (kind, slot) where slot is not null;
alter table audio_digests enable row level security;
create policy "Public read audio digests" on audio_digests for select to anon, authenticated using (true);

-- Facebook स्वतः प्रकाशन queue (service role मात्र लेख्न/पढ्न सक्छ)
create table if not exists social_posts (
  id text primary key,
  digest_id text not null references audio_digests(id) on delete cascade,
  platform text not null check (platform in ('facebook')),
  kind text not null,
  title text not null,
  description text not null default '',
  audio_url text not null,
  video_url text,
  duration_seconds integer not null default 0,
  status text not null default 'queued' check (status in ('queued','posted','failed','blocked')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  provider_post_id text,
  posted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_social_posts_pending
  on social_posts (status, next_attempt_at) where status in ('queued','failed');
create unique index if not exists idx_social_posts_digest_platform
  on social_posts (digest_id, platform);
alter table social_posts enable row level security;