// अस्थायी निदान endpoint — टोकनको वैधता/स्कोप मात्र फर्काउँछ, टोकन कहिल्यै देखाउँदैन।
import { authorised } from '../server-auth.js'

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  const env = process.env
  if (!(await authorised(req, env))) return res.status(401).json({ ok: false, error: 'unauthorised' })

  const out = {}
  for (const name of ['FB_PAGE_METADATA_TOKEN', 'FB_PAGE_ACCESS_TOKEN']) {
    const token = String(env[name] || '').trim()
    if (!token) { out[name] = { present: false }; continue }
    try {
      // पहिले सिधै टोकनले me जाँच — app-level debug_token सीमाबाट बच्न
      const r = await fetch(`https://graph.facebook.com/v27.0/me?fields=id,name&access_token=${encodeURIComponent(token)}`, { signal: AbortSignal.timeout(15000) })
      const j = await r.json()
      out[name] = {
        present: true,
        valid: Boolean(r.ok && j?.id),
        id: j?.id || null,
        name: j?.name || null,
        error: j?.error?.message || null
      }
    } catch (e) {
      out[name] = { present: true, error: String(e.message || e).slice(0, 120) }
    }
  }
  return res.status(200).json({ ok: true, pageId: env.FB_PAGE_ID || null, tokens: out })
}
