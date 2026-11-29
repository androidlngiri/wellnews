# WellNews — समाचार एजेन्सी OS

नेपाली भाषाको पूरा न्यूजरुम ड्यासबोर्ड: संगठन संरचना, ३१ एजेन्ट, सम्पादकीय पाइपलाइन, वित्त, बोर्ड कक्ष र **वास्तविक समाचार फिड**।

## सुरु गर्ने

```bash
npm install
npm run dev
```

त्यसपछि खोल्नुहोस्: **http://localhost:5173**

## वास्तविक समाचार

### १. नेपाली RSS स्रोत (पहिले नै चालु, कुनै key चाहिँदैन)

| स्रोत | फिड |
|---|---|
| गोरखपत्र | `gorkhapatraonline.com/rss/` |
| अन्नपूर्ण पोस्ट | `annapurnapost.com/rss` |
| अनलाइन खबर | `onlinekhabar.com/rss` |
| सेतोपाटी | `setopati.com/feed` |
| रतोपाटी | `ratopati.com/feed` |
| खबरहब | `khabarhub.com/rss` |
| दैनिक नेपाल | `dainiknepal.com/rss` |
| The Kathmandu Post | `kathmandupost.com/rss` |

RSS ब्राउजरबाट सीधै पढ्न CORS ले रोक्छ, त्यसैले **Vite dev server भित्रै `/api/rss` proxy** राखिएको छ (`vite.config.js`)। यसले host allowlist जाँच्छ र ५ मिनेट क्यास गर्छ।

### २. वैश्विक News API (key हालेपछि)

`.env.example` लाई `.env` मा प्रतिलिपि गरी आफ्नो key हाल्नुहोस्:

```env
VITE_NEWSAPI_KEY=xxxxxxxx
VITE_GNEWS_KEY=
VITE_NEWSDATA_KEY=
VITE_MEDIASTACK_KEY=
```

कुनै एउटा मात्र भए पनि हुन्छ। key हालिसकेपछि dev server पुनः सुरु गर्नुहोस् (`Ctrl+C` → `npm run dev`)।

> ⚠️ `VITE_` भ्यारिएबल ब्राउजरमा देखिन्छ। उत्पादनमा key लुकाउन server-side proxy राख्नुहोस्।

## स्वतः आइडिया कार्ड

"लाइभ समाचार" दृश्यमा **स्वतः आइडिया** स्विच अन गर्नुहोस् — शीर्ष ५ समाचार तुरुन्तै सम्पादकीय पाइपलाइनको **आइडिया** स्तम्भमा कार्ड बन्छन्, त्यसपछि हरेक मिनेटमा २ नयाँ थपिन्छन्।

- डुप्लिकेट हटाउन URL `localStorage` (`wn:ingested`) मा याद राखिन्छ
- बिट स्वतः पहिचान (नेपाली + अंग्रेजी शब्दावली) र सम्बन्धित डेस्क एजेन्ट तोकिन्छ
- प्रत्येक कार्डमा `RSS` ब्याज देखिन्छ; क्लिक गर्दा विस्तृत ड्रायर खुल्छ

## प्रकाशित सामग्री वितरण

`प्रकाशित सामग्री` दृश्यमा ४ ट्याब:

- **🌐 वेबसाइट** — प्रकाशित समाचारहरूको समाचार-पत्र शैली पूर्वावलोकन (कार्ड क्लिक → पूरा पढ्नुहोस्)
- **📧 न्यूजलेटर** — HTML इमेल न्यूजलेटर (पूर्वावलोकन iframe + कपी/डाउनलोड)
- **📡 RSS फिड** — RSS 2.0 XML निर्यात (कपी/डाउनलोड)
- **🔗 सामाजिक** — प्रत्येक समाचारको टेक्स्ट कपी + Twitter/Facebook/WhatsApp साझेदारी लिङ्क

प्रकाशित समाचारहरू (पाइपलाइनको अन्तिम चरणमा पुगेका) स्वतः यहाँ देखिन्छन्।

## अटो-पाइलट (स्वतः पाइपलाइन)

सम्पादकीय पाइपलाइन दृश्यमा **▶ अटो-पाइलट सुरु** बटन थिच्नुहोस् — एजेन्टहरूले आफैं एकपछि अर्को चरण अघि बढाउँछन्:

- **आइडिया → असाइनमेन्ट → रिपोर्टिङ → मस्यौदा → सम्पादन → प्रकाशित**
- मस्यौदा चरणमा LLM ले साँच्चै लेख्छ; सम्पादन चरणमा परिष्कार गर्छ
- प्रकाशित भएपछि समाचार लाइभ फिडमा जोडिन्छ
- हरेक ~१५ सेकेन्डमा एक चरण अघि बढ्छ; एकैपटक एक स्टोरी मात्र
- **⏭ एक चरण चलाउनुहोस्** ले म्यानुअल एक चरण चलाउँछ
- लग प्यानलमा प्रत्येक कार्य र समय देखिन्छ

अवस्था `localStorage` (`wn:autopilot`, `wn:pilotLog`) मा याद राखिन्छ — रिफ्रेस गर्दा पनि जारी रहन्छ।
यो ब्राउजर-आधारित मोड हो: ट्याब बन्द भएपछि रोकिन्छ।

## वास्तविक २४/७ स्वायत्त पाइपलाइन (सर्भर)

यो मोड ब्राउजरमा निर्भर हुँदैन। `POST /api/pipeline` ले सर्भरमै सम्पूर्ण काम गर्छ:

1. ८ Nepali RSS फिड फेच (server-side)
2. URL/शीर्षकबाट डुप्लिकेट हटाउनुहोस्
3. Groq `openai/gpt-oss-120b` ले शुद्ध नेपाली शीर्षक + समाचार लेख्छ (अंग्रेजी नियन्त्रण सहित)
4. सम्पादन/नेपालीकरण पास
5. Supabase `stories` मा `stage = 5`, `published_at` सहित प्रकाशित
6. `activity_feed` र `pipeline_runs` मा लग

### सेटअप (एक पटक)

- Vercel Environment Variables:
  - `SUPABASE_SERVICE_ROLE_KEY` — Supabase service_role/secret key (server-only)
  - `CRON_SECRET` — मनपर्ने लामो यादृच्छिक string
- Supabase SQL Editor मा `supabase/migration_cron.sql` चलाउनुहोस् (`<CRON_SECRET>` लाई माथिको मानले बदल्नुहोस्)।

यसले हर **१५ मिनेट**मा पाइपलाइन चलाउँछ (Supabase `pg_cron` → `pg_net`)। सबै निःशुल्क छ।
एडमिन ड्यासबोर्डको **सर्भर अटो-पाइलट** पट्टीले अन्तिम रन, प्रकाशित गणना र म्यानुअल ट्रिगर देखाउँछ।

> रेकर्ड: `GET /api/pipeline` ले स्थिति दिन्छ; `POST /api/pipeline` लाई `Authorization: Bearer <CRON_SECRET>` चाहिन्छ (लगइन गरेको एडमिनको Supabase token पनि चल्छ)।

## एजेन्टले साँच्चै लेख्ने (LLM)

पाइपलाइनमा कुनै कार्ड खोल्नुहोस् → **"एजेन्टले लेखोस्"**। एजेन्टको भूमिका अनुसार नेपाली मस्यौदा बन्छ र कार्ड **मस्यौदा** चरणमा सर्छ।

`.env` मा कुनै एउटा key हाले पुग्छ (server-side मात्र, ब्राउजरमा देखिँदैन):

```env
# एउटा छान्नुहोस्
OPENAI_API_KEY=sk-...
# वा
GROQ_API_KEY=gsk_...
# वा
OPENROUTER_API_KEY=sk-or-...
# वा
GEMINI_API_KEY=...
# वा स्थानीय Ollama
OLLAMA_URL=http://localhost:11434

# वैकल्पिक
LLM_PROVIDER=groq
LLM_MODEL=llama-3.3-70b-versatile
```

key छैन भने **डेमो मस्यौदा** बन्छ (टेम्प्लेट-आधारित, स्पष्ट रूपमा "डेमो" लेखिएको) — UI पूरै चल्छ।

## ड्यासबोर्डका दृश्यहरू

| दृश्य | विवरण |
|---|---|
| अवलोकन | KPI, फ्रन्ट पेज प्रिभ्यू, बोर्ड ब्रिफिङ, ब्रेकिङ अलर्ट, लाइभ फिड |
| संगठन संरचना | CEO → ६ विभाग → ३१ एजेन्ट (क्लिक गर्दा विस्तृत प्रोफाइल) |
| एजेन्टहरू | खोज + विभाग फिल्टर |
| सम्पादकीय पाइपलाइन | आइडिया → प्रकाशित कान्बन |
| डेस्कहरू | बिटअनुसार दैनिक लक्ष्य प्रगति |
| वित्त तथा राजस्व | राजस्व मिश्रण, खर्च, ६ महिनाको प्रवृत्ति |
| बोर्ड कक्ष | निर्णयको टाइमलाइन |
| **लाइभ समाचार** | RSS + API, तीन ट्याब, असाइनमेन्ट/लिङ्क कपी |

कीबोर्ड: `1`–`8` दृश्य परिवर्तन, `Esc` ड्रायर बन्द।

## संरचना

```
WellNews/
├── index.html          # शेल + सबै CSS
├── vite.config.js      # dev server + /api/rss proxy
├── .env.example
└── src/
    ├── main.js         # entry
    ├── app.js          # दृश्य रेन्डर + सिमुलेसन
    ├── data.js         # ३१ एजेन्ट, स्टोरी, वित्त डेटा
    ├── news.js         # RSS पार्सर + ४ API क्लाइन्ट
    └── newsPanel.js    # समाचार प्यानल UI
```

## उत्पादन build

```bash
npm run build     # dist/
npm run preview
```

उत्पादनमा RSS proxy का लागि सानो server function चाहिन्छ (`/api/rss`) — Vercel/Netlify function वा Express route। `news.js` ले proxy नभए सार्वजनिक CORS proxy मा fallback गर्छ, तर त्यो भरपर्दो हुँदैन।

## Production Deployment (सबैलाई access)

### चरण १: Supabase सेटअप
1. https://supabase.com मा खाता बनाउनुहोस्
2. नयाँ प्रोजेक्ट बनाउनुहोस्
3. SQL Editor मा `supabase/schema.sql` चलाउनुहोस्
4. Project Settings → API मा URL र anon key कपी गर्नुहोस्
5. `.env` मा `VITE_SUPABASE_URL` र `VITE_SUPABASE_ANON_KEY` हाल्नुहोस्

### चरण २: GitHub Push
```powershell
git init
git add .
git commit -m "WellNews production"
git remote add origin https://github.com/YOUR_USERNAME/wellnews.git
git push -u origin main
```

### चरण ३: Vercel Deploy
1. https://vercel.com मा खाता बनाउनुहोस्
2. GitHub repo import गर्नुहोस्
3. Environment Variables मा सबै `.env` values हाल्नुहोस्
4. Deploy थिच्नुहोस्
5. साइट लाइभ हुन्छ: `https://wellnews.vercel.app`

### चरण ४: Admin बनाउने
1. Supabase → Authentication → Users → Add User
2. SQL Editor मा: `update profiles set role = 'admin' where email = 'your@email.com';`
3. अब तपाईं admin हुनुहुन्छ

### चरण ५: Domain (वैकल्पिक)
- `wellnews.com.np` खरिद गर्नुहोस्
- Vercel मा custom domain add गर्नुहोस्

## अर्को कदम (सुझाव)

- ✅ अटो-पाइलट पूरा (स्वतः पाइपलाइन)
- डेटाबेस (SQLite/Postgres) मा स्टोरी, मस्यौदा र एजेन्ट लग राख्ने (अहिले localStorage)
- Google Translate / LibreTranslate जोडेर अंग्रेजी समाचार नेपालीमा
- प्रकाशित सामग्रीको वेबसाइट/न्यूजलेटर वितरण
- एजेन्ट लागत र टोकन हिसाब वित्त दृश्यमा जोड्ने
