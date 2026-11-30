// WellNews — Facebook पेज प्रोफाइल app_config.facebookPage बाट लागू गर्छ (CRON_SECRET)
// GET  → अहिलेको अवस्था र टोकन permissions देखाउँछ
// POST → About, description, website, cover, profile, username, CTA र (अनुरोध गरेमा) परिचय पोस्ट
import { getConfigKey, required } from '../server-config.js'
import { authorised } from '../server-auth.js'
import { FB_PROFILE_IMAGE_BASE64 } from '../fb-profile-image.js'

const GRAPH = 'https://graph.facebook.com/v27.0'

async function graph(path, token, body = null) {
  const url = `${GRAPH}/${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`
  const init = body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : {}
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(40_000) })
  const text = await r.text()
  let json
  try { json = JSON.parse(text) } catch { json = { raw: text.slice(0, 200) } }
  if (!r.ok) throw new Error(json?.error?.message || `graph ${r.status}`)
  return json
}

/** Graph API लाई multipart फाइल पठाउँछ (URL बाट fetch गर्न नपर्ने) */
async function graphUpload(path, token, field, buffer, filename) {
  const fd = new FormData()
  fd.append('access_token', token)
  fd.append(field, new Blob([buffer], { type: 'image/png' }), filename)
  const r = await fetch(`${GRAPH}/${path}`, { method: 'POST', body: fd, signal: AbortSignal.timeout(40_000) })
  const text = await r.text()
  let json
  try { json = JSON.parse(text) } catch { json = { raw: text.slice(0, 200) } }
  if (!r.ok) throw new Error(json?.error?.message || `graph ${r.status}`)
  return json
}

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  const env = process.env
  if (!authorised(req, env)) return res.status(401).json({ ok: false, error: 'unauthorised' })

  try {
    const cfg = await getConfigKey(env, 'facebookPage')
    const pageId = String(env.FB_PAGE_ID || required(cfg, 'pageId'))
    // pages_manage_metadata भएको टोकन पहिले — पेज settings परिवर्तन गर्न यही चाहिन्छ।
    const token = env.FB_PAGE_METADATA_TOKEN || env.FB_PAGE_ACCESS_TOKEN || env.FB_USER_ACCESS_TOKEN
    if (!token) return res.status(400).json({ ok: false, error: 'Facebook token उपलब्ध छैन' })

    const site = String(required(cfg, 'website')).replace(/\/$/, '')
    const preview = {
      pageId,
      about: String(required(cfg, 'about')).slice(0, 120),
      website: site,
      coverPhotoId: cfg.coverPhotoId || null,
      cover: site + String(required(cfg, 'coverImage')),
      profile: site + String(required(cfg, 'profileImage'))
    }

    if (req.method === 'GET') {
      let tokenOwner = null
      let current = null
      let visibility = null
      try {
        const p = await graph('me?fields=id,name', token)
        tokenOwner = { id: p.id, name: p.name, type: String(p.id) === pageId ? 'page' : 'user' }
      } catch (e) { tokenOwner = { error: String(e.message).slice(0, 160) } }
      try {
        const c = await graph(`${pageId}?fields=name,about,description,website,cover`, token)
        current = {
          name: c.name,
          about: (c.about || '').slice(0, 120),
          description: (c.description || '').slice(0, 120),
          website: c.website || null,
          coverId: c.cover?.id || null
        }
      } catch (e) { current = { error: String(e.message).slice(0, 160) } }

      // अर्को account बाट पोस्ट नदेखिने समस्या जाँच्न — page/publication/privacy अवस्था।
      try {
        const v = await graph(
          `${pageId}?fields=id,name,is_published,verification_status,fan_count,followers_count,link,username,category`,
          token
        )
        const posts = await graph(
          `${pageId}/published_posts?fields=id,created_time,is_published,is_hidden,status_type,permalink_url&limit=5`,
          token
        )
        const firstId = posts?.data?.[0]?.id || null
        const first = firstId
          ? await graph(`${firstId}?fields=id,privacy,is_published,is_hidden,status_type,created_time,permalink_url`, token)
          : null
        let detail = null
        let detailError = null
        let feedCheck = null
        if (firstId) {
          try {
            detail = await graph(
              `${firstId}?fields=id,from,to,privacy,created_time,is_published,is_hidden,status_type,permalink_url`,
              token
            )
          } catch (e) { detailError = String(e.message).slice(0, 200) }
        }
        try {
          const feed = await graph(`${pageId}/feed?fields=id,created_time,message&limit=3`, token)
          feedCheck = { shown: (feed?.data || []).length, ids: (feed?.data || []).map(p => p.id) }
        } catch (e) { feedCheck = { error: String(e.message).slice(0, 200) } }
        visibility = {
          page: {
            isPublished: v.is_published,
            verification: v.verification_status,
            fans: v.fan_count,
            followers: v.followers_count,
            link: v.link,
            username: v.username || null,
            category: v.category || null
          },
          publishedPosts: {
            shown: (posts?.data || []).length,
            items: (posts?.data || []).map(p => ({
              id: p.id, created: p.created_time, published: p.is_published,
              hidden: p.is_hidden, status: p.status_type, permalink: p.permalink_url
            }))
          },
          firstPrivacy: first?.privacy || null,
          firstPostError: first?.error?.message || null,
          firstDetail: detail ? {
            from: detail.from || null,
            to: detail.to || null,
            privacy: detail.privacy || null,
            created: detail.created_time || null,
            published: detail.is_published,
            hidden: detail.is_hidden,
            status: detail.status_type,
            permalink: detail.permalink_url
          } : null,
          detailError,
          feedCheck
        }
      } catch (e) { visibility = { error: String(e.message).slice(0, 200) } }

      return res.status(200).json({ ok: true, mode: 'status', preview, tokenOwner, current, visibility })
    }
    if (req.method !== 'POST') {
      return res.status(405).json({ ok: false, error: 'GET वा POST मात्र' })
    }

    const results = []
    const step = async (name, fn, optional = false) => {
      try {
        const value = await fn()
        results.push({ step: name, ok: true, result: value })
      } catch (e) {
        results.push({ step: name, ok: false, optional, error: String(e.message).slice(0, 200) })
      }
    }

    // १) About / description / website — SEO/AEO
    await step('metadata', () => graph(pageId, token, {
      about: String(required(cfg, 'about')),
      description: String(required(cfg, 'description')),
      website: site
    }))

    // २) कभर — नयाँ फोटो अपलोड नगरी भएकै फोटो सेट गर्छौँ
    await step('cover', () => cfg.coverPhotoId
      ? graph(pageId, token, { cover: String(cfg.coverPhotoId) })
      : graph(`${pageId}/photos`, token, {
        url: site + String(required(cfg, 'coverImage')), type: 'cover', published: false
      }))

    // ३) प्रोफाइल — URL-based endpoint ले काम नगर्ने भएकाले multipart अपलोड
    await step('profile', () => graphUpload(
      `${pageId}/picture`, token, 'source',
      Buffer.from(FB_PROFILE_IMAGE_BASE64, 'base64'), 'fb-profile.png'
    ))

    // ४) भ्यानिटी युआरएल — एपलाई capability नभएमा यो step फेल हुन्छ, बाँकी रोक्दैन
    if (cfg.username) {
      await step('username', () => graph(pageId, token, { username: String(cfg.username) }), true)
    }

    // ५) वेबसाइट बटन — यो Graph API मा उपलब्ध छैन; Page Settings बाट म्यानुअल गर्नुहोस्
    await step('button', () => graph(pageId, token, {
      call_to_action: {
        type: 'OPEN_LINK',
        value: { link: site, link_title: String(required(cfg, 'actionButtonTitle')) }
      }
    }), true)

    // ६) परिचय पोस्ट — config मा postWelcome=true वा अनुरोध { welcome:true } मा मात्र
    const wantsWelcome = cfg.postWelcome === true || req.body?.welcome === true
    if (wantsWelcome && cfg.welcomePost) {
      await step('welcomePost', () => graph(`${pageId}/feed`, token, {
        message: String(cfg.welcomePost), link: site
      }))
    }

    const failed = results.filter(r => !r.ok && !r.optional)
    const unsupported = results.filter(r => !r.ok && r.optional).map(r => r.step)
    return res.status(failed.length ? 207 : 200).json({
      ok: !failed.length, pageId, results, unsupported, at: new Date().toISOString()
    })
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e.message).slice(0, 300) })
  }
}
