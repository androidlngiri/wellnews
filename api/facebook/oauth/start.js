// WellNews — Facebook OAuth सुरु (admin मात्र)
// लगइन गरेको एडमिनले यो endpoint बाट Meta को authorization URL ल्याउँछ।
import { authorised } from '../../../server-auth.js'
import { authorizeUrl, createState, oauthSettings } from '../../../server-facebook-oauth.js'

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  const env = process.env
  if (!(await authorised(req, env))) return res.status(401).json({ ok: false, error: 'unauthorised' })
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ ok: false, error: 'GET वा POST मात्र' })
  }
  try {
    const settings = await oauthSettings(env)
    const state = createState(settings.appSecret, settings.redirectUri)
    return res.status(200).json({
      ok: true,
      url: authorizeUrl(settings, state),
      appId: settings.appId,
      redirectUri: settings.redirectUri,
      scopes: settings.scopes
    })
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 240) })
  }
}
