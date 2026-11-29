-- WellNews — अडियो बुलेटिन (फटाफट + बिहान/साँझ सारांश)
-- `<CRON_SECRET>` लाई Vercel को CRON_SECRET ले बदल्नुहोस् (दुवै उस्तै)।
-- pg_cron / pg_net extensions पहिले नै सक्रिय हुनुपर्छ।

-- १) बुलेटिन मेटाडेटा
create table if not exists public.audio_digests (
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
create index if not exists idx_audio_digests_created on public.audio_digests (created_at desc);
create unique index if not exists idx_audio_digests_kind_slot
  on public.audio_digests (kind, slot) where slot is not null;

alter table public.audio_digests enable row level security;
drop policy if exists "Public read audio digests" on public.audio_digests;
create policy "Public read audio digests" on public.audio_digests
  for select to anon, authenticated using (true);

-- २) MP3 फाइलका लागि सार्वजनिक storage bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('digests', 'digests', true, 10485760, array['audio/mpeg']::text[])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public read digest audio" on storage.objects;
create policy "Public read digest audio" on storage.objects
  for select to anon, authenticated using (bucket_id = 'digests');

-- ३) शेड्युल
-- नेपाल समय UTC+५:४५ हो। बिहान ६:३० = ००:४५ UTC, साँझ ६:३० = १२:४५ UTC।
select cron.unschedule(jobname) from cron.job
where jobname in ('wellnews-fatafat-digest','wellnews-morning-digest','wellnews-evening-digest');

select cron.schedule(
  'wellnews-fatafat-digest',
  '2-59/15 * * * *',
  $$
  select net.http_post(
    url := 'https://wellnews.vercel.app/api/digest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <CRON_SECRET>'
    ),
    body := '{"kind":"fatafat"}'::jsonb,
    timeout_milliseconds := 150000
  ) as request_id;
  $$
);

select cron.schedule(
  'wellnews-morning-digest',
  '45 0 * * *',
  $$
  select net.http_post(
    url := 'https://wellnews.vercel.app/api/digest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <CRON_SECRET>'
    ),
    body := '{"kind":"morning"}'::jsonb,
    timeout_milliseconds := 150000
  ) as request_id;
  $$
);

select cron.schedule(
  'wellnews-evening-digest',
  '45 12 * * *',
  $$
  select net.http_post(
    url := 'https://wellnews.vercel.app/api/digest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <CRON_SECRET>'
    ),
    body := '{"kind":"evening"}'::jsonb,
    timeout_milliseconds := 150000
  ) as request_id;
  $$
);

select jobid, jobname, schedule, active from cron.job
where jobname like 'wellnews-%digest' order by jobname;
