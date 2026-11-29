-- पुरानो FB_PAGE_ACCESS_TOKEN expire भएका कारण असफल भएका Gemini-only पोस्टहरू नयाँ टोकनले फेरि प्रयास गर्न।
-- कहिल्यै पोस्ट नभएको (posted_at / provider_post_id खाली) मात्र रिसेट गर्छौँ।

update public.social_posts
set status = 'queued',
    attempts = 0,
    next_attempt_at = now(),
    last_error = null
where status = 'failed'
  and posted_at is null
  and provider_post_id is null;

select id, digest_id, status, attempts from public.social_posts where status = 'queued' order by created_at asc;
