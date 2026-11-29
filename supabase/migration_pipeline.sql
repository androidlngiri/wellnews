-- WellNews: server pipeline run log (GitHub Actions cron → /api/pipeline)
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

-- anon key ले पढ्न सक्छ (dashboard status); लेख्ने काम service_role मात्र
alter table pipeline_runs enable row level security;
drop policy if exists "pipeline runs readable" on pipeline_runs;
create policy "pipeline runs readable" on pipeline_runs for select to anon, authenticated using (true);
