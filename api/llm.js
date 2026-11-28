// Vercel serverless function: LLM proxy (server-side keys)
const DEFAULT_MODELS = {
  openai: 'gpt-4o-mini',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'google/gemini-3.7-flash',
  gemini: 'gemini-3.7-flash',
  ollama: 'llama3.1'
}

const PROVIDER_ORDER = ['gemini', 'openai', 'groq', 'openrouter', 'ollama']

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
  return order.filter(p => creds[p]).map(p => ({
    provider: p,
    key: creds[p],
    model: (p === preferred && env.LLM_MODEL) || DEFAULT_MODELS[p] || ''
  }))
}

async function callLLM(cfg, system, prompt, temperature, maxTokens) {
  const temp = (typeof temperature === 'number') ? temperature : 0.75
  const maxTok = (typeof maxTokens === 'number') ? maxTokens : 1600
  const model = cfg.model
  const signal = AbortSignal.timeout(30000)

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
    if (!text.trim()) throw new Error('gemini: empty')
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
    if (!text.trim()) throw new Error('ollama: empty')
    return text
  }

  const base = {
    openai: 'https://api.openai.com/v1',
    groq: 'https://api.groq.com/openai/v1',
    openrouter: 'https://openrouter.ai/api/v1'
  }[cfg.provider]

  const headers = { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` }
  if (cfg.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://wellnews.example.com'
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
      messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }]
    })
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error?.message || `${cfg.provider} ${r.status}`)
  const text = j.choices?.[0]?.message?.content || ''
  if (!text.trim()) throw new Error(`${cfg.provider}: empty`)
  return text
}

export default async function handler(req, res) {
  const env = process.env
  const chain = providerChain(env)

  res.setHeader('content-type', 'application/json')

  // status check
  if (req.method === 'GET') {
    return res.status(200).json({
      ready: chain.length > 0,
      provider: chain[0]?.provider || null,
      model: chain[0]?.model || null,
      chain: chain.map(c => c.provider)
    })
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST only' })
  }

  if (!chain.length) {
    return res.status(503).json({ error: 'LLM key सेट गरिएको छैन' })
  }

  let body = {}
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {})
  } catch (e) {
    return res.status(400).json({ error: 'bad json: ' + e.message })
  }

  const errors = []
  for (const cfg of chain) {
    try {
      const text = await callLLM(cfg, body.system || '', body.prompt || '', body.temperature, body.maxTokens)
      return res.status(200).json({ text, provider: cfg.provider, model: cfg.model })
    } catch (e) {
      errors.push(`${cfg.provider}/${cfg.model}: ${e.message}`)
    }
  }

  return res.status(502).json({ error: errors.join(' · '), tried: chain.map(c => c.provider) })
}