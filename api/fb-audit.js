// अस्थायी Page visibility audit — टोकन नदेखाई पेजको सार्वजनिक स्थिति फर्काउँछ।
import { authorised } from '../server-auth.js'
import { readTokenRecord, graphRequest } from '../server-facebook-oauth.js'

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  if (!(await authorised(req, process.env))) return res.status(401).json({ ok: false, error: 'unauthorised' })
  try {
    const record = await readTokenRecord(process.env)
    if (!record?.pageToken) return res.status(200).json({ ok: false, error: 'not connected' })
    const pageId = record.pageId
    const fields = 'id,name,username,link,is_published,can_post,verification_status,followers_count,following_count,category,restrictions,country_code,about,description,website,emails,phone,general_manager'
    const page = await graphRequest(`${pageId}?fields=${encodeURIComponent(fields)}`, record.pageToken)
    let feed = null
    try {
      const f = await graphRequest(`${pageId}/feed?fields=id,created_time,permalink_url,privacy,is_published&limit=5`, record.pageToken)
      feed = f?.data || []
    } catch (e) { feed = { error: String(e.message || e).slice(0, 160) } }
    return res.status(200).json({ ok: true, page, feed })
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 240) })
  }
}
