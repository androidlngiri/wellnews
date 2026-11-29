-- WellNews — सार्वजनिक प्रयोगकर्ताले केवल आफ्नो TTS प्राथमिकता app_state मा राख्न सकून्।
-- अन्य state केवल authenticated प्रयोगकर्ताले मात्र लेख्न सक्छन्।

drop policy if exists "Public prefs app_state" on public.app_state;
create policy "Public prefs app_state" on public.app_state
  for all to anon
  using (key in ('tts.voice', 'tts.mood'))
  with check (key in ('tts.voice', 'tts.mood'));
