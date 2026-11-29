-- WellNews — सार्वजनिक साइटले app_state (TTS/prefs) पढ्न सकून्।
-- लेखन भने केवल authenticated प्रयोगकर्ताले मात्र गर्न सक्छन्।

drop policy if exists "Public read app_state" on public.app_state;
create policy "Public read app_state" on public.app_state
  for select to anon using (true);
