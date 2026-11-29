// WellNews — Facebook स्वतः प्रकाशन एन्डपोइन्ट
// GET  /api/social        → queue-status (cron/एडमिन मात्र)
// POST /api/social        → पेन्डिङ पोस्ट प्रक्रिया (cron/एडमिन मात्र; force=true ले शान्त समय bypass)
import { processSocialQueue, socialStatus } from '../social-core.js'
import { authorised } from '../server-auth.js'

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  const env = process.env

  if (!(await authorised(req, env))) return res.status(401).json({ error: 'unauthorized' })

  if (req.method === 'GET') {
    try {
      return res.status(200).json({ ok: true, ...(await socialStatus({ env })), at: new Date().toISOString() })
    } catch (e) {
      return res.status(502).json({ ok: false, error: String(e.message || e).slice(0, 200) })
    }
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'GET, POST only' })

  let body = {}
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
  } catch { /* ignore */ }

  const logs = []
  try {
    const result = await processSocialQueue({
      env,
      limit: body.limit || 1,
      force: body.force === true,
      log: m => { logs.push(m); console.log('[social]', m) }
    })
    return res.status(200).json({ ...result, logs: logs.slice(-12), at: new Date().toISOString() })
  } catch (e) {
    return res.status(502).json({
      ok: false, error: String(e.message || e).slice(0, 300), logs, at: new Date().toISOString()
    })
  }
}

export const config = { maxDuration: 60 }
