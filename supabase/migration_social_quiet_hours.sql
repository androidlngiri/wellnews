-- Facebook स्वतः प्रकाशन: राति ११:५९ देखि बिहान ४:०० (नेपाली समय) सम्म रोक।
-- breaking_news मा हालै लेख आएमा मात्र यो समयमा पनि पोस्ट हुन्छ।

update public.app_config
set value = value || jsonb_build_object(
  'quietHours', jsonb_build_object(
    'enabled', true,
    'timezone', 'Asia/Kathmandu',
    'start', '23:59',
    'end', '04:00',
    'allowBreaking', true,
    'breakingWindowMinutes', 45
  )
),
updated_at = now()
where key = 'social';

select value -> 'quietHours' as quiet_hours
from public.app_config where key = 'social';
