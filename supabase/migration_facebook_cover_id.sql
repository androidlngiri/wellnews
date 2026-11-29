-- हालको Facebook कभर फोटो ID — फेरि अपलोड नगरी सोही फोटो सेट गर्न।
update public.app_config
set value = jsonb_set(value, '{coverPhotoId}', '"122095336377572735"'::jsonb),
    updated_at = now()
where key = 'facebookPage';

select value -> 'coverPhotoId' as cover_photo_id from public.app_config where key = 'facebookPage';
