/**
 * WellNews — server-side configuration
 * सबै कन्फिग/स्रोत/प्रम्प्ट Supabase app_config + feeds बाट लोड हुन्छ।
 * Env मा केवल गोप्य कुञ्जीहरू मात्र रहन्छन्।
 */
import { dbConfig, dbFetch } from './server-db.js'

export { dbConfig, dbFetch }

let cache = { at: 0, value: null }
const TTL = 5 * 60_000

/** @returns {{config:Record<string,any>, feeds:Array<{id:string,name:string,url:string,lang:string}>}} */
export async function loadServerConfig(env = process.env, { force = false } = {}) {
  if (!force && cache.value && Date.now() - cache.at < TTL) return cache.value
  const db = dbConfig(env)
  const [configs, feeds] = await Promise.all([
    dbFetch(db, 'app_config', { query: '?select=key,value' }),
    dbFetch(db, 'feeds', { query: '?select=id,name,url,lang,active&active=eq.true' })
  ])
  const config = {}
  for (const row of configs || []) config[row.key] = row.value
  cache = {
    at: Date.now(),
    value: { config, feeds: feeds || [] }
  }
  return cache.value
}

export function clearServerConfigCache() {
  cache = { at: 0, value: null }
}

/** app_config सम्पूर्ण रूट अपग्रेड — डटेड कुञ्जी required() बाट हल गर्न */
export async function loadFullConfig(env = process.env, options = {}) {
  return (await loadServerConfig(env, options)).config
}

export async function getConfigKey(env, key) {
  const { config } = await loadServerConfig(env)
  if (config[key] === undefined) throw new Error(`app_config.${key} उपलब्ध छैन`)
  return config[key]
}

export async function getFeeds(env) {
  const { feeds } = await loadServerConfig(env)
  if (!feeds.length) throw new Error('Supabase feeds खाली छ — RSS स्रोत उपलब्ध छैन')
  return feeds
}

/** बिट वर्गीकरण नियम र बिट→एजेन्ट नक्सा */
export async function getBeatConfig(env) {
  const db = dbConfig(env)
  const [rules, agents] = await Promise.all([
    dbFetch(db, 'beat_rules', { query: '?select=beat,keywords' }),
    dbFetch(db, 'beat_agents', { query: '?select=beat,agent_id' })
  ])
  if (!rules?.length) throw new Error('Supabase beat_rules खाली छ')
  return {
    rules: rules.map(r => [r.beat, r.keywords || []]),
    agents: Object.fromEntries((agents || []).map(r => [r.beat, r.agent_id]))
  }
}

/** app_config.nepaliNewsStyle लाई system prompt मा जोड्छ — सबै एजेन्ट एउटै भाषा निर्देशिका मानून् */
export function withNepaliStyle(config, system) {
  const style = typeof config?.nepaliNewsStyle === 'string' ? config.nepaliNewsStyle.trim() : ''
  const base = String(system || '').trim()
  if (!style) return base
  return `${base}\n\n${style}`
}

export function required(config, key, path = '') {
  // डटेड कुञ्जी (जस्तै 'digest.intro.evening') लाई पनि path बिना हल गर्छ।
  // path दिइएको भने पुरानो (उप-object) रूटलाई fallback को रूपमा राख्छ।
  for (const route of [key, path].filter(Boolean)) {
    const value = route.split('.').reduce((o, k) => o?.[k], config)
    if (value !== undefined && value !== null && value !== '') return value
  }
  throw new Error(`config ${path || key} हराइरहेको छ`)
}
