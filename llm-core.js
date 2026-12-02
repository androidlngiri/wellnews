/**
 * WellNews — साझा LLM रनटाइम (server-side)
 * प्रोभाइडर क्रम, मोडेल, temperature, retry र health सबै Supabase app_config.llm बाट।
 * Env मा केवल API कुञ्जीहरू मात्र पढिन्छन्।
 */
import { getConfigKey, required } from './server-config.js'

const health = new Map()

const isPermanent = msg => /limit|quota|credit|401|402|403|404|invalid api key|insufficient|not found/i.test(msg)

function markDead(cfg, reason) {
  const retry = cfg.retry || {}
  const ttl = isPermanent(reason)
    ? Number(retry.deadLongMs || 1_800_000)
    : Number(retry.deadShortMs || 300_000)
  health.set(cfg.provider, { until: Date.now() + ttl, reason })
}

function markAlive(provider) {
  health.delete(provider)
}

function isDead(provider) {
  const h = health.get(provider)
  if (!h) return false
  if (h.until <= Date.now()) { health.delete(provider); return false }
  return true
}

export async function loadLlm(env = process.env, use = 'app') {
  const cfg = await getConfigKey(env, 'llm')
  const source = use === 'pipeline' ? (cfg.pipeline || cfg) : cfg
  const creds = {
    openai: env.OPENAI_API_KEY,
    groq: env.GROQ_API_KEY,
    openrouter: env.OPENROUTER_API_KEY,
    gemini: env.GEMINI_API_KEY || env.GOOGLE_API_KEY,
    ollama: env.OLLAMA_URL
  }
  const order = Array.isArray(source.order) && source.order.length
    ? source.order
    : (Array.isArray(cfg.order) ? cfg.order : required(cfg, 'order'))
  const models = source.models || cfg.models || required(cfg, 'models')
  const retry = cfg.retry || {}
  const defaults = cfg.defaults || {}
  const timeoutMs = Number(required(cfg, 'timeoutMs'))

  const chain = order
    .filter(p => creds[p] && models[p])
    .map(p => ({
      provider: p,
      key: creds[p],
      model: models[p],
      temperature: Number(source.temperature ?? required(cfg, 'defaults.temperature', 'defaults.temperature')),
      maxTokens: Number(source.maxTokens ?? required(cfg, 'defaults.maxTokens', 'defaults.maxTokens')),
      timeoutMs,
      retry,
      referer: cfg.referer,
      title: cfg.title
    }))
    .filter(c => Number.isFinite(c.temperature) && Number.isFinite(c.maxTokens) && Number.isFinite(c.timeoutMs))
    .sort((a, b) => Number(isDead(a.provider)) - Number(isDead(b.provider)))

  return { cfg, chain }
}

export async function llmChain(env = process.env) {
  return (await loadLlm(env, 'app')).chain
}

/** 24/7 पाइपलाइनले app_config.llm.pipeline प्रयोग गर्छ */
export async function pipelineLlmChain(env = process.env) {
  return (await loadLlm(env, 'pipeline')).chain
}

async function callWithRetry(fn, retry = {}) {
  let lastErr
  const maxRetries = Number(retry.maxRetries || 0)
  const baseDelay = Number(retry.baseDelayMs || 0)
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (e) {
      lastErr = e
      const msg = String(e.message || e)
      const retryable = /429|503|504|timeout|network|ENOTFOUND|ECONNRESET/i.test(msg)
      if (!retryable || attempt === maxRetries) break
      await new Promise(r => setTimeout(r, baseDelay * Math.pow(2, attempt)))
    }
  }
  throw lastErr
}

async function callProvider(cfg, system, prompt, temperature, maxTokens) {
  const signal = AbortSignal.timeout(cfg.timeoutMs)

  if (cfg.provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent?key=${cfg.key}`
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature,
          maxOutputTokens: maxTokens,
          // Gemini 3.x मा सोचाइले टोकन खर्च गरेर लेख काटिने समस्या रोक्न
          ...(/^gemini-3/i.test(cfg.model) ? { thinkingConfig: { thinkingBudget: 0 } } : {})
        }
      })
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.error?.message || `gemini ${r.status}`)
    const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('')
    if (!text.trim()) throw new Error('gemini: खाली उत्तर')
    return text
  }

  if (cfg.provider === 'ollama') {
    const r = await fetch(`${String(cfg.key).replace(/\/$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal,
      body: JSON.stringify({
        model: cfg.model,
        stream: false,
        messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }]
      })
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.error || `ollama ${r.status}`)
    const text = j.message?.content || ''
    if (!text.trim()) throw new Error('ollama: खाली उत्तर')
    return text
  }

  const base = {
    openai: 'https://api.openai.com/v1',
    groq: 'https://api.groq.com/openai/v1',
    openrouter: 'https://openrouter.ai/api/v1'
  }[cfg.provider]
  if (!base) throw new Error(`अज्ञात प्रोभाइडर: ${cfg.provider}`)

  const headers = { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` }
  if (cfg.provider === 'openrouter') {
    if (cfg.referer) headers['HTTP-Referer'] = cfg.referer
    if (cfg.title) headers['X-Title'] = cfg.title
  }
  const r = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model: cfg.model,
      temperature,
      max_tokens: maxTokens,
      messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }]
    })
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error?.message || `${cfg.provider} ${r.status}`)
  const text = j.choices?.[0]?.message?.content || ''
  if (!text.trim()) throw new Error(`${cfg.provider}: खाली उत्तर`)
  return text
}

export async function callChain(chain, system, prompt, temperature, maxTokens, log = () => {}) {
  let lastErr
  for (const cfg of chain) {
    try {
      const text = await callWithRetry(
        () => callProvider(cfg, system, prompt,
          Number.isFinite(temperature) ? temperature : cfg.temperature,
          Number.isFinite(maxTokens) ? maxTokens : cfg.maxTokens),
        cfg.retry
      )
      markAlive(cfg.provider)
      log(`LLM: ${cfg.provider}/${cfg.model}`)
      return { text, provider: cfg.provider, model: cfg.model }
    } catch (e) {
      lastErr = e
      markDead(cfg, e.message)
      log(`LLM ${cfg.provider} असफल: ${String(e.message).slice(0, 100)}`)
    }
  }
  throw lastErr || new Error('LLM chain empty')
}

/** /api/llm को लागि सरल इन्ट्री — क्रम/मोडेल DB बाटै */
export async function callLlm({ system = '', prompt = '', temperature, maxTokens }, env = process.env) {
  const { cfg, chain } = await loadLlm(env, 'app')
  if (!chain.length) throw new Error('LLM key सेट गरिएको छैन')
  const finite = v => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))
  const temp = finite(temperature) ? Number(temperature) : Number(required(cfg, 'defaults.temperature'))
  const tokens = finite(maxTokens) ? Number(maxTokens) : Number(required(cfg, 'defaults.maxTokens'))
  return callChain(chain, system, prompt, temp, tokens)
}
