-- WellNews — सबै डेटा Supabase बाट चलाउनका लागि स्किमा
-- कुनै पनि एप्लिकेसन स्रोतमा सिड डेटा राखिदैन; यो migration केवल संरचना हो।

-- १) एजेन्ट: एडमिन UI ले चाहिने सबै क्षेत्र
alter table public.agents
  add column if not exists tier integer not null default 2,
  add column if not exists manager_id text,
  add column if not exists status text not null default 'work',
  add column if not exists task text not null default '',
  add column if not exists auto_level integer not null default 2,
  add column if not exists kpi_label text not null default '',
  add column if not exists kpi_value text not null default '';

-- २) राजस्व रङ
alter table public.revenue_sources
  add column if not exists color text not null default '#7d8ea1';

-- ३) स्रोत/श्रेणी/बिट कन्फिग
create table if not exists public.feeds (
  id text primary key,
  name text not null,
  url text not null,
  lang text not null default 'ne',
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.categories (
  id text primary key,
  label text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.source_colors (
  id text primary key,
  color text not null
);
create table if not exists public.beat_rules (
  beat text primary key,
  keywords text[] not null default '{}'
);
create table if not exists public.beat_agents (
  beat text primary key,
  agent_id text not null
);

-- ४) ड्यासबोर्ड डेटा
create table if not exists public.trend_months (
  id text primary key,
  label text not null,
  value integer not null default 0,
  month_date date,
  created_at timestamptz not null default now()
);
create table if not exists public.expenses (
  id text primary key,
  occurred_at timestamptz not null,
  label text not null,
  amount numeric not null default 0,
  by_name text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists public.front_page (
  id text primary key default 'main',
  kicker text not null default '',
  head text not null default '',
  deck text not null default '',
  date_label text not null default '',
  teasers jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

-- ५) साइट कन्फिग (एउटै JSON कुन्जीमा सबै लेबल/सेटिङ)
create table if not exists public.app_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- ६) सार्वजनिक पढाइ (लेखन service-role मात्र)
do $$
declare t text;
begin
  for t in select unnest(array[
    'feeds','categories','source_colors','beat_rules','beat_agents',
    'trend_months','expenses','front_page','app_config'
  ]) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', 'Public read ' || t, t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', 'Public read ' || t, t);
  end loop;
end $$;
