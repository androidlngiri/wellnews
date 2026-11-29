-- WellNews — एप्लिकेसन state र सब्स्क्राइबरहरू (सबै डेटा DB मा)

create table if not exists public.app_state (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  created_at timestamptz not null default now()
);

alter table public.app_state enable row level security;
alter table public.newsletter_subscribers enable row level security;

drop policy if exists "Admin full app_state" on public.app_state;
create policy "Admin full app_state" on public.app_state
  for all to authenticated using (true) with check (true);

drop policy if exists "Public subscribe" on public.newsletter_subscribers;
create policy "Public subscribe" on public.newsletter_subscribers
  for insert to anon, authenticated with check (true);

drop policy if exists "Admin read subscribers" on public.newsletter_subscribers;
create policy "Admin read subscribers" on public.newsletter_subscribers
  for select to authenticated using (true);
