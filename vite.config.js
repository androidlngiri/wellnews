import { defineConfig, loadEnv } from 'vite'
import { runPipeline, pipelineStatus } from './pipeline-core.js'
import { generateDigest, listDigests } from './digest-core.js'
import { processSocialQueue, socialStatus } from './social-core.js'
import { authorised } from './server-auth.js'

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
  groq: 'openai/gpt-oss-120b',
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

function ttsProxy(env) {
  const GEMINI_VOICES = { female: 'Sulafat', male: 'Charon' }
  const EDGE_VOICES = { female: 'ne-NP-HemkalaNeural', male: 'ne-NP-SagarNeural' }
  const STYLES = {
    anchor: 'calm, confident, warm and natural Nepali news anchor, expressive but measured, short natural pauses',
    excited: 'enthusiastic, energetic and joyful news reader, excited inflection, lively pacing, natural pauses',
    serious: 'solemn, serious and respectful news reader, slow thoughtful pacing, gentle emphasis on key facts'
  }
  const cache = new Map()
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const keyOf = s => { let h = 0; for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0; return String(h) }

  function addPauses(text, mood) {
    let out = String(text).replace(/\s+/g, ' ').replace(/\s+।\s*/g, '। <short pause> ').trim().slice(0, 3500)
    if (mood === 'serious') out = out.replace(/। <short pause>/g, '। <long pause>')
    return out.replace(/\s*(<short pause>|<long pause>)\s*$/, '')
  }

  async function gemini(text, voice, mood, key) {
    const payload = {
      model: 'gemini-3.8-flash-tts',
      input: [{ type: 'user_input', content: [{ type: 'text', text: addPauses(text, mood), annotations: [{ type: 'speech_metadata', style: STYLES[mood] || STYLES.anchor }] }] }],
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice: GEMINI_VOICES[voice] || 'Sulafat' }] }
    }
    for (let i = 0; i < 3; i++) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/interactions?key=${key}`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(payload)
      })
      if (r.ok) {
        const d = await r.json()
        let b64 = d.output_audio?.data
        if (!b64) for (const st of d.steps || []) for (const c of st.content || []) if (c.type === 'audio' && c.data) b64 = c.data
        if (!b64) throw new Error('empty audio')
        return { buf: Buffer.from(b64, 'base64'), mime: 'audio/wav', engine: 'gemini-3.8-tts' }
      }
      const raw = await r.text()
      if (r.status === 429 || r.status >= 500) {
        const m = raw.match(/retry in (\d+)s/i)
        await sleep(m ? (Number(m[1]) + 1) * 1000 : 2000 * (i + 1))
        continue
      }
      throw new Error(`gemini ${r.status}`)
    }
    throw new Error('gemini unavailable')
  }

  return {
    name: 'wn-tts-proxy',
    configureServer(server) {
      server.middlewares.use('/api/tts', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end(JSON.stringify({ error: 'POST only' }))
        }
        let raw = ''
        req.on('data', c => { raw += c })
        req.on('end', async () => {
          try {
            const body = JSON.parse(raw || '{}')
            const text = String(body.text || '').replace(/\s+/g, ' ').trim().slice(0, 3500)
            if (!text) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'text required' })) }
            const voice = body.voice === 'male' ? 'male' : 'female'
            const mood = STYLES[body.mood] ? body.mood : 'anchor'
            const key = keyOf(text + voice + mood)
            const hit = cache.get(key)
            if (hit) {
              res.setHeader('content-type', hit.mime)
              res.setHeader('X-TTS-Engine', hit.engine + '-cache')
              return res.end(hit.buf)
            }
            let result
            const apiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY
            if (apiKey) { try { result = await gemini(text, voice, mood, apiKey) } catch (e) { console.warn('[tts] gemini failed:', e.message) } }
            if (!result) {
              const mod = await import('msedge-tts')
              const { MsEdgeTTS, OUTPUT_FORMAT } = mod.default || mod
              const tts = new MsEdgeTTS()
              await tts.setMetadata(EDGE_VOICES[voice], OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3)
              const { audioStream } = tts.toStream(text)
              const chunks = []
              await new Promise((resolve, reject) => {
                audioStream.on('data', c => chunks.push(Buffer.from(c)))
                audioStream.on('end', resolve)
                audioStream.on('error', reject)
              })
              try { tts.close() } catch { /* ignore */ }
              result = { buf: Buffer.concat(chunks), mime: 'audio/mpeg', engine: 'edge-neural' }
            }
            cache.set(key, result)
            res.setHeader('content-type', result.mime)
            res.setHeader('X-TTS-Engine', result.engine)
            res.end(result.buf)
          } catch (e) {
            res.statusCode = 502
            res.end(JSON.stringify({ error: e.message }))
          }
        })
      })
    }
  }
}

/* ---------------- autonomous pipeline (dev mirror of /api/pipeline) ---------------- */
function pipelineProxy(env) {
  return {
    name: 'wn-pipeline-proxy',
    configureServer(server) {
      server.middlewares.use('/api/pipeline', async (req, res) => {
        res.setHeader('content-type', 'application/json; charset=utf-8')

        if (req.method === 'GET') {
          try { return res.end(JSON.stringify(await pipelineStatus(env))) }
          catch (e) { return res.end(JSON.stringify({ ok: false, serverPipeline: false, error: e.message })) }
        }
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end(JSON.stringify({ error: 'GET, POST only' }))
        }

        const allowed = await authorised(req, env)
        if (!allowed) {
          res.statusCode = 401
          return res.end(JSON.stringify({ error: 'unauthorized' }))
        }

        let body = {}
        try { body = JSON.parse(await readBody(req) || '{}') } catch { /* ignore */ }
        const limit = Math.max(1, Math.min(4, Number(body.limit) || 2))
        const logs = []
        const result = await runPipeline({
          env, limit,
          log: m => { logs.push(m); console.log('[pipeline]', m) }
        })
        res.statusCode = (result.ok || result.published > 0) ? 200 : 502
        return res.end(JSON.stringify({ ...result, logs: logs.slice(-20), at: new Date().toISOString() }))
      })
    }
  }
}

/* ---------------- अडियो बुलेटिन (dev mirror of /api/digest) ---------------- */
function digestProxy(env) {
  return {
    name: 'wn-digest-proxy',
    configureServer(server) {
      server.middlewares.use('/api/digest', async (req, res) => {
        res.setHeader('content-type', 'application/json; charset=utf-8')
        const u = new URL(req.url || '/', 'http://localhost')

        if (req.method === 'GET') {
          try {
            const kind = u.searchParams.get('kind') || null
            const digests = await listDigests({ env, kind, limit: u.searchParams.get('limit') || 12 })
            return res.end(JSON.stringify({ ok: true, digests, kind, at: new Date().toISOString() }))
          } catch (e) {
            return res.end(JSON.stringify({ ok: false, digests: [], error: e.message }))
          }
        }
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end(JSON.stringify({ error: 'GET, POST only' }))
        }
        if (!(await authorised(req, env))) {
          res.statusCode = 401
          return res.end(JSON.stringify({ error: 'unauthorized' }))
        }

        let body = {}
        try { body = JSON.parse(await readBody(req) || '{}') } catch { /* ignore */ }
        const kind = ['fatafat', 'morning', 'evening'].includes(body.kind) ? body.kind : 'fatafat'
        const logs = []
        try {
          const result = await generateDigest({
            env, kind, force: body.force === true,
            log: m => { logs.push(m); console.log('[digest]', m) }
          })
          return res.end(JSON.stringify({ ...result, logs: logs.slice(-12), at: new Date().toISOString() }))
        } catch (e) {
          res.statusCode = 502
          return res.end(JSON.stringify({ ok: false, kind, error: e.message, logs, at: new Date().toISOString() }))
        }
      })
    }
  }
}

/* ---------------- Facebook queue (dev mirror of /api/social) ---------------- */
function socialProxy(env) {
  return {
    name: 'wn-social-proxy',
    configureServer(server) {
      server.middlewares.use('/api/social', async (req, res) => {
        res.setHeader('content-type', 'application/json; charset=utf-8')
        if (!(await authorised(req, env))) {
          res.statusCode = 401
          return res.end(JSON.stringify({ error: 'unauthorized' }))
        }
        if (req.method === 'GET') {
          try {
            return res.end(JSON.stringify({ ok: true, ...(await socialStatus({ env })), at: new Date().toISOString() }))
          } catch (e) {
            return res.end(JSON.stringify({ ok: false, error: e.message }))
          }
        }
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end(JSON.stringify({ error: 'GET, POST only' }))
        }
        let body = {}
        try { body = JSON.parse(await readBody(req) || '{}') } catch { /* ignore */ }
        const logs = []
        try {
          const result = await processSocialQueue({
            env, limit: body.limit || 1, log: m => { logs.push(m); console.log('[social]', m) }
          })
          return res.end(JSON.stringify({ ...result, logs: logs.slice(-12), at: new Date().toISOString() }))
        } catch (e) {
          res.statusCode = 502
          return res.end(JSON.stringify({ ok: false, error: e.message, logs, at: new Date().toISOString() }))
        }
      })
    }
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [rssProxy(), llmProxy(env), ttsProxy(env), pipelineProxy(env), digestProxy(env), socialProxy(env)],
    server: { port: 5173, strictPort: false },
    build: { outDir: 'dist', emptyOutDir: true }
  }
})
