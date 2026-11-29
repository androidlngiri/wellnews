-- Facebook मा Reels होइन, followers को News Feed मा देखिने सामान्य video post पठाउन
-- Resumable Upload API को लागि Meta app ID app_config बाट पढिन्छ।
-- स्रोत कोडमा app ID / डोमेन / क्याप्शन राखिँदैन।

update public.app_config
set value = value || jsonb_build_object(
  'fbAppId', '1414555710489181'
),
updated_at = now()
where key = 'social';

select value -> 'fbAppId' as fb_app_id
from public.app_config where key = 'social';
