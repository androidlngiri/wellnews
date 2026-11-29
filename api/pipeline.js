// WellNews — 24/7 autonomous pipeline (Vercel serverless)
// GitHub Actions बाट हर १५ मिनेटमा POST /api/pipeline कल हुन्छ।
import { runPipeline, pipelineStatus } from '../pipeline-core.js'

async function authorised(req, env) {
  const secret = env.CRON_SECRET
  const header = req.headers?.authorization || req.headers?.Authorization || ''
  const provided = String(header).replace(/^Bearer\s+/i, '').trim()
    || String(req.headers?.['x-cron-secret'] || '').trim()
  if (!secret) return true // local / unprotected dev
  if (provided === secret) return true

  // लगइन गरेको एडमिनले पनि ड्यासबोर्डबाट म्यानुअल्ली चलाउन सक्छ
  if (provided.startsWith('eyJ')) {
    try {
      const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
      const anon = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
      if (!url || !anon) return false
      const r = await fetch(`${url}/auth/v1/user`, {
        headers: { apikey: anon, authorization: `Bearer ${provided}` },
        signal: AbortSignal.timeout(8000)
      })
      return r.ok
    } catch { return false }
  }
  return false
}

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  const env = process.env

  // Status (read-only, public) — dashboard ले यो प्रयोग गर्छ
  if (req.method === 'GET') {
    try {
      return res.status(200).json(await pipelineStatus(env))
    } catch (e) {
      return res.status(200).json({ ok: false, serverPipeline: false, error: e.message })
    }
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'GET, POST only' })

  if (!(await authorised(req, env))) return res.status(401).json({ error: 'unauthorized' })

  let body = {}
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
  } catch (e) {
    return res.status(400).json({ error: 'bad json: ' + e.message })
  }
  const limit = Math.max(1, Math.min(4, Number(body.limit) || 2))

  const logs = []
  const result = await runPipeline({
    env, limit,
    log: msg => { logs.push(msg); console.log('[pipeline]', msg) }
  })

  return res.status(result.ok || result.published > 0 ? 200 : 502).json({
    ...result,
    logs: logs.slice(-20),
    at: new Date().toISOString()
  })
}

export const config = { maxDuration: 60 }
