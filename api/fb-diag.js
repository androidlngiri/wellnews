// TEMPORARY Facebook visibility diagnostic — remove after use.
import { authorised } from '../server-auth.js'
import { readTokenRecord, graphRequest, oauthSettings } from '../server-facebook-oauth.js'

function json(res, status, body) {
  res.status(status).setHeader('content-type', 'application/json; charset=utf-8')
  return res.end(JSON.stringify(body, null, 2))
}

export default async function handler(req, res) {
  const env = process.env
  if (!(await authorised(req, env))) return json(res, 401, { error: 'unauthorized' })

  const out = { steps: [] }
  try {
    const settings = await oauthSettings(env)
    const stored = await readTokenRecord(env)
    out.tokenSource = stored?.pageToken ? 'page-token' : 'none'
    out.hasUserToken = Boolean(stored?.userToken)
    out.pageId = stored?.pageId || settings.pageId

    const pageToken = stored?.pageToken
    if (!pageToken) return json(res, 200, { ...out, error: 'no page token' })

    // token type + scopes
    try {
      const appToken = `${settings.appId}|${settings.appSecret}`
      const dbg = await graphRequest(`debug_token?input_token=${encodeURIComponent(pageToken)}`, appToken)
      out.pageTokenDebug = {
        type: dbg?.data?.type,
        app_id: dbg?.data?.app_id,
        is_valid: dbg?.data?.is_valid,
        scopes: dbg?.data?.scopes,
        expires_at: dbg?.data?.expires_at
      }
    } catch (e) { out.pageTokenDebugError = String(e.message).slice(0, 200) }

    // page visibility fields
    const pageFields = 'id,name,username,link,is_published,verification_status,followers_count,fan_count,category,restrictions,country_restrictions,age_restrictions,privacy'
    try {
      out.page = await graphRequest(`${out.pageId}?fields=${pageFields}`, pageToken)
    } catch (e) { out.pageError = String(e.message).slice(0, 200) }

    // posts with privacy
    try {
      const posts = await graphRequest(
        `${out.pageId}/posts?fields=id,message,created_time,privacy,is_published,permalink_url,shares,status_type&limit=5`,
        pageToken
      )
      out.posts = posts?.data || []
    } catch (e) { out.postsError = String(e.message).slice(0, 200) }

    // feed with privacy
    try {
      const feed = await graphRequest(
        `${out.pageId}/feed?fields=id,created_time,privacy,is_published&limit=5`,
        pageToken
      )
      out.feed = feed?.data || []
    } catch (e) { out.feedError = String(e.message).slice(0, 200) }

    // oEmbed check on the newest post — public posts return HTML
    const newest = out.posts?.[0]
    if (newest?.permalink_url) {
      try {
        const appToken = `${settings.appId}|${settings.appSecret}`
        const oe = await graphRequest(
          `oembed_post?url=${encodeURIComponent(newest.permalink_url)}`, appToken
        )
        out.oembed = { ok: true, hasHtml: Boolean(oe?.html), width: oe?.width }
      } catch (e) { out.oembed = { ok: false, error: String(e.message).slice(0, 200) } }
    }

    return json(res, 200, out)
  } catch (e) {
    return json(res, 500, { ...out, error: String(e.message || e).slice(0, 300) })
  }
}
