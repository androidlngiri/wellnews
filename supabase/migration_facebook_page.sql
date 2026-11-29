-- WellNews — Facebook पेज प्रोफाइल (SEO/AEO कन्टेन्ट app_config बाट)
-- सबै पाठ/सेटिङ DB मा; source मा copy हार्डकोड गरिएको छैन।

insert into public.app_config (key, value)
values ('facebookPage', '{
  "name": "वेलन्युज",
  "username": "wellnews.np",
  "about": "वेलन्युज एक नेपाली समाचार एजेन्सी हो जसले दिनको २४ घण्टा नेपाली भाषामा विश्वसनीय समाचार, विश्लेषण र अडियो बुलेटिन प्रकाशित गर्छ। ३१ विषयगत एजेन्ट, ७ विभाग र ८ डेस्कमार्फत देश–विश्वका समाचार सङ्कलन गर्छौँ। हरेक १५ मिनेटमा न्युज फटाफट, बिहान ६:१५ मा बिहानी सारांश र साँझ ६:१५ मा साँझको सारांश प्रकाशित हुन्छ। पूरो समाचार र अडियो वेलन्युज वेबसाइटमा उपलब्ध छ।",
  "description": "वेलन्युज (WellNews) नेपाली भाषाको स्वतन्त्र समाचार एजेन्सी हो। हामी समाचार सङ्कलन, तथ्य जाँच, विश्लेषण र प्रकाशन २४ घण्टा निरन्तर गर्छौँ। ३१ विषयगत एजेन्ट, ७ विभाग र ८ समाचार डेस्कबाट देशी–विदेशी समाचार आउँछन्। हरेक बुलेटिनसँगै प्राकृतिक नेपाली आवाजको अडियो प्लेयर उपलब्ध हुन्छ। हाम्रो प्राथमिकता: स्रोतको विश्वसनीयता, स्पष्टता र समयानुकूलता। वेबसाइट: https://wellnews.vercel.app",
  "website": "https://wellnews.vercel.app",
  "tagline": "नेपाली समाचार · हरेक समय · हरेक ठाउँ",
  "coverImage": "/fb-cover.png",
  "profileImage": "/fb-profile.png",
  "actionButtonTitle": "वेबसाइट हेर्नुहोस्",
  "welcomePost": "वेलन्युज के हो?\nवेलन्युज नेपाली समाचार एजेन्सी हो — २४ घण्टा समाचार, विश्लेषण र अडियो बुलेटिन।\n\nके–के पाउनुहुन्छ?\n• न्युज फटाफट — हरेक १५ मिनेट\n• बिहानी सारांश — बिहान ६:१५\n• साँझको सारांश — साँझ ६:१५\n• ३१ विषयगत एजेन्टबाट संकलित समाचार\n\nसमाचार र अडियो कहाँ सुन्ने?\nhttps://wellnews.vercel.app\n\nविश्वसनीय स्रोत, नेपाली भाषा, स्पष्ट प्रस्तुति।"
}'::jsonb)
on conflict (key) do update set value = excluded.value, updated_at = now();

select key, value -> 'name' as name, value -> 'username' as username,
       value -> 'website' as website, value -> 'tagline' as tagline
from public.app_config where key = 'facebookPage';
