-- WellNews — क्याप्शन सुधार: 'पूरा' हिज्जे, बुलेट सूची, दोहोरोपन हटाउने
-- सबै कपी/सीमा app_config बाट मात्र; कोडमा हार्डकोड छैन।

update public.app_config
set value = jsonb_set(
  value,
  '{captions}',
  value->'captions' || jsonb_build_object(
    'footer', 'पूरा समाचार वेलन्युजमा सुन्नुहोस्।'::text,
    'bullet', '•'::text,
    'maxHeadlines', 5,
    'spellingFixes', '{"पूरो":"पूरा"}'::jsonb
  ),
  true
), updated_at = now()
where key = 'social';

-- Facebook Page About मा भएको 'पूरो' पनि 'पूरा' गर्छ (पोस्ट होइन, metadata मात्र)।
update public.app_config
set value = jsonb_set(
  value,
  '{about}',
  to_jsonb(replace(COALESCE(value->>'about', ''), 'पूरो', 'पूरा')),
  true
), updated_at = now()
where key = 'facebookPage' and value->>'about' like '%पूरो%';

select key, value->'captions' as captions
from public.app_config
where key = 'social';
