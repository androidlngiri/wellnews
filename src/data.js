/* WellNews — डेटा लेयर
   सबै डेटा Supabase बाट लोड हुन्छ। स्रोत कोडमा कुनै सिड/डेमो डेटा छैन।
   डेटाबेस खाली भने खाली अवस्था (empty state) देखाइन्छ — जाली डेटा कहिल्यै देखाइँदैन। */

import { supabase, hasSupabase } from './supabase.js'

/* ---------- खाली कन्टेनरहरू (loadData() ले भर्छ) ---------- */
export const DEPTS = []
export const AGENTS = []
export const STAGES = []
export const STORIES = []
export const FEED = []
export const DESKS = []
export const REVENUE = []
export const TREND = []
export const BOARD = []
export const BREAKING = []
export const EXPENSES = []
export const FEEDS = []
export const CATEGORIES = []
export const SOURCE_COLORS = {}
export const BEAT_RULES = []
export const BEAT_AGENT = {}
export const CONFIG = {}
export const SITE = {}
export const DIGEST_LABELS = {}
export const TTS_CONFIG = {}
export const LEGAL = {}
export const CHARTS = { views: 0, unique: 0 }
export let FRONT = null

export const byId = {}
export const deptById = {}

function rebuildMaps() {
  for (const k of Object.keys(byId)) delete byId[k]
  for (const k of Object.keys(deptById)) delete deptById[k]
  for (const a of AGENTS) byId[a.id] = a
  for (const d of DEPTS) deptById[d.id] = d
}

/* ---------- Supabase बाट सबै डेटा ---------- */
async function fetchTable(table) {
  if (!hasSupabase) return []
  const { data, error } = await supabase.from(table).select('*')
  if (error) { console.warn(`WellNews: ${table} load failed:`, error.message); return [] }
  return data || []
}

const byDateDesc = (a, b, key) => String(b[key] || '').localeCompare(String(a[key] || ''))

/** सार्वजनिक कन्फिग मात्र ल्याउँछ — encrypted Facebook token record ब्राउजरमा पठाइँदैन। */
async function fetchConfig() {
  if (!hasSupabase) return []
  const { data, error } = await supabase.from('app_config')
    .select('*').neq('key', 'facebookOauthTokens')
  if (error) { console.warn('WellNews: app_config load failed:', error.message); return [] }
  return data || []
}

export async function loadData() {
  if (!hasSupabase) {
    console.warn('WellNews: Supabase configured छैन — खाली डेटामा चलिरहेको छ')
    return
  }

  const [
    stories, feed, board, breaking, desks, revenue, agents, depts,
    dbFeeds, categories, colors, rules, agentMap, trend, expenses, fronts, configs
  ] = await Promise.all([
    fetchTable('stories'), fetchTable('activity_feed'), fetchTable('board_meetings'),
    fetchTable('breaking_news'), fetchTable('desks'), fetchTable('revenue_sources'),
    fetchTable('agents'), fetchTable('departments'), fetchTable('feeds'),
    fetchTable('categories'), fetchTable('source_colors'), fetchTable('beat_rules'),
    fetchTable('beat_agents'), fetchTable('trend_months'), fetchTable('expenses'),
    fetchTable('front_page'), fetchConfig()
  ])

  STORIES.length = 0
  for (const s of [...stories].sort((a, b) => byDateDesc(a, b, 'created_at'))) {
    STORIES.push({
      id: s.id, t: s.title, b: s.beat, a: s.agent_id, st: s.stage,
      p: s.priority || 2, w: s.words || 0, m: s.minutes || 0,
      src: s.source, url: s.url, desc: s.description, body: s.body,
      pub: s.published_at || s.created_at
    })
  }

  FEED.length = 0
  for (const f of [...feed].sort((a, b) => byDateDesc(a, b, 'created_at')).slice(0, 50)) {
    FEED.push({ a: f.agent_id, t: f.text, tag: f.tag })
  }

  BOARD.length = 0
  for (const b of [...board].sort((a, b) => byDateDesc(a, b, 'meeting_date'))) {
    BOARD.push({ t: b.meeting_date, p: b.title, by: b.meeting_type })
  }

  BREAKING.length = 0
  for (const b of [...breaking].sort((a, b) => byDateDesc(a, b, 'created_at')).slice(0, 10)) BREAKING.push(b.text)

  DESKS.length = 0
  for (const d of desks) DESKS.push({ name: d.name, head: d.head, color: d.color, done: d.done, target: d.target, top: d.top_story })

  REVENUE.length = 0
  for (const r of revenue) REVENUE.push({ name: r.name, pct: r.pct, c: r.color })

  AGENTS.length = 0
  for (const a of agents) {
    AGENTS.push({
      id: a.id, name: a.name, role: a.role, dept: a.dept, tier: a.tier, to: a.manager_id,
      model: a.model, auto: a.auto_level, st: a.status, salary: a.salary,
      task: a.task, charter: a.charter, tools: a.tools || [],
      kpi: { l: a.kpi_label, v: a.kpi_value }
    })
  }

  DEPTS.length = 0
  for (const d of depts) DEPTS.push({ id: d.id, name: d.name, color: d.color, head: d.head, mission: d.mission })
  rebuildMaps()

  FEEDS.length = 0
  for (const f of dbFeeds) if (f.active !== false) FEEDS.push({ id: f.id, name: f.name, url: f.url, lang: f.lang })

  CATEGORIES.length = 0
  for (const c of categories) CATEGORIES.push({ id: c.id, label: c.label })

  for (const k of Object.keys(SOURCE_COLORS)) delete SOURCE_COLORS[k]
  for (const c of colors) SOURCE_COLORS[c.id] = c.color

  BEAT_RULES.length = 0
  for (const r of rules) BEAT_RULES.push([r.beat, r.keywords || []])

  for (const k of Object.keys(BEAT_AGENT)) delete BEAT_AGENT[k]
  for (const r of agentMap) BEAT_AGENT[r.beat] = r.agent_id

  TREND.length = 0
  for (const t of [...trend].sort((a, b) => String(a.month_date || '').localeCompare(String(b.month_date || '')))) {
    TREND.push({ label: t.label, value: t.value })
  }

  EXPENSES.length = 0
  for (const e of [...expenses].sort((a, b) => byDateDesc(a, b, 'occurred_at'))) {
    EXPENSES.push({ at: e.occurred_at, label: e.label, amount: e.amount, by: e.by_name })
  }

  const activeFront = fronts.find(f => f.active)
  FRONT = activeFront ? {
    date: activeFront.date_label, kicker: activeFront.kicker, head: activeFront.head,
    deck: activeFront.deck, teasers: activeFront.teasers || []
  } : null

  for (const k of Object.keys(CONFIG)) delete CONFIG[k]
  for (const c of configs) CONFIG[c.key] = c.value

  STAGES.length = 0
  for (const s of (CONFIG.stages || [])) STAGES.push(s)
  Object.assign(SITE, CONFIG.site || {})
  Object.assign(DIGEST_LABELS, CONFIG.digestLabels || {})
  Object.assign(TTS_CONFIG, CONFIG.tts || {})
  for (const k of Object.keys(LEGAL)) delete LEGAL[k]
  Object.assign(LEGAL, CONFIG.legal || {})
  Object.assign(CHARTS, CONFIG.charts || {})

  console.log('WellNews: Supabase बाट डेटा लोड भयो')
}

/* ---------- लेखन सहायक ---------- */
export async function saveStory(story) {
  if (!hasSupabase) return story
  const row = {
    id: story.id, title: story.t, beat: story.b, agent_id: story.a || null, stage: story.st,
    priority: story.p, words: story.w, minutes: story.m, source: story.src,
    url: story.url, description: story.desc, body: story.body
  }
  const { error } = await supabase.from('stories').upsert(row)
  if (error) console.warn('saveStory failed:', error.message)
  return story
}

export async function saveActivity(agentId, text, tag) {
  if (!hasSupabase) return
  try {
    const { error } = await supabase.from('activity_feed').insert({ agent_id: agentId, text, tag })
    if (error) console.warn('saveActivity failed:', error.message)
  } catch (e) {
    console.warn('saveActivity failed:', e.message)
  }
}

/* ---------- App state (सबै state DB मा; कुनै localStorage छैन) ----------
   app_state मा anon पहुँच नभए पनि साइट चलिरहनुपर्छ —
   read मा fallback फिर्ता गर्ने, write मा चेतावनी मात्र देखाउने। */
export async function getAppState(key, fallback = null) {
  if (!hasSupabase) return fallback
  try {
    const { data, error } = await supabase.from('app_state').select('value').eq('key', key).maybeSingle()
    if (error) { console.warn(`getAppState(${key}) failed:`, error.message); return fallback }
    return data && data.value !== null && data.value !== undefined ? data.value : fallback
  } catch (e) {
    console.warn(`getAppState(${key}) failed:`, e.message)
    return fallback
  }
}

export async function setAppState(key, value) {
  if (!hasSupabase) return false
  try {
    const { error } = await supabase.from('app_state')
      .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    if (error) { console.warn(`setAppState(${key}) failed:`, error.message); return false }
    return true
  } catch (e) {
    console.warn(`setAppState(${key}) failed:`, e.message)
    return false
  }
}

/** Newsletter subscribe — duplicate इमेललाई सफलता मान्छ */
export async function subscribeNewsletter(email) {
  if (!hasSupabase) return false
  try {
    const { error } = await supabase.from('newsletter_subscribers').insert({ email: String(email || '').trim() })
    if (!error) return true
    if (error.code === '23505' || /duplicate|unique/i.test(error.message || '')) return true
    console.warn('subscribeNewsletter failed:', error.message)
    return false
  } catch (e) {
    console.warn('subscribeNewsletter failed:', e.message)
    return false
  }
}

export async function saveBreaking(text) {
  if (!hasSupabase) return
  await supabase.from('breaking_news').insert({ text })
}

/* Combined export (backward compatible) */
export const WN = {
  DEPTS, AGENTS, STAGES, STORIES, FEED, DESKS, REVENUE, TREND, BOARD, BREAKING, EXPENSES,
  FEEDS, CATEGORIES, SOURCE_COLORS, BEAT_RULES, BEAT_AGENT, CONFIG, SITE, DIGEST_LABELS,
  TTS_CONFIG, CHARTS, byId, deptById, loadData, saveStory, saveActivity, saveBreaking,
  getAppState, setAppState, subscribeNewsletter,
  createStory, advanceStory, updateStory, detectBeat,
  get FRONT() { return FRONT }
}

/* ------------------------------------------------------------------
   लाइभ स्टोरी स्टोर — RSS बाट आएका आइडिया यहीँ थपिन्छन्
   ------------------------------------------------------------------ */

export const bus = new EventTarget()

export function detectBeat(text = '') {
  const t = String(text)
  const lower = t.toLowerCase()
  for (const [beat, words] of BEAT_RULES) {
    if (words.some(w => /^[a-z ]+$/.test(w) ? lower.includes(w) : t.includes(w))) return beat
  }
  return BEAT_RULES[0]?.[0] || ''
}

let seq = 0

export function createStory({ title, description = '', sourceName = '', url = '', beat, agentId } = {}) {
  if (!title) return null
  if (url && STORIES.some(s => s.url === url)) return null

  const b = beat || detectBeat(title + ' ' + description)
  const id = `x${Date.now().toString(36)}${(seq++).toString(36)}`

  const story = {
    id,
    t: String(title).trim(),
    b,
    a: agentId || BEAT_AGENT[b] || AGENTS[0]?.id || null,
    st: 0,
    p: 2,
    w: 0,
    m: 0,
    src: sourceName,
    url,
    desc: String(description || '').slice(0, 400)
  }

  STORIES.unshift(story)
  bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'created', story } }))
  saveStory(story)
  return story
}

export function advanceStory(id) {
  const s = STORIES.find(x => x.id === id)
  if (!s || s.st >= 5) return null
  s.st += 1
  if (s.st === 3 && !s.w) s.w = 420
  bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'moved', story: s } }))
  saveStory(s)
  return s
}

export function updateStory(id, patch = {}) {
  const s = STORIES.find(x => x.id === id)
  if (!s) return null
  Object.assign(s, patch)
  bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'updated', story: s } }))
  saveStory(s)
  return s
}
