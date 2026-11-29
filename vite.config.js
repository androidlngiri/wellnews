import { defineConfig, loadEnv } from 'vite'

/** RSS allowlist */
const RSS_HOSTS = [
  'gorkhapatraonline.com',
  'annapurnapost.com',
  'onlinekhabar.com',
  'setopati.com',
  'ratopati.com',
  'khabarhub.com',
  'dainiknepal.com',
  'kathmandupost.com'
]

function rssProxy() {
  return {
    name: 'wn-rss-proxy',
    configureServer(server) {
      server.middlewares.use('/api/rss', async (req, res) => {
        try {
          const u = new URL(req.url, 'http://localhost')
          const target = u.searchParams.get('url')
          if (!target) { res.statusCode = 400; return res.end('missing ?url=') }

          let parsed
          try { parsed = new URL(target) } catch { res.statusCode = 400; return res.end('bad url') }
          if (!/^https?:$/.test(parsed.protocol)) { res.statusCode = 400; return res.end('bad protocol') }

          const host = parsed.hostname.replace(/^www\./, '')
          if (!RSS_HOSTS.some(h => host === h || host.endsWith('.' + h))) {
            res.statusCode = 403
            return res.end('host not allowed')
          }

          const upstream = await fetch(target, {
            headers: {
              'user-agent': 'Mozilla/5.0 (compatible; WellNewsBot/1.0)',
              accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*'
            },
            redirect: 'follow',
            signal: AbortSignal.timeout(9000)
          })

          const text = await upstream.text()
          res.setHeader('content-type', 'application/xml; charset=utf-8')
          res.setHeader('cache-control', 'public, max-age=300')
          res.statusCode = upstream.ok ? 200 : 502
          res.end(text)
        } catch (e) {
          res.statusCode = 502
          res.end('rss fetch failed: ' + e.message)
        }
      })
    }
  }
}

/* ---------------- LLM proxy ---------------- */

const DEFAULT_MODELS = {
  openai: 'gpt-4o-mini',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'google/gemini-3.7-flash',
  gemini: 'gemini-3.7-flash',
  ollama: 'llama3.1'
}

const PROVIDER_ORDER = ['groq', 'gemini', 'openrouter', 'openai', 'ollama']

/**
 * सबै उपलब्ध प्रोभाइडरको क्रमबद्ध सूची।
 * LLM_PROVIDER सेट भए त्यो पहिलो, बाँकी fallback।
 */
function providerChain(env) {
  const creds = {
    openai: env.OPENAI_API_KEY,
    groq: env.GROQ_API_KEY,
    openrouter: env.OPENROUTER_API_KEY,
    gemini: env.GEMINI_API_KEY || env.GOOGLE_API_KEY,
    ollama: env.OLLAMA_URL
  }

  const preferred = (env.LLM_PROVIDER || '').trim().toLowerCase()

  const order = preferred && creds[preferred]
    ? [preferred, ...PROVIDER_ORDER.filter(p => p !== preferred)]
    : PROVIDER_ORDER

  return order
    .filter(p => creds[p])
    .map(p => ({
      provider: p,
      key: creds[p],
      model: (p === preferred && env.LLM_MODEL) || DEFAULT_MODELS[p] || ''
    }))
    // स्वस्थ प्रोभाइडर पहिले, थकित (dead) पछि
    .sort((a, b) => Number(isDead(a.provider)) - Number(isDead(b.provider)))
}

const LLM_TIMEOUT = 40_000

// ---------- Retry wrapper with exponential backoff ----------
async function callWithRetry(fn, maxRetries = 2, baseDelay = 1200) {
  let lastErr
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (e) {
      lastErr = e
      const msg = String(e.message || e)
      const isRetryable = /429|503|504|timeout|network|ENOTFOUND|ECONNRESET/i.test(msg)
      if (!isRetryable || attempt === maxRetries) break
      await new Promise(r => setTimeout(r, baseDelay * Math.pow(2, attempt)))
    }
  }
  throw lastErr
}

/* काम नगर्ने प्रोभाइडरलाई केही समय पछाडि सार्ने */
const health = new Map() // provider -> { until: ts, reason: string }
const DEAD_SHORT = 5 * 60_000
const DEAD_LONG = 30 * 60_000

const isPermanent = msg => /limit|quota|credit|401|402|403|404|invalid api key|insufficient|not found/i.test(msg)

function markDead(provider, reason) {
  health.set(provider, {
    until: Date.now() + (isPermanent(reason) ? DEAD_LONG : DEAD_SHORT),
    reason
  })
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

// ---------- Safe wrapper: retries + auto-failover across providers ----------
async function callWithFailover(chain, system, prompt, temperature, maxTokens) {
  let lastErr
  for (const cfg of chain) {
    try {
      const text = await callWithRetry(() => callLLM(cfg, system, prompt, temperature, maxTokens))
      return { text, provider: cfg.provider, model: cfg.model }
    } catch (e) {
      lastErr = e
      // move to next provider automatically
      continue
    }
  }
  throw lastErr || new Error('All providers failed')
}

async function callLLM(cfg, system, prompt, temperature, maxTokens) {
  const temp = (typeof temperature === 'number') ? temperature : 0.75
  const maxTok = (typeof maxTokens === 'number') ? maxTokens : 3000
  const model = cfg.model
  const signal = AbortSignal.timeout(LLM_TIMEOUT)

  if (cfg.provider === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${cfg.key}`
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: temp, maxOutputTokens: maxTok }
      })
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j.error?.message || `gemini ${r.status}`)
    const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text).join('')
    if (!text.trim()) throw new Error('gemini: खाली उत्तर')
    return text
  }

  if (cfg.provider === 'ollama') {
    const r = await fetch(`${cfg.key.replace(/\/$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal,
      body: JSON.stringify({
        model,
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

  const headers = {
    'content-type': 'application/json',
    authorization: `Bearer ${cfg.key}`
  }
  if (cfg.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'http://localhost:5173'
    headers['X-Title'] = 'WellNews'
  }

  const r = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model,
      temperature: temp,
      max_tokens: maxTok,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt }
      ]
    })
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error?.message || `${cfg.provider} ${r.status}`)
  const text = j.choices?.[0]?.message?.content || ''
  if (!text.trim()) throw new Error(`${cfg.provider}: खाली उत्तर`)
  return text
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', c => {
      data += c
      if (data.length > 200_000) reject(new Error('body too large'))
    })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

function llmProxy(env) {
  return {
    name: 'wn-llm-proxy',
    configureServer(server) {
      server.middlewares.use('/api/llm', async (req, res) => {
        const chain = providerChain(env)
        res.setHeader('content-type', 'application/json')

        if (req.url === '/' || req.url === '' || req.url === '/status' || req.url?.startsWith('/status?') || req.url?.startsWith('/?')) {
          return res.end(JSON.stringify({
            ready: chain.length > 0,
            provider: chain[0]?.provider || null,
            model: chain[0]?.model || null,
            chain: chain.map(c => c.provider)
          }))
        }

        if (req.method !== 'POST') { res.statusCode = 405; return res.end(JSON.stringify({ error: 'POST only' })) }
        if (!chain.length) {
          res.statusCode = 503
          return res.end(JSON.stringify({ error: 'LLM key सेट गरिएको छैन' }))
        }

        let body
        try {
          body = JSON.parse(await readBody(req))
        } catch (e) {
          res.statusCode = 400
          return res.end(JSON.stringify({ error: 'bad json: ' + e.message }))
        }

        try {
          const { text, provider, model } = await callWithFailover(
            chain, body.system || '', body.prompt || '', body.temperature, body.maxTokens
          )
          markAlive(provider)
          return res.end(JSON.stringify({ text, provider, model }))
        } catch (e) {
          // mark all tried providers as dead
          chain.forEach(c => markDead(c.provider, e.message))
          res.statusCode = 502
          res.end(JSON.stringify({ error: e.message, tried: chain.map(c => c.provider) }))
        }
      })
    }
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [rssProxy(), llmProxy(env)],
    server: { port: 5173, strictPort: false },
    build: { outDir: 'dist', emptyOutDir: true }
  }
})
