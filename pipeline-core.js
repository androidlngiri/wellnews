/**
 * WellNews — autonomous pipeline core (server-side)
 * RSS → नेपाली लेख → सम्पादन → Supabase मा प्रकाशन।
 * Vercel /api/pipeline र Vite dev middleware दुवै यहीँबाट चल्छन्।
 */

import { dbConfig, dbFetch } from './server-db.js'
import { getFeeds, getConfigKey, getBeatConfig, loadFullConfig, required, withNepaliStyle } from './server-config.js'
import { pipelineLlmChain, callChain } from './llm-core.js'

export { dbConfig, dbFetch } from './server-db.js'

function detectBeat(text = '', rules = []) {
  const t = String(text)
  const lower = t.toLowerCase()
  for (const [beat, words] of rules) {
    if (words.some(w => /^[a-z ]+$/.test(w) ? lower.includes(w) : t.includes(w))) return beat
  }
  return rules[0]?.[0] || ''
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

async function fetchFeeds(feeds, perFeed, log) {
  const results = await Promise.allSettled(feeds.map(async feed => {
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
  log(`फिड: ${feeds.length - errors.length}/${feeds.length} सक्रिय, ${articles.length} लेख`)
  articles.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
  return { articles, errors }
}

/* ---------------- LLM (साझा llm-core — क्रम/मोडेल Supabase बाट) ---------------- */

/** 24/7 पाइपलाइनको क्रम — app_config.llm.pipeline बाट */
export async function llmChain(env = process.env) {
  return pipelineLlmChain(env)
}

/** साझा failover/retry सहितको एकल उत्तर */
export async function generate(chain, system, prompt, log = () => {}) {
  const { text } = await callChain(chain, system, prompt, undefined, undefined, log)
  return text
}

/** प्रम्प्ट टेम्प्लेटमा DB बाट आएका मानहरू भर्ने; खाली मान भएको लाइन हटाउने */
export function renderPrompt(template, vars = {}) {
  let out = String(template || '')
  for (const [key, value] of Object.entries(vars)) {
    const val = value === undefined || value === null ? '' : String(value)
    if (!val) out = out.split('\n').filter(line => !line.includes(`{${key}}`)).join('\n')
    else out = out.split(`{${key}}`).join(val)
  }
  return out
}

/* ---------------- Nepali text cleanup ---------------- */

/* रोमन→नेपाली नाम/संक्षेप प्रतिस्थापन app_config.nepaliNames बाट आउँछ। */
export function cleanNepali(text = '', fixes = []) {
  let t = String(text)
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1')
    .replace(/^#{1,6}\s*/gm, '').replace(/^\s*[-*•]\s+/gm, '')
    .replace(/\r/g, '')
  for (const [pattern, to] of fixes) {
    try { t = t.replace(new RegExp(pattern, 'gi'), to) } catch { /* invalid config ignored */ }
  }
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

function splitTitleBody(raw, fixes = []) {
  const text = cleanNepali(raw, fixes)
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

async function writeArticle(article, chain, config, fixes, rules, log) {
  const prompt = renderPrompt(required(config, 'prompts.write.user'), {
    title: article.title,
    description: article.description,
    source: article.source,
    beat: detectBeat(article.title + ' ' + article.description, rules)
  })

  let raw = await generate(chain, withNepaliStyle(config, required(config, 'prompts.write.system')), prompt, log)
  let parsed = splitTitleBody(raw, fixes)

  if (hasLatin(parsed.title) || hasLatin(parsed.body)) {
    log('अंग्रेजी अंश भेटियो — नेपालीकरण पास')
    raw = await generate(
      chain, withNepaliStyle(config, required(config, 'prompts.polish.system')),
      renderPrompt(required(config, 'prompts.polish.user'), { title: parsed.title, draft: parsed.body }), log
    )
    parsed = splitTitleBody(raw, fixes)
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
    // डटेड required() कुञ्जीहरू रूट app_config विरुद्ध हल गर्न एकै पटक लोड गर्छौँ।
    const [config, feeds, prompts, fixes, beats, chain] = await Promise.all([
      loadFullConfig(env), getFeeds(env), getConfigKey(env, 'prompts'),
      getConfigKey(env, 'nepaliNames'), getBeatConfig(env), pipelineLlmChain(env)
    ])
    const perFeed = Number(required(config, 'llm.pipeline.perFeed'))
    const maxPerRun = Number(required(config, 'llm.pipeline.maxPerRun'))
    if (!Number.isFinite(perFeed) || !Number.isFinite(maxPerRun)) {
      throw new Error('app_config.llm.pipeline.perFeed/maxPerRun मान्य संख्या हुनुपर्छ')
    }
    if (!chain.length) throw new Error('LLM key सेट गरिएको छैन')
    // prompts/nepaliNames पनि DB बाटै आएको हुनुपर्छ — रूट कन्फिगसँग जोड्छौँ।
    const appConfig = { ...config, prompts, nepaliNames: fixes }

    const { articles, errors } = await fetchFeeds(feeds, perFeed, log)
    result.errors.push(...errors)
    result.fetched = articles.length

    const existing = await dbFetch(db, 'stories', { query: '?select=url,title&limit=2000' })
    const seenUrls = new Set((existing || []).map(s => s.url).filter(Boolean))
    const seenTitles = new Set((existing || []).map(s => String(s.title || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097F]/g, '')))

    let done = 0
    for (const a of articles) {
      if (done >= Math.min(limit, maxPerRun)) break
      if (!a.url || seenUrls.has(a.url)) continue
      const nt = String(a.title || '').toLowerCase().replace(/[^a-z0-9\u0900-\u097F]/g, '')
      if (nt && seenTitles.has(nt)) continue
      seenUrls.add(a.url)
      seenTitles.add(nt)

      try {
        const { title, body } = await writeArticle(a, chain, appConfig, fixes, beats.rules, log)
        const beat = detectBeat(title + ' ' + a.description, beats.rules)
        const words = body.split(/\s+/).filter(Boolean).length
        const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
        const row = {
          id, title, beat, agent_id: beats.agents[beat] || Object.values(beats.agents)[0] || null,
          stage: 5, priority: 2, words, minutes: Math.max(1, Math.round(words / 220)),
          source: a.source, url: a.url, description: a.description.slice(0, 400), body,
          published_at: new Date().toISOString()
        }
        await dbFetch(db, 'stories', { method: 'POST', body: row, prefer: 'return=minimal' })
        try {
          await dbFetch(db, 'activity_feed', {
            method: 'POST',
            body: {
              agent_id: row.agent_id,
              text: renderPrompt(required(config, 'pipeline.activityText'), { title }),
              tag: required(config, 'pipeline.activityTag')
            },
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
  const [runs, counts, feeds, chain] = await Promise.all([
    dbFetch(db, 'pipeline_runs', {
      query: '?select=ran_at,fetched,published,errors,status,detail&order=ran_at.desc&limit=10'
    }),
    dbFetch(db, 'stories', { query: '?select=stage&limit=2000' }),
    getFeeds(env), llmChain(env)
  ])
  return {
    ok: true,
    serverPipeline: true,
    feeds: feeds.length,
    llm: chain.map(c => c.provider),
    lastRun: runs?.[0] || null,
    runs: runs || [],
    publishedStories: (counts || []).filter(s => s.stage === 5).length
  }
}
