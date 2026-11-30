-- WellNews — Facebook Login/OAuth config for App Review and durable Page tokens.
-- Env मा केवल FB_APP_ID / FB_APP_SECRET / FB_OAUTH_REDIRECT_URI रहन्छन्; देखिने सबै पाठ app_config बाट आउँछ।

insert into public.app_config (key, value)
values (
  'facebookOauth',
  '{
    "appId": "1414555710489181",
    "configId": "1125503703642407",
    "pageId": "1450853204784370",
    "callbackPath": "/api/facebook/oauth/callback",
    "scopes": [
      "pages_show_list",
      "pages_manage_posts",
      "pages_manage_metadata",
      "pages_read_engagement",
      "public_profile"
    ],
    "ui": {
      "nav": "फेसबुक",
      "title": "फेसबुक जडान",
      "subtitle": "समाचार पेजमा स्वतः पोस्ट गर्न अनुमति दिनुहोस्।",
      "connect": "फेसबुक खाता जडान गर्नुहोस्",
      "refresh": "स्थिति ताजा गर्नुहोस्",
      "connected": "जडान भयो",
      "notConnected": "जडान भएको छैन",
      "page": "पेज",
      "permissions": "अनुमतिहरू",
      "expires": "टोकन म्याद",
      "source": "टोकन स्रोत",
      "note": "जडानपछि पेज टोकन सर्भरमा सुरक्षित रूपमा भण्डारण हुन्छ।",
      "loading": "जाँच गर्दै…",
      "error": "जडान स्थिति ल्याउन सकिएन।"
    },
    "callback": {
      "title": "फेसबुक जडान पूरा",
      "success": "तपाईंको फेसबुक खाता र पेज जडान भयो। अब समाचार प्रकाशित हुनासाथ फेसबुकमा पोस्ट हुन्छ।",
      "error": "जडान पूरा गर्न सकिएन। कृपया फर्केर फेरि प्रयास गर्नुहोस्।",
      "back": "ड्यासबोर्डमा फर्कनुहोस्",
      "missing": "अनुमति वा पेज उपलब्ध भएन।"
    }
  }'
) on conflict (key) do update set value = excluded.value, updated_at = now();

-- Dashboard nav/title labels (copy stays in app_config, not in source).
update public.app_config
set value = jsonb_set(
  jsonb_set(value, '{nav,facebook}', '"फेसबुक"', true),
  '{viewTitles,facebook}', '"फेसबुक जडान"', true
)
where key = 'admin';

-- Encrypted token record is server-only: block all public/authenticated SELECTs.
drop policy if exists "Public read app_config" on public.app_config;
create policy "Public read app_config"
  on public.app_config for select
  to anon, authenticated
  using (key <> 'facebookOauthTokens');
