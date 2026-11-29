/**
 * WellNews — autonomous pipeline core (server-side)
 * RSS → नेपाली लेख → सम्पादन → Supabase मा प्रकाशन।
 * Vercel /api/pipeline र Vite dev middleware दुवै यहीँबाट चल्छन्।
 */

export const FEEDS = [
  { id: 'gorkhapatra', name: 'गोरखपत्र', url: 'https://gorkhapatraonline.com/rss/', lang: 'ne' },
  { id: 'annapurna', name: 'अन्नपूर्ण पोस्ट', url: 'https://annapurnapost.com/rss', lang: 'ne' },
  { id: 'onlinekhabar', name: 'अनलाइन खबर', url: 'https://www.onlinekhabar.com/rss', lang: 'ne' },
  { id: 'setopati', name: 'सेतोपाटी', url: 'https://www.setopati.com/feed', lang: 'ne' },
  { id: 'ratopati', name: 'रतोपाटी', url: 'https://www.ratopati.com/feed', lang: 'ne' },
  { id: 'khabarhub', name: 'खबरहब', url: 'https://khabarhub.com/rss', lang: 'ne' },
  { id: 'dainiknepal', name: 'दैनिक नेपाल', url: 'https://dainiknepal.com/rss', lang: 'ne' },
  { id: 'kathmandupost', name: 'काठमाडौं पोस्ट', url: 'https://kathmandupost.com/rss', lang: 'en' }
]

const BEAT_RULES = [
  ['राजनीति', ['संसद', 'सरकार', 'मन्त्री', 'प्रधानमन्त्री', 'निर्वाचन', 'अदालत', 'राष्ट्रपति', 'विधेयक',
    'election', 'parliament', 'minister', 'government', 'court', 'president', 'congress', 'ordinance', 'poll']],
  ['अर्थतन्त्र', ['बैंक', 'बजेट', 'राजस्व', 'लगानी', 'सेयर', 'मूल्य', 'निर्यात', 'रेमिट्यान्स', 'कर', 'व्यापार',
    'nepse', 'market', 'economy', 'business', 'investment', 'trade', 'revenue', 'budget', 'tourism', 'million', 'billion']],
  ['खेलकुद', ['क्रिकेट', 'फुटबल', 'खेलाडी', 'प्रतियोगिता', 'ओलम्पिक', 'विश्वकप',
    'cricket', 'football', 'sport', 'match', 'olympic', 'tournament', 'world cup']],
  ['प्रविधि', ['प्रविधि', 'एआई', 'इन्टरनेट', 'मोबाइल', 'सफ्टवेयर', 'डिजिटल', 'स्टार्टअप',
    'technology', 'digital', 'internet', 'software', 'startup', 'artificial intelligence']],
  ['मनोरञ्जन', ['चलचित्र', 'कलाकार', 'गीत', 'फिल्म', 'संगीत', 'महोत्सव', 'film', 'movie', 'music', 'artist', 'concert']],
  ['अन्तर्राष्ट्रिय', ['अमेरिका', 'भारत', 'चीन', 'संयुक्त राष्ट्र', 'युक्रेन', 'गाजा', 'इजरायल',
    'world', 'global', 'united nations', 'ukraine', 'gaza', 'israel']],
  ['अनुसन्धान', ['अनुसन्धान', 'छानबिन', 'भ्रष्टाचार', 'तथ्यांक', 'investigation', 'corruption', 'probe']],
  ['समाज', ['स्वास्थ्य', 'शिक्षा', 'अस्पताल', 'बाढी', 'पहिरो', 'दुर्घटना', 'विद्यालय', 'खानेपानी',
    'health', 'school', 'hospital', 'flood', 'landslide', 'accident', 'pollution']]
]

const BEAT_AGENT = {
  'राजनीति': 'a9', 'अर्थतन्त्र': 'a11', 'खेलकुद': 'a15', 'प्रविधि': 'a16',
  'मनोरञ्जन': 'a17', 'अन्तर्राष्ट्रिय': 'a14', 'अनुसन्धान': 'a8', 'समाज': 'a13'
}

function detectBeat(text = '') {
  const t = String(text)
  const lower = t.toLowerCase()
  for (const [beat, words] of BEAT_RULES) {
    if (words.some(w => /^[a-z ]+$/.test(w) ? lower.includes(w) : t.includes(w))) return beat
  }
  return 'समाज'
}

/* ---------------- XML / RSS ---------------- */

function decodeEntities(s = '') {
  return String(s)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
}

function stripHtml(s = '') {
  return decodeEntities(String(s).replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ').trim()
}

function tagValue(block, names) {
  for (const n of names) {
    const re = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${n}>`, 'i')
    const m = block.match(re)
    if (m && m[1].trim()) return stripHtml(m[1])
  }
  return ''
}

function parseFeed(xml, feed, perFeed) {
  const blocks = String(xml).match(/<(?:item|entry)(?:\s[^>]*)?>[\s\S]*?<\/(?:item|entry)>/gi) || []
  const out = []
  for (const block of blocks.slice(0, perFeed)) {
    const title = tagValue(block, ['title'])
    let link = tagValue(block, ['link', 'guid'])
    if (!link) {
      const m = block.match(/<link[^>]+href=["']([^"']+)["']/i)
      if (m) link = decodeEntities(m[1])
    }
    const description = tagValue(block, ['description', 'summary', 'content:encoded', 'content']).slice(0, 420)
    const pubDate = tagValue(block, ['pubDate', 'published', 'updated', 'dc:date'])
    if (!title || !link) continue
    out.push({
      title: title.slice(0, 300),
      url: link,
      description,
      publishedAt: Number.isNaN(Date.parse(pubDate)) ? new Date().toISOString() : new Date(pubDate).toISOString(),
      source: feed.name,
      sourceId: feed.id,
      language: feed.lang
    })
  }
  return out
}

async function fetchFeeds(perFeed, log) {
  const results = await Promise.allSettled(FEEDS.map(async feed => {
    const r = await fetch(feed.url, {
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; WellNewsBot/1.0)',
        accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(12_000)
    })
    if (!r.ok) throw new Error(`${feed.id}: HTTP ${r.status}`)
    return parseFeed(await r.text(), feed, perFeed)
  }))

  const articles = []
  const errors = []
  results.forEach((res, i) => {
    if (res.status === 'fulfilled') articles.push(...res.value)
    else errors.push(String(res.reason?.message || res.reason).slice(0, 160))
  })
  log(`फिड: ${FEEDS.length - errors.length}/${FEEDS.length} सक्रिय, ${articles.length} लेख`)
  articles.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
  return { articles, errors }
}

/* ---------------- Supabase REST (service role) ---------------- */

export function dbConfig(env) {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || ''
  if (!url || !key) throw new Error('SUPABASE_SERVICE_ROLE_key सेट गरिएको छैन')
  return { url, key }
}

export async function dbFetch(db, table, { method = 'GET', query = '', body, prefer } = {}) {
  const r = await fetch(`${db.url}/rest/v1/${table}${query}`, {
    method,
    headers: {
      apikey: db.key,
      authorization: `Bearer ${db.key}`,
      'content-type': 'application/json',
      ...(prefer ? { prefer } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000)
  })
  const txt = await r.text()
  if (!r.ok) throw new Error(`db ${table}: ${r.status} ${txt.slice(0, 180)}`)
  return txt ? JSON.parse(txt) : null
}

/* ---------------- LLM ---------------- */

const MODELS = {
  groq: 'openai/gpt-oss-120b',
  gemini: 'gemini-3.7-flash',
  openrouter: 'google/gemini-3.7-flash',
  openai: 'gpt-4o-mini'
}

export function llmChain(env) {
  const creds = {
    groq: env.GROQ_API_KEY,
    gemini: env.GEMINI_API_KEY || env.GOOGLE_API_KEY,
    openrouter: env.OPENROUTER_API_KEY,
    openai: env.OPENAI_API_KEY
  }
  return ['groq', 'gemini', 'openrouter', 'openai'].filter(p => creds[p]).map(p => ({
    provider: p, key: creds[p], model: MODELS[p]
  }))
}

async function llmCall(cfg, system, prompt, maxTokens = 2200, temperature = 0.55) {
  if (cfg.provider === 'gemini') {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent?key=${cfg.key}`,
      {
        method: 'POST', headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(28_000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature, maxOutputTokens: maxTokens }
        })
      }
    )
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`gemini ${r.status}: ${j.error?.message || ''}`)
    const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('')
    if (!text.trim()) throw new Error('gemini empty')
    return text
  }

  const base = cfg.provider === 'groq' ? 'https://api.groq.com/openai/v1'
    : cfg.provider === 'openrouter' ? 'https://openrouter.ai/api/v1'
      : 'https://api.openai.com/v1'
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` }
  if (cfg.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://wellnews.vercel.app'
    headers['X-Title'] = 'WellNews'
  }
  const r = await fetch(`${base}/chat/completions`, {
    method: 'POST', headers, signal: AbortSignal.timeout(28_000),
    body: JSON.stringify({
      model: cfg.model, temperature, max_tokens: maxTokens,
      messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }]
    })
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(`${cfg.provider} ${r.status}: ${j.error?.message || ''}`)
  const text = j.choices?.[0]?.message?.content || ''
  if (!text.trim()) throw new Error(`${cfg.provider} empty`)
  return text
}

export async function generate(chain, system, prompt, log) {
  let last
  for (const cfg of chain) {
    try {
      const text = await llmCall(cfg, system, prompt)
      log(`LLM: ${cfg.provider}/${cfg.model}`)
      return text
    } catch (e) {
      last = e
      log(`LLM ${cfg.provider} असफल: ${String(e.message).slice(0, 100)}`)
    }
  }
  throw last || new Error('LLM chain empty')
}

/* ---------------- Nepali text cleanup ---------------- */

const NAME_FIXES = [
  [/The Kathmandu Post/gi, 'काठमाडौं पोस्ट'], [/Kathmandu Post/gi, 'काठमाडौं पोस्ट'],
  [/Online ?khabar/gi, 'अनलाइन खबर'], [/Seto ?pati/gi, 'सेतोपाटी'],
  [/Annapurna Post/gi, 'अन्नपूर्ण पोस्ट'], [/Gorkhapatra/gi, 'गोरखपत्र'],
  [/Rato ?pati/gi, 'रतोपाटी'], [/Khabar ?hub/gi, 'खबरहब'],
  [/My ?Republica/gi, 'माइरिपब्लिका'], [/The Himalayan Times/gi, 'हिमालयन टाइम्स'],
  [/Reuters/gi, 'रोयटर्स'], [/Associated Press/gi, 'एसोसिएटेड प्रेस'], [/AFP/gi, 'एएफपी'],
  [/WellNews/gi, 'वेलन्युज'], [/\bGMT\b/gi, 'जीएमटी'], [/\bUTC\b/gi, 'यूटीसी'],
  [/\bUN\b/g, 'संयुक्त राष्ट्र'], [/\bUS\b/g, 'अमेरिका'], [/\bUK\b/g, 'बेलायत'],
  [/\bAI\b/g, 'एआई'], [/\bGDP\b/g, 'जीडीपी'], [/\bCOVID-?19\b/gi, 'कोभिड‑१९'],
  [/\bHIV\b/g, 'एचआईभी']
]

export function cleanNepali(text = '') {
  let t = String(text)
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1')
    .replace(/^#{1,6}\s*/gm, '').replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\r/g, '')
  for (const [re, to] of NAME_FIXES) t = t.replace(re, to)
  // पूर्णतः रोमन लिपिको लाइन (स्रोत/क्रेडिट) हटाउँछ
  t = t.split('\n').filter(line => {
    const s = line.trim()
    if (!s) return true
    return /[\u0900-\u097F]/.test(s)
  }).join('\n')
  return t.replace(/\n{3,}/g, '\n\n').trim()
}

// कुनै पनि रोमन अक्षर भेटिए अंग्रेजी अंश मानिन्छ (छोटो संक्षेप GMT, UN आदि समेत)।
export function hasLatin(text = '') {
  return /[A-Za-z]/.test(String(text))
}

function splitTitleBody(raw) {
  const text = cleanNepali(raw)
  const lines = text.split('\n').map(s => s.trim()).filter(Boolean)
  let title = '', body = ''
  if (lines.length && lines[0].length < 150 && /[\u0900-\u097F]/.test(lines[0])) {
    title = lines.shift()
    body = lines.join('\n').trim()
  } else {
    title = lines[0]?.slice(0, 140) || ''
    body = text
  }
  return { title: title.replace(/[:।\s]+$/, ''), body }
}

const WRITE_SYSTEM = [
  'तपाईं WellNews समाचार एजेन्सीका अनुभवी नेपाली पत्रकार हुनुहुन्छ। तपाईं नेपाली दैनिक पत्रिकाका पत्रकारझैँ स्वाभाविक नेपालीमा लेख्नुहुन्छ।',
  'कडा नियम:',
  '- पहिलो लाइनमा केवल स्वाभाविक नेपाली शीर्षक लेख्नुहोस् (अंग्रेजी शीर्षक होइन)। दोस्रो लाइन खाली छोडेर पूरा समाचार लेख्नुहोस्।',
  '- सम्पूर्ण पाठ देवनागरी नेपालीमा मात्र लेख्नुहोस्। कुनै पनि अंग्रेजी वाक्य वा अंग्रेजी शब्द नलेख्नुहोस्।',
  '- स्रोत नाम पनि नेपालीमा लेख्नुहोस्: "The Kathmandu Post" होइन "काठमाडौं पोस्ट", "Onlinekhabar" होइन "अनलाइन खबर"।',
  '- शाब्दिक अनुवाद नगर्नुहोस्। नेपाली पाठक पढ्दा स्वाभाविक लाग्ने पत्रकारिता शैलीमा लेख्नुहोस्।',
  '- व्याकरण शुद्ध: कर्ता-क्रिया मिल्नुपर्छ, काल/पक्ष सही हुनुपर्छ।',
  '- Markdown, heading, bold, bullet, कोड फेन्स, उद्धरण चिन्ह नप्रयोग गर्नुहोस्। सादा पाठ मात्र।',
  '- २५०–४०० शब्द। ब्युरो डेटलाइन, मुख्य तथ्य, सन्दर्भ, स्रोतको भनाइ, अन्त्य — यही संरचना।',
  '- उपलब्ध जानकारीका आधारमा मात्र लेख्नुहोस्। नयाँ तथ्य, नाम, संख्या वा उद्धरण नबनाउनुहोस्।',
  '- अनिश्चित दाबी "स्रोतका अनुसार" भनेर लेख्नुहोस्। कुनै निष्कर्ष नथोप्नुहोस्।'
].join('\n')

const POLISH_SYSTEM = [
  'तपाईं WellNews का वरिष्ठ नेपाली सम्पादक हुनुहुन्छ, व्याकरण र पत्रकारिता शैलीका विशेषज्ञ।',
  'दिइएको समाचारको व्याकरण, वाक्य संरचना र शब्द-रूप सच्याउनुहोस्।',
  '- कुनै पनि अंग्रेजी/रोमन लिपि भेटिए स्वाभाविक नेपाली (देवनागरी) मा बदल्नुहोस्।',
  '- तथ्य, नाम, संख्या र अर्थ नबदल्नुहोस्; वाक्य थप्नु वा हटाउनु हुँदैन।',
  '- पहिलो लाइन नेपाली शीर्षक नै राख्नुहोस्, त्यसपछि पूरा समाचार।',
  '- Markdown वा चिन्ह नप्रयोग गर्नुहोस्। केवल सम्पादित समाचार फिर्ता गर्नुहोस्।'
].join('\n')

async function writeArticle(article, chain, log) {
  const prompt = [
    `विषय (मूल शीर्षक): ${article.title}`,
    article.description ? `उपलब्ध जानकारी: ${article.description}` : '',
    `स्रोत: ${article.source}`,
    `बिट: ${detectBeat(article.title + ' ' + article.description)}`,
    '',
    'माथिको जानकारीमा आधारित प्रकाशनयोग्य नेपाली समाचार लेख्नुहोस्।'
  ].filter(Boolean).join('\n')

  let raw = await generate(chain, WRITE_SYSTEM, prompt, log)
  let parsed = splitTitleBody(raw)

  if (hasLatin(parsed.title) || hasLatin(parsed.body)) {
    log('अंग्रेजी अंश भेटियो — नेपालीकरण पास')
    raw = await generate(chain, POLISH_SYSTEM, `शीर्षक: ${parsed.title}\n\nसमाचार:\n${parsed.body}\n\nसबै अंग्रेजी (GMT, UN, US जस्ता संक्षेप समेत) हटाएर शुद्ध नेपालीमा पूरा समाचार फिर्ता गर्नुहोस्।`, log)
    parsed = splitTitleBody(raw)
  }

  if (!parsed.title || !/[\u0900-\u097F]/.test(parsed.title)) throw new Error('शीर्षक नेपालीमा छैन')
  if ((parsed.body.match(/[\u0900-\u097F]/g) || []).length < 150) throw new Error('समाचार छोटो वा नेपाली होइन')
  if (hasLatin(parsed.title) || hasLatin(parsed.body)) throw new Error('अंग्रेजी हटाउन सकिएन — प्रकाशन रोकियो')

  return parsed
}

/* ---------------- Main run ---------------- */

export async function runPipeline({ env = process.env, limit = 2, log = () => {} } = {}) {
  const started = Date.now()
  const result = {
    ok: false, fetched: 0, created: 0, published: 0, errors: [],
    articles: [], durationMs: 0
  }
  let db = null

  try {
    db = dbConfig(env)
    const chain = llmChain(env)
    if (!chain.length) throw new Error('LLM key सेट गरिएको छैन')

    const { articles, errors } = await fetchFeeds(6, log)
    result.errors.push(...errors)
    result.fetched = articles.length

    const existing = await dbFetch(db, 'stories', { query: '?select=url,title&limit=2000' })
    const seenUrls = new Set((existing || []).map(s => s.url).filter(Boolean))
    const seenTitles = new Set((existing || []).map(s => String(s.title || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097F]/g, '')))

    let done = 0
    for (const a of articles) {
      if (done >= Math.min(limit, 4)) break
      if (!a.url || seenUrls.has(a.url)) continue
      const nt = String(a.title || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097F]/g, '')
      if (nt && seenTitles.has(nt)) continue
      seenUrls.add(a.url)
      seenTitles.add(nt)

      try {
        const { title, body } = await writeArticle(a, chain, log)
        const beat = detectBeat(title + ' ' + a.description)
        const words = body.split(/\s+/).filter(Boolean).length
        const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
        const row = {
          id, title, beat, agent_id: BEAT_AGENT[beat] || 'a13', stage: 5,
          priority: 2, words, minutes: Math.max(1, Math.round(words / 220)),
          source: a.source, url: a.url, description: a.description.slice(0, 400), body,
          published_at: new Date().toISOString()
        }
        await dbFetch(db, 'stories', { method: 'POST', body: row, prefer: 'return=minimal' })
        try {
          await dbFetch(db, 'activity_feed', {
            method: 'POST',
            body: { agent_id: row.agent_id, text: `${title} — समाचार प्रकाशित`, tag: 'प्रकाशित' },
            prefer: 'return=minimal'
          })
        } catch { /* activity feed optional */ }
        result.articles.push({ id, title, beat, words })
        result.published++
        done++
        log(`प्रकाशित: ${title}`)
      } catch (e) {
        result.errors.push(`${a.sourceId}: ${String(e.message).slice(0, 180)}`)
        log(`छोडियो: ${String(e.message).slice(0, 120)}`)
      }
    }

    result.created = result.published
    result.ok = true
  } catch (e) {
    result.errors.push(String(e.message || e).slice(0, 300))
    log(`पाइपलाइन त्रुटि: ${String(e.message).slice(0, 180)}`)
  }

  result.durationMs = Date.now() - started

  // हर रनको रेकर्ड — ड्यासबोर्डमा देखाउन
  if (db) {
    try {
      await dbFetch(db, 'pipeline_runs', {
        method: 'POST',
        body: {
          fetched: result.fetched,
          published: result.published,
          errors: result.errors.length,
          status: result.ok ? 'ok' : 'error',
          detail: { errors: result.errors.slice(0, 5), articles: result.articles.map(a => a.title), durationMs: result.durationMs }
        },
        prefer: 'return=minimal'
      })
    } catch { /* log table optional */ }
  }

  return result
}

export async function pipelineStatus(env = process.env) {
  const db = dbConfig(env)
  const runs = await dbFetch(db, 'pipeline_runs', {
    query: '?select=ran_at,fetched,published,errors,status,detail&order=ran_at.desc&limit=10'
  })
  const counts = await dbFetch(db, 'stories', { query: '?select=stage&limit=2000' })
  return {
    ok: true,
    serverPipeline: true,
    feeds: FEEDS.length,
    llm: llmChain(env).map(c => c.provider),
    lastRun: runs?.[0] || null,
    runs: runs || [],
    publishedStories: (counts || []).filter(s => s.stage === 5).length
  }
}
