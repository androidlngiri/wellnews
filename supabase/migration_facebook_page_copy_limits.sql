-- Facebook Graph API ले About/Description मा लामो पाठ अस्वीकार गर्छ।
-- त्यसैले app_config मा लागू भएको (LinkedIn/SEO-अनुकूल) संस्करण राख्छौँ।

update public.app_config
set value = jsonb_set(
  jsonb_set(value, '{about}', '"वेलन्युज एक नेपाली समाचार एजेन्सी हो जसले २४ घण्टा विश्वसनीय समाचार, विश्लेषण र अडियो बुलेटिन प्रकाशित गर्छ। हरेक १५ मिनेटमा न्युज फटाफट, बिहान र साँझ सारांश। पूरो समाचार: wellnews.vercel.app"'::jsonb),
  '{description}', '"वेलन्युज नेपाली भाषाको स्वतन्त्र समाचार एजेन्सी हो। २४ घण्टा समाचार, तथ्य जाँच, विश्लेषण र अडियो बुलेटिन। ३१ एजेन्ट, ७ विभाग, ८ डेस्क। हरेक १५ मिनेटमा फटाफट, बिहान र साँझ सारांश। वेबसाइट: wellnews.vercel.app"'::jsonb
),
updated_at = now()
where key = 'facebookPage';

select value -> 'about' as about, value -> 'description' as description
from public.app_config where key = 'facebookPage';
