// WellNews — Facebook OAuth callback (Meta ले ब्राउजरलाई यहाँ फर्काउँछ)
// देखिने सबै पाठ app_config.facebookOauth.callback बाट आउँछ।
import { getConfigKey } from '../../../server-config.js'
import {
  choosePage, escapeHtml, exchangeCode, fetchGrantedScopes, fetchPages,
  graphRequest, oauthSettings, tokenExpiresAt, verifyState, writeTokenRecord
} from '../../../server-facebook-oauth.js'

function page(title, message, backLabel, backUrl) {
  return `<!doctype html>
<html lang="ne"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d1117;color:#e6edf3;font-family:'Noto Sans Devanagari',system-ui,sans-serif}
.box{max-width:620px;margin:24px;padding:30px;border:1px solid #30363d;border-radius:16px;background:#161b22;line-height:1.7}
h1{font-size:22px;margin:0 0 12px}p{font-size:15px;color:#c3d1df;margin:0 0 20px}
a{display:inline-block;padding:10px 16px;border-radius:9px;background:#e0384a;color:#fff;text-decoration:none;font-weight:600}</style>
</head><body><div class="box"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>
<a href="${escapeHtml(backUrl)}">${escapeHtml(backLabel)}</a></div></body></html>`
}

export default async function handler(req, res) {
  res.setHeader('content-type', 'text/html; charset=utf-8')
  const env = process.env
  let settings
  let copy
  let site
  try {
    settings = await oauthSettings(env)
    copy = settings.callback || {}
    site = await getConfigKey(env, 'site')
  } catch (e) {
    res.status(500).send(page('Facebook OAuth', String(e.message || e).slice(0, 200), '/admin', '/admin'))
    return
  }
  const siteUrl = String(site?.siteUrl || '').replace(/\/$/, '')
  const backUrl = `${siteUrl}/admin`
  const title = String(copy.title || 'फेसबुक जडान')
  const fail = message => res.status(400).send(page(
    title, message || String(copy.error || 'जडान पूरा गर्न सकिएन।'),
    String(copy.back || 'ड्यासबोर्डमा फर्कनुहोस्'), backUrl
  ))

  try {
    const url = new URL(req.url || '/', 'http://localhost')
    const code = url.searchParams.get('code')
    const state = url.searchParams.get('state')
    if (url.searchParams.get('error')) return fail(String(copy.error || 'जडान पूरा गर्न सकिएन।'))
    if (!code || !verifyState(settings.appSecret, state, settings.redirectUri)) {
      return fail(String(copy.error || 'जडान पूरा गर्न सकिएन।'))
    }

    const tokenResponse = await exchangeCode(settings, code)
    const userToken = String(tokenResponse.access_token || '')
    if (!userToken) return fail(String(copy.missing || 'टोकन उपलब्ध भएन।'))

    let user = {}
    try { user = await graphRequest('me?fields=id,name', userToken) } catch { /* optional */ }
    const pages = await fetchPages(userToken)
    const selected = choosePage(pages, settings.pageId)
    if (!selected?.id || !selected?.access_token) return fail(String(copy.missing || 'पेज उपलब्ध भएन।'))
    const granted = await fetchGrantedScopes(settings, userToken)

    await writeTokenRecord(env, {
      userId: String(user.id || ''),
      userName: String(user.name || ''),
      pageId: String(selected.id),
      pageName: String(selected.name || ''),
      pageCategory: String(selected.category || ''),
      userToken,
      pageToken: String(selected.access_token),
      grantedScopes: granted,
      expiresAt: tokenExpiresAt(tokenResponse),
      createdAt: new Date().toISOString(),
      source: 'facebook-oauth'
    })

    return res.status(200).send(page(
      title, String(copy.success || 'जडान पूरा भयो।'),
      String(copy.back || 'ड्यासबोर्डमा फर्कनुहोस्'), backUrl
    ))
  } catch (e) {
    return fail(String(copy.error || 'जडान पूरा गर्न सकिएन।'))
  }
}
