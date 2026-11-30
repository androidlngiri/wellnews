-- WellNews — लेख/आर्टिकल अडियोको लागि कला (Nepali VITS) fallback
-- प्रकाशित बुलेटिन/सोसल अडियो Gemini-matra नै रहन्छ; यो keval /api/tts (article player) मा लागू हुन्छ।
-- सबै URL, क्रेडिट, सीमा र भाषा app_config बाट मात्र।

update public.app_config
set value = value || jsonb_build_object(
  'fallback', jsonb_build_object(
    'articleEnabled', true,
    'baseUrl', 'https://ampixa-real-nepali-tts.hf.space',
    'path', '/gradio_api/call/synthesize',
    'speaker', 'kala',
    'modelKey', 'v02',
    'romanizedInput', false,
    'lengthScale', 1.0,
    'noiseScale', 0.667,
    'noiseScaleW', 0.8,
    'questionRise', 8.5,
    'punctuationHold', 2,
    'timeoutMs', 45000,
    'credit', 'नेपाली आवाज: कला — अम्पिक्सा ल्याब्स, सिर्जना शेयर-समान ४.०',
    'license', 'CC BY-SA 4.0'
  )
),
updated_at = now()
where key = 'tts';

select key, value->'fallback' as fallback
from public.app_config
where key = 'tts';
