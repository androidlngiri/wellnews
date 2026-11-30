-- WellNews — अडियो लाइब्रेरी (गत २४ घण्टा), भण्डारण सीमा र सबै अडियो Gemini-only
-- कुनै पनि कपी/सीमा कोडमा हार्डकोड गरिएको छैन; सबै app_config बाट मात्र।

update public.app_config
set value = value || jsonb_build_object(
  'libraryHours', 24,
  'retentionHours', 24,
  'audioEngines', '["gemini-3.8-flash-tts","gemini-3.8-flash-lite-tts","gemini-3.8-tts"]'::jsonb
), updated_at = now()
where key = 'digest';

update public.app_config
set value = value || jsonb_build_object('requireGeminiForAllAudio', true),
updated_at = now()
where key = 'tts';

update public.app_config
set value = jsonb_set(
  value,
  '{audioLibrary}',
  jsonb_build_object(
    'title', 'अडियो लाइब्रेरी',
    'subtitle', 'गत २४ घण्टाका समाचार बुलेटिन',
    'empty', 'अहिले कुनै बुलेटिन उपलब्ध छैन।',
    'listen', 'सुन्नुहोस्',
    'download', 'डाउनलोड'
  ),
  true
), updated_at = now()
where key = 'site';

update public.app_config
set value = jsonb_set(
  value,
  '{tts,unavailable}',
  to_jsonb('आवाज अहिले उपलब्ध छैन। कृपया केही समयपछि फेरि प्रयास गर्नुहोस्।'::text),
  true
), updated_at = now()
where key = 'site';

select key, value from public.app_config
where key in ('digest','tts','site')
order by key;
