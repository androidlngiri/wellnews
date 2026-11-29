// WellNews — Facebook पेज प्रोफाइल app_config.facebookPage बाट लागू गर्छ (CRON_SECRET)
// GET  → के लागू हुनेछ भनेर देखाउँछ
// POST → About, website, cover, profile, username, CTA र परिचय पोस्ट लागू गर्छ
import { getConfigKey, required } from '../server-config.js'
import { authorised } from '../server-auth.js'

const GRAPH = 'https://graph.facebook.com/v20.0'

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

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  const env = process.env
  if (!authorised(req, env)) return res.status(401).json({ ok: false, error: 'unauthorised' })

  try {
    const cfg = await getConfigKey(env, 'facebookPage')
    const pageId = String(env.FB_PAGE_ID || required(cfg, 'pageId'))
    const token = env.FB_PAGE_ACCESS_TOKEN || env.FB_USER_ACCESS_TOKEN
    if (!token) return res.status(400).json({ ok: false, error: 'FB_PAGE_ACCESS_TOKEN छैन' })

    const site = String(required(cfg, 'website')).replace(/\/$/, '')
    const preview = {
      pageId,
      about: String(required(cfg, 'about')).slice(0, 120),
      website: site,
      cover: site + String(required(cfg, 'coverImage')),
      profile: site + String(required(cfg, 'profileImage'))
    }
    if (req.method === 'GET') {
      return res.status(200).json({ ok: true, mode: 'preview', preview })
    }
    if (req.method !== 'POST') {
      return res.status(405).json({ ok: false, error: 'GET वा POST मात्र' })
    }

    const results = []
    const step = async (name, fn) => {
      try {
        const value = await fn()
        results.push({ step: name, ok: true, result: value })
      } catch (e) {
        results.push({ step: name, ok: false, error: String(e.message).slice(0, 200) })
      }
    }

    // १) About / description / website — SEO/AEO
    await step('metadata', () => graph(pageId, token, {
      about: String(required(cfg, 'about')),
      description: String(required(cfg, 'description')),
      website: site
    }))

    // २) कभर फोटो
    await step('cover', () => graph(`${pageId}/photos`, token, {
      url: site + String(required(cfg, 'coverImage')),
      type: 'cover',
      published: false
    }))

    // ३) प्रोफाइल फोटो
    await step('profile', () => graph(`${pageId}/picture`, token, {
      url: site + String(required(cfg, 'profileImage'))
    }))

    // ४) भ्यानिटी युआरएल (लिन्क) — पहिले नै लिइएको भने skip
    if (cfg.username) {
      await step('username', () => graph(pageId, token, { username: String(cfg.username) }))
    }

    // ५) वेबसाइट बटन (CTA)
    await step('button', () => graph(`${pageId}/button`, token, {
      call_to_action: {
        type: 'OPEN_LINK',
        value: { link: site, link_title: String(required(cfg, 'actionButtonTitle')) }
      }
    }))

    // ६) परिचय/KQ-शैली पोस्ट — AEO का लागि संरचित उत्तर
    if (cfg.welcomePost) {
      await step('welcomePost', () => graph(`${pageId}/feed`, token, {
        message: String(cfg.welcomePost),
        link: site
      }))
    }

    const failed = results.filter(r => !r.ok)
    return res.status(failed.length ? 207 : 200).json({
      ok: !failed.length, pageId, results, at: new Date().toISOString()
    })
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e.message).slice(0, 300) })
  }
}
