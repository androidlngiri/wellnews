// WellNews — एकल समाचार फोटोसहित फेसबुकमा पोस्ट (cron/एडमिन मात्र)
// POST /api/social-story { force?: boolean } → पछिल्लो उपयुक्त समाचार छानी फोटो पोस्ट गर्छ
import { authorised } from '../server-auth.js'
import { pickStorySocial, processSocialQueue } from '../social-core.js'

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  const env = process.env
  if (!(await authorised(req, env))) return res.status(401).json({ ok: false, error: 'unauthorised' })
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST मात्र' })

  let body = {}
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
  } catch {
    return res.status(400).json({ ok: false, error: 'bad json' })
  }

  const logs = []
  const log = msg => logs.push(String(msg).slice(0, 180))
  const force = body.force === true

  try {
    const queue = await pickStorySocial({ env, force, log })
    let result = null
    if (queue.ok) {
      result = await processSocialQueue({ env, limit: 1, force, log })
    }
    return res.status(200).json({ ok: true, queue, result, logs, at: new Date().toISOString() })
  } catch (e) {
    return res.status(502).json({ ok: false, error: String(e.message || e).slice(0, 300), logs })
  }
}

export const config = { maxDuration: 60 }
