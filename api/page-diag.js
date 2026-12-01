// अस्थायी पेज सेटिङ निदान — टोकन नदेखाई सबै दृश्यता क्षेत्र फर्काउँछ।
import { authorised } from '../server-auth.js'
import { readTokenRecord, graphRequest } from '../server-facebook-oauth.js'

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  if (!(await authorised(req, process.env))) return res.status(401).json({ ok: false, error: 'unauthorised' })
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'GET मात्र' })
  try {
    const record = await readTokenRecord(process.env)
    if (!record?.pageToken) return res.status(200).json({ ok: false, error: 'not connected' })

    const pageId = record.pageId

    // पेजका सबै दृश्यता-सम्बन्धी क्षेत्र
    const pageFields = [
      'id', 'name', 'username', 'link', 'is_published', 'verification_status',
      'followers_count', 'fan_count', 'category', 'about', 'description',
      'website', 'emails', 'phone', 'location', 'hours', 'price_range',
      'general_manager', 'is_permanently_closed', 'is_community_page',
      'is_messenger_platform_bot', 'blocked', 'can_post', 'can_manage_jobs',
      'restriction_reason', 'unread_message_count', 'engagement',
      'talking_about_count', 'wan_privacy_setting', 'is_verified'
    ]
    let page = null
    try {
      page = await graphRequest(`${pageId}?fields=${encodeURIComponent(pageFields.join(','))}`, record.pageToken)
    } catch (e) {
      page = { error: String(e.message || e).slice(0, 200) }
    }

    // पेज फिडमा पोस्टहरू सार्वजनिक छन् कि छैनन् (पछिल्लो ५)
    let feed = null
    try {
      const f = await graphRequest(`${pageId}/feed?fields=id,message,created_time,is_published,privacy,is_hidden&limit=5`, record.pageToken)
      feed = f?.data || []
    } catch (e) {
      feed = { error: String(e.message || e).slice(0, 200) }
    }

    // एउटा नमूना पोस्टको दृश्यता
    let postPrivacy = null
    if (feed?.length) {
      try {
        const p = await graphRequest(`${feed[0].id}?fields=id,message,privacy,is_published,is_hidden`, record.pageToken)
        postPrivacy = p
      } catch (e) {
        postPrivacy = { error: String(e.message || e).slice(0, 200) }
      }
    }

    return res.status(200).json({ ok: true, page, feed, postPrivacy })
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 240) })
  }
}
