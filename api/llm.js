// Vercel serverless function: LLM proxy (server-side keys, DB-ड्रिभन चेन)
import { loadLlm, callLlm } from '../llm-core.js'
import { required } from '../server-config.js'

export default async function handler(req, res) {
  const env = process.env
  res.setHeader('content-type', 'application/json')

  let cfg, chain
  try {
    ({ cfg, chain } = await loadLlm(env, 'app'))
  } catch (e) {
    return res.status(503).json({ error: `LLM config unavailable: ${String(e.message || e).slice(0, 200)}` })
  }

  if (req.method === 'GET') {
    return res.status(200).json({
      ready: chain.length > 0,
      provider: chain[0]?.provider || null,
      model: chain[0]?.model || null,
      chain: chain.map(c => c.provider)
    })
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  if (!chain.length) return res.status(503).json({ error: 'LLM key सेट गरिएको छैन' })

  let body = {}
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {})
  } catch (e) {
    return res.status(400).json({ error: 'bad json: ' + e.message })
  }

  const has = v => v !== undefined && v !== null && v !== ''
  const temperature = has(body.temperature) ? Number(body.temperature) : Number(required(cfg, 'defaults.temperature'))
  const maxTokens = has(body.maxTokens) ? Number(body.maxTokens) : Number(required(cfg, 'defaults.maxTokens'))
  if (!Number.isFinite(temperature) || !Number.isFinite(maxTokens)) {
    return res.status(400).json({ error: 'temperature/maxTokens मान्य हुनुपर्छ' })
  }

  try {
    const { text, provider, model } = await callLlm({
      system: body.system || '',
      prompt: body.prompt || '',
      temperature,
      maxTokens
    }, env)
    return res.status(200).json({ text, provider, model })
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e).slice(0, 300), tried: chain.map(c => c.provider) })
  }
}

export const config = { maxDuration: 60 }
