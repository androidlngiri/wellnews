// अस्थायी निदान endpoint — टोकनको वैधता/स्कोप मात्र फर्काउँछ, टोकन कहिल्यै देखाउँदैन।
import { authorised } from '../server-auth.js'

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  const env = process.env
  if (!(await authorised(req, env))) return res.status(401).json({ ok: false, error: 'unauthorised' })

  const appId = String(env.FB_APP_ID || '').trim()
  const secret = String(env.FB_APP_SECRET || '').trim()
  const appToken = appId && secret ? `${appId}|${secret}` : ''
  const out = {}
  for (const name of ['FB_PAGE_METADATA_TOKEN', 'FB_PAGE_ACCESS_TOKEN']) {
    const token = String(env[name] || '').trim()
    if (!token) { out[name] = { present: false }; continue }
    try {
      const r = await fetch(`https://graph.facebook.com/v27.0/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(appToken)}`, { signal: AbortSignal.timeout(15000) })
      const j = await r.json()
      out[name] = {
        present: true,
        valid: Boolean(j?.data?.is_valid),
        type: j?.data?.type || null,
        scopes: j?.data?.scopes || [],
        expiresAt: j?.data?.expires_at || null,
        profileId: j?.data?.profile_id || null,
        error: j?.error?.message || null
      }
    } catch (e) {
      out[name] = { present: true, error: String(e.message || e).slice(0, 120) }
    }
  }
  return res.status(200).json({ ok: true, pageId: env.FB_PAGE_ID || null, tokens: out })
}
