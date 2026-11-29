-- WellNews — २४/७ स्वायत्त पाइपलाइन शेड्युल (Supabase pg_cron + pg_net)
--
-- एक पटक मात्र चलाउनुहोस्। `<CRON_SECRET>` लाई Vercel Environment Variable
-- `CRON_SECRET` चाहे जस्तो मानले बदल्नुहोस् (दुवै उस्तै हुनुपर्छ)।
-- एक्सटेन्सन pg_cron र pg_net Supabase Dashboard → Database → Extensions बाट सक्रिय गर्नुहोस्।

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'wellnews-pipeline';

select cron.schedule(
  'wellnews-pipeline',
  '*/15 * * * *',
  $$
  select net.http_post(
    url := 'https://wellnews.vercel.app/api/pipeline',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <CRON_SECRET>'
    ),
    body := '{"limit":2}'::jsonb,
    timeout_milliseconds := 150000
  ) as request_id;
  $$
);

select jobid, jobname, schedule, active from cron.job where jobname = 'wellnews-pipeline';
