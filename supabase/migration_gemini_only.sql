-- WellNews — प्रकाशित अडियो सधैँ Gemini बाट आउने कन्फिग
-- gemini-3.8-flash-tts को Free tier दैनिक quota सकिएमा gemini-3.8-flash-lite-tts मा सर्छ।
-- दुवै सकिएमा बुलेटिन प्रकाशित हुँदैन; Edgeaudio कहिल्यै queue/post हुँदैन।

update public.app_config
set value = value || jsonb_build_object(
  'models', jsonb_build_array('gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'),
  'requireGeminiForDigest', true
),
updated_at = now()
where key = 'tts';

select key, value -> 'models' as models, value -> 'requireGeminiForDigest' as require_gemini
from public.app_config
where key = 'tts';
