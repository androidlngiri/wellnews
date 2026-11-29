// WellNews — अडियो बुलेटिन एन्डपोइن्ट (Vercel serverless)
// GET  /api/digest?kind=fatafat&limit=12  → सार्वजनिक सूची
// POST /api/digest { kind, force }        → cron/एडमिनद्वारा नयाँ बुलेटिन
import { generateDigest, listDigests } from '../digest-core.js'
import { authorised } from '../server-auth.js'

function queryParam(req, name, fallback = '') {
  if (req.query?.[name] != null) return String(req.query[name])
  try {
    const u = new URL(req.url || '', 'http://localhost')
    return u.searchParams.get(name) ?? fallback
  } catch { return fallback }
}

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  const env = process.env

  if (req.method === 'GET') {
    try {
      const kind = queryParam(req, 'kind', '') || null
      const limit = queryParam(req, 'limit', '12')
      const digests = await listDigests({ env, kind, limit })
      return res.status(200).json({ ok: true, digests, kind, at: new Date().toISOString() })
    } catch (e) {
      return res.status(200).json({ ok: false, digests: [], error: String(e.message || e).slice(0, 200) })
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

  const kind = ['fatafat', 'morning', 'evening'].includes(body.kind) ? body.kind : 'fatafat'
  const logs = []
  try {
    const result = await generateDigest({
      env, kind, force: body.force === true,
      log: msg => { logs.push(msg); console.log('[digest]', msg) }
    })
    return res.status(200).json({ ...result, logs: logs.slice(-12), at: new Date().toISOString() })
  } catch (e) {
    return res.status(502).json({
      ok: false, kind, error: String(e.message || e).slice(0, 300),
      logs: logs.slice(-12), at: new Date().toISOString()
    })
  }
}

export const config = { maxDuration: 60 }
