// WellNews — 24/7 autonomous pipeline (Vercel serverless)
// Supabase pg_cron बाट हर १५ मिनेटमा POST /api/pipeline कल हुन्छ।
import { runPipeline, pipelineStatus } from '../pipeline-core.js'
import { authorised } from '../server-auth.js'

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
