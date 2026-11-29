-- WellNews — Facebook स्वतः प्रकाशन queue
-- `<CRON_SECRET>` लाई VercelProduction CRON_SECRET ले बदल्नुहोस्।

-- १) पोस्ट queue
create table if not exists public.social_posts (
  id text primary key,
  digest_id text not null references public.audio_digests(id) on delete cascade,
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
  on public.social_posts (status, next_attempt_at) where status in ('queued','failed');
create unique index if not exists idx_social_posts_digest_platform
  on public.social_posts (digest_id, platform);
alter table public.social_posts enable row level security;

-- २) MP4 का लागि सार्वजनिक storage bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social', 'social', true, 52428800, array['video/mp4']::text[])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "Public read social video" on storage.objects;
create policy "Public read social video" on storage.objects
  for select to anon, authenticated using (bucket_id = 'social');

-- ३) हर २ मिनेटमा queue प्रक्रिया (Facebook token भएमात्र केही हुँदैन)
select cron.unschedule('wellnews-social') from cron.job where jobname = 'wellnews-social';
select cron.schedule(
  'wellnews-social',
  '*/2 * * * *',
  $$
  select net.http_post(
    url := 'https://wellnews.vercel.app/api/social',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <CRON_SECRET>'
    ),
    body := '{"limit":1}'::jsonb,
    timeout_milliseconds := 150000
  ) as request_id;
  $$
);
select jobid, jobname, schedule, active from cron.job where jobname = 'wellnews-social';
