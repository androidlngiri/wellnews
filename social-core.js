/**
 * WellNews — Facebook स्वतः प्रकाशन कोर
 * • डाइजेस्ट प्रकाशित हुनासाथ social_posts मा queue हुन्छ
 * • अर्को cron ले नेपाली क्याप्शन + वेबसाइट लिङ्कसहित सामान्य News Feed पोस्ट गर्छ
 * • audio वेलन्युजको प्लेयरमा सुन्न सकिन्छ — Facebook मा Reels पोस्ट गरिँदैन
 * • retry + dedupe + token नभए "blocked"(status) राख्छ
 */
import { dbConfig, dbFetch } from './pipeline-core.js'
import { getConfigKey, required } from './server-config.js'
import { readTokenRecord } from './server-facebook-oauth.js'

const nowIso = () => new Date().toISOString()
const truncate = (s, n = 280) => String(s || '').slice(0, n)

/** क्याप्शन सफा गर्छ — हिज्जे सुधार app_config बाट, दोहोरो दण्ड/खाली लाइन हटाउँछ */
function tidyCaption(value, fixes = {}) {
  let out = String(value || '').replace(/\r/g, '')
  for (const [from, to] of Object.entries(fixes || {})) {
    if (from) out = out.split(from).join(String(to))
  }
  return out
    .replace(/[ \t]+/g, ' ')
    .replace(/।{2,}/g, '।')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/* ---------- शान्त समय (राति ११:५९ – बिहान ४:००, नेपाली समय) ---------- */

function clockMinutes(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value))
  if (!m) throw new Error(`quietHours समय मान्य छैन: ${value}`)
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) throw new Error(`quietHours समय मान्य छैन: ${value}`)
  return h * 60 + min
}

function localMinutes(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date)
  const h = Number(parts.find(p => p.type === 'hour')?.value || 0)
  const min = Number(parts.find(p => p.type === 'minute')?.value || 0)
  return h * 60 + min
}

const clockText = minutes => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/** app_config.social.quietHours बाट शान्त समय गणना गर्छ (export गरेकोले परीक्षण गर्न सकिन्छ) */
export function quietWindow(cfg, date = new Date()) {
  const q = required(cfg, 'quietHours')
  const enabled = Boolean(required(q, 'enabled'))
  const timeZone = String(required(q, 'timezone'))
  const startText = String(required(q, 'start'))
  const endText = String(required(q, 'end'))
  const start = clockMinutes(startText)
  const end = clockMinutes(endText)
  const minute = localMinutes(date, timeZone)
  const active = enabled && (
    start > end ? (minute >= start || minute < end) : (minute >= start && minute < end)
  )
  return { enabled, active, timeZone, start: startText, end: endText, localClock: clockText(minute) }
}

/** हालै breaking_news मा लेख आएको छ कि भनेर जाँच गर्छ */
async function hasRecentBreaking({ cfg, db }) {
  const q = required(cfg, 'quietHours')
  if (!Boolean(required(q, 'allowBreaking'))) return false
  const minutes = Number(required(q, 'breakingWindowMinutes'))
  if (!Number.isFinite(minutes) || minutes <= 0) {
    throw new Error('app_config.social.quietHours.breakingWindowMinutes मान्य हुनुपर्छ')
  }
  const cutoff = new Date(Date.now() - minutes * 60_000).toISOString()
  const rows = await dbFetch(db, 'breaking_news', {
    query: `?select=id&created_at=gt.${encodeURIComponent(cutoff)}&limit=1`
  })
  return Boolean(rows?.length)
}

/** app_config.social — bucket/platform/siteUrl/captions/maxAttempts */
function socialConfig(env) {
  return getConfigKey(env, 'social')
}

/** OAuth बाट सुरक्षित रूपमा सञ्चित टोकनलाई प्राथमिकता दिन्छ; env टोकन पुराना installations का लागि fallback हुन्। */
async function facebookConfig(env) {
  let stored = null
  try { stored = await readTokenRecord(env) } catch { /* env fallback */ }
  const pageId = String(stored?.pageId || env.FB_PAGE_ID || '').trim()
  const token = String(
    stored?.pageToken || env.FB_PAGE_METADATA_TOKEN || env.FB_PAGE_ACCESS_TOKEN || ''
  ).trim()
  return {
    pageId, token, ready: Boolean(pageId && token),
    source: stored ? 'facebook-oauth' : (env.FB_PAGE_METADATA_TOKEN ? 'env-metadata-token' : 'env-access-token')
  }
}

/** डाइजेस्ट प्रकाशित भएपछि队列 मा हाल्छ — facebook नभए पनि blocked रेकर्ड राख्छ */
export async function queueDigestSocial({ env = process.env, digest = {}, log = () => {} } = {}) {
  if (!digest?.id) return { skipped: true, reason: 'digest id छैन' }
  const cfg = await socialConfig(env)
  const platform = String(required(cfg, 'platform'))
  const captions = required(cfg, 'captions')
  const db = dbConfig(env)
  const fb = await facebookConfig(env)

  const existing = await dbFetch(db, 'social_posts', {
    query: `?select=id,status&digest_id=eq.${encodeURIComponent(digest.id)}&platform=eq.${platform}&limit=1`
  })
  if (existing?.length) return { skipped: true, reason: 'पहिले नै queue भइसकेको छ', status: existing[0].status }

  const headlines = Array.isArray(digest.headlines) ? digest.headlines : []
  const bullet = String(required(captions, 'bullet'))
  const fixes = captions.spellingFixes || {}
  const maxHeadlines = Math.max(1, Number(required(captions, 'maxHeadlines')) || 3)
  const description = [
    ...headlines.slice(0, maxHeadlines).map(h => `${bullet} ${tidyCaption(h, fixes)}`),
    tidyCaption(required(captions, 'footer'), fixes),
    String(required(cfg, 'siteUrl'))
  ].filter(Boolean).join('\n')

  const row = {
    id: `${platform.slice(0, 2)}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    digest_id: digest.id,
    platform,
    kind: digest.kind || 'fatafat',
    title: digest.title || String(required(captions, 'defaultDigestTitle')),
    description,
    audio_url: digest.audio_url || '',
    duration_seconds: Number(digest.duration_seconds) || 0,
    status: fb.ready ? 'queued' : 'blocked',
    attempts: 0,
    next_attempt_at: nowIso(),
    last_error: fb.ready ? null : 'FB_PAGE_ID / Facebook token सेट गरिएको छैन',
    created_at: nowIso()
  }
  await dbFetch(db, 'social_posts', { method: 'POST', body: row, prefer: 'return=minimal' })
  log(`${platform} queue: ${row.status} (${digest.kind || 'fatafat'})`)
  return { ok: true, status: row.status, id: row.id }
}

/* ---------- Facebook पोस्ट ---------- */

export function fbMessage(post, cfg) {
  const fixes = cfg?.captions?.spellingFixes || {}
  // एकल समाचारको क्याप्शन पहिले नै पूरा बनिसकेको हुन्छ (शीर्षक/लिङ्क/आभार सहित)
  if (post.kind === 'story') return tidyCaption(post.description, fixes)
  const footer = tidyCaption(required(cfg, 'captions.footer'), fixes)
  const title = tidyCaption(post.title, fixes)
  const body = tidyCaption(post.description, fixes)

  // पुराना queue rows मा शीर्षक/footer पहिले नै description भित्र हुन सक्छ — दोहोर्याउँदैनौँ।
  let text = body
  if (title && !body.startsWith(title)) text = `${title}\n${body}`
  if (footer && !text.includes(footer)) text = `${text}\n${footer}`
  return tidyCaption(text, fixes)
}

/* ---------- एकल समाचार + फोटो ---------- */

const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36'

function absoluteUrl(value, base) {
  try {
    const u = new URL(String(value || '').replace(/&amp;/g, '&').trim(), base)
    return /^https?:$/.test(u.protocol) ? u.toString() : ''
  } catch { return '' }
}

async function downloadImage(url, imageCfg) {
  const timeout = Number(required(imageCfg, 'timeoutMs'))
  const minBytes = Number(required(imageCfg, 'minBytes'))
  const maxBytes = Number(required(imageCfg, 'maxBytes'))
  const r = await fetch(url, {
    headers: { 'user-agent': BROWSER_UA, accept: 'image/*,*/*' },
    redirect: 'follow', signal: AbortSignal.timeout(timeout)
  })
  if (!r.ok) throw new Error(`छवि HTTP ${r.status}`)
  const type = String(r.headers.get('content-type') || '').split(';')[0].trim()
  if (!type.startsWith('image/')) throw new Error('छवि प्रकार अमान्य')
  const buffer = Buffer.from(await r.arrayBuffer())
  if (buffer.length < minBytes) throw new Error('छवि धेरै सानो')
  if (buffer.length > maxBytes) throw new Error('छवि धेरै ठूलो')
  return { buffer, contentType: type === 'image/jpg' ? 'image/jpeg' : type }
}

/** समाचारको स्रोत पृष्ठबाट og:image/twitter:image निकाल्छ */
async function findStoryImage(pageUrl, imageCfg, log = () => {}) {
  const timeout = Number(required(imageCfg, 'timeoutMs'))
  const r = await fetch(pageUrl, {
    headers: { 'user-agent': BROWSER_UA, accept: 'text/html,application/xhtml+xml,*/*' },
    redirect: 'follow', signal: AbortSignal.timeout(timeout)
  })
  if (!r.ok) throw new Error(`स्रोत HTTP ${r.status}`)
  const html = (await r.text()).slice(0, 500_000)
  const patterns = [
    /<meta[^>]+property=["']og:image(?::url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::url)?["']/i,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i,
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i
  ]
  let src = ''
  for (const re of patterns) {
    const m = html.match(re)
    if (m?.[1]) { src = absoluteUrl(m[1], pageUrl); if (src) break }
  }
  if (!src) {
    for (const m of html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) {
      const cand = absoluteUrl(m[1], pageUrl)
      if (cand && !/\.(svg|gif)(\?|$)/i.test(cand)) { src = cand; break }
    }
  }
  if (!src) throw new Error('स्रोतमा छवि भेटिएन')
  log(`छवि भेटियो: ${src.slice(0, 100)}`)
  return src
}

function storyMessage(story, cfg, sCfg) {
  const fixes = cfg?.captions?.spellingFixes || {}
  const max = Number(sCfg.maxDescription) || 220
  const title = tidyCaption(story.title, fixes)
  const description = tidyCaption(String(story.description || '').replace(/\s+/g, ' ').slice(0, max), fixes)
  const siteUrl = String(required(cfg, 'siteUrl'))
  const credit = String(sCfg.photoCredit || '').replace('{source}', String(story.source || ''))
  const text = String(required(sCfg, 'caption'))
    .replace(/\{title\}/g, title)
    .replace(/\{description\}/g, description)
    .replace(/\{link\}/g, String(story.url || ''))
    .replace(/\{siteUrl\}/g, siteUrl)
    .replace(/\{hashtags\}/g, String(sCfg.hashtags || ''))
  // विवरण खाली भए blank लाइन थुप्रिन नदिन
  const clean = (credit ? `${text}\n${credit}` : text).replace(/\n{3,}/g, '\n\n')
  return tidyCaption(clean, fixes)
}

/** एकल समाचारलाई फोटोसहितको पोस्टका रूपमा queue गर्छ */
export async function queueStorySocial({ env = process.env, story = {}, log = () => {} } = {}) {
  if (!story?.id || !story.url) return { skipped: true, reason: 'समाचार id/url छैन' }
  const cfg = await socialConfig(env)
  const sCfg = await getConfigKey(env, 'socialStory')
  if (!sCfg?.enabled) return { skipped: true, reason: 'socialStory बन्द छ' }
  const platform = String(required(cfg, 'platform'))
  const db = dbConfig(env)

  const existing = await dbFetch(db, 'social_posts', {
    query: `?select=id,status&digest_id=eq.${encodeURIComponent(story.id)}&platform=eq.${platform}&limit=1`
  })
  if (existing?.length) return { skipped: true, reason: 'यो समाचार पहिले नै queue भइसकेको छ', status: existing[0].status }

  const imageUrl = await findStoryImage(story.url, required(sCfg, 'image'), log)
  await downloadImage(imageUrl, required(sCfg, 'image')) // पोस्ट गर्नुअघि नै उपलब्धता जाँच

  const fb = await facebookConfig(env)
  const row = {
    id: `${platform.slice(0, 2)}s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    digest_id: story.id,
    platform,
    kind: 'story',
    title: String(story.title || '').slice(0, 300),
    description: storyMessage(story, cfg, sCfg),
    image_url: imageUrl,
    audio_url: '',
    duration_seconds: 0,
    status: fb.ready ? 'queued' : 'blocked',
    attempts: 0,
    next_attempt_at: nowIso(),
    last_error: fb.ready ? null : 'फेसबुक टोकन छैन',
    created_at: nowIso()
  }
  await dbFetch(db, 'social_posts', { method: 'POST', body: row, prefer: 'return=minimal' })
  log(`${platform} story queue: ${row.status} (${story.title})`)
  return { ok: true, status: row.status, id: row.id, imageUrl }
}

/** पछिल्लो प्रकाशित समाचारमध्ये एउटा छानी फोटोसहित queue गर्छ */
export async function pickStorySocial({ env = process.env, force = false, log = () => {} } = {}) {
  const cfg = await socialConfig(env)
  const sCfg = await getConfigKey(env, 'socialStory')
  if (!sCfg?.enabled) return { skipped: true, reason: 'socialStory बन्द छ' }
  const platform = String(required(cfg, 'platform'))
  const db = dbConfig(env)
  const minHours = Number(sCfg.minHoursBetween) || 3

  // शान्त समयमा नयाँ स्टोरी queue नगर्नु — बिहान पुरानो समाचार पोस्ट हुनबाट जोगाउँछ
  const quiet = quietWindow(cfg)
  if (quiet.active && !force) {
    return { skipped: true, reason: `शान्त समय ${quiet.start}–${quiet.end} (${quiet.timeZone})` }
  }

  if (!force) {
    const last = await dbFetch(db, 'social_posts', {
      query: `?select=created_at&platform=eq.${platform}&kind=eq.story&order=created_at.desc&limit=1`
    })
    if (last?.length) {
      const hours = (Date.now() - Date.parse(last[0].created_at)) / 3_600_000
      if (Number.isFinite(hours) && hours < minHours) {
        return { skipped: true, reason: `अघिल्लो स्टोरी पोस्ट ${hours.toFixed(1)} घण्टा अघि मात्र भयो` }
      }
    }
  }

  const stories = await dbFetch(db, 'stories', {
    query: '?select=id,title,description,url,source,beat,published_at&stage=eq.5&order=published_at.desc&limit=12'
  })
  const done = await dbFetch(db, 'social_posts', {
    query: `?select=digest_id&platform=eq.${platform}&kind=eq.story&limit=1000`
  })
  const posted = new Set((done || []).map(r => r.digest_id))

  for (const story of (stories || []).slice(0, 8)) {
    if (!story.url || posted.has(story.id)) continue
    try {
      const q = await queueStorySocial({ env, story, log })
      if (q.ok) return { ...q, story }
    } catch (e) {
      log(`स्टोरी छनोट असफल (${story.id}): ${String(e.message || e).slice(0, 120)}`)
    }
  }
  return { skipped: true, reason: 'छविसहितको उपयुक्त समाचार भेटिएन' }
}

/** सामान्य News Feed पोस्ट — Reels होइन। क्याप्शन/लिङ्क app_config बाट। */
async function postToFacebook(env, post, cfg) {
  const { pageId, token } = await facebookConfig(env)
  const site = String(required(cfg, 'siteUrl'))

  // एकल समाचार: फोटो अपलोड गरेर क्याप्शनसहित पोस्ट; फोटो असफल भए link पोस्टमा झर्छ
  if (post.kind === 'story' && post.image_url) {
    try {
      const sCfg = await getConfigKey(env, 'socialStory')
      const img = await downloadImage(post.image_url, required(sCfg, 'image'))
      const fd = new FormData()
      fd.append('access_token', token)
      fd.append('caption', fbMessage(post, cfg))
      fd.append('published', 'true')
      fd.append('source', new Blob([img.buffer], { type: img.contentType }), 'story.jpg')
      const r = await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(pageId)}/photos`, {
        method: 'POST', body: fd, signal: AbortSignal.timeout(60_000)
      })
      const j = await r.json()
      const id = j?.post_id || j?.id
      if (r.ok && id) return { id: String(id), mode: 'photo' }
      throw new Error(j?.error?.message || `facebook photo: ${r.status}`)
    } catch { /* फोटो नभए पनि लिङ्क पोस्ट जारी राख */ }
  }

  // picture/name/description params चाहिँ domain ownership चाहिन्छ — केवल link + message पठाउँछौँ।
  const params = new URLSearchParams({
    access_token: token,
    link: site,
    message: fbMessage(post, cfg)
  })

  const r = await fetch(`https://graph.facebook.com/${encodeURIComponent(pageId)}/feed?${params}`, {
    method: 'POST', signal: AbortSignal.timeout(30_000)
  })
  const j = await r.json()
  if (!r.ok || !j.id) throw new Error(j.error?.message || `facebook feed: ${r.status}`)
  // Graph ले composite id दिन्छ: pageId_postId
  return { id: String(j.id), mode: 'feed-link' }
}

/* ---------- Queue processor ---------- */

export async function processSocialQueue({ env = process.env, limit = 1, log = () => {}, force = false } = {}) {
  const cfg = await socialConfig(env)
  const platform = String(required(cfg, 'platform'))
  const maxAttempts = Number(required(cfg, 'maxAttempts'))
  if (!Number.isFinite(maxAttempts) || maxAttempts <= 0) {
    throw new Error('app_config.social.maxAttempts मान्य हुनुपर्छ')
  }
  const db = dbConfig(env)
  const fb = await facebookConfig(env)
  if (!fb.ready) return { ok: true, skipped: true, reason: 'Facebook token छैन', status: 'blocked' }

  const quiet = quietWindow(cfg)
  let breaking = false
  if (quiet.active && !force) {
    breaking = await hasRecentBreaking({ cfg, db })
  }
  if (quiet.active && !breaking && !force) {
    const reason = `शान्त समय ${quiet.start}–${quiet.end} (${quiet.timeZone})`
    log(`${platform}: ${reason} — पोस्ट रोकियो`)
    return {
      ok: true, skipped: true, reason, status: 'held',
      quietHours: { ...quiet, breaking: false }
    }
  }

  const n = Math.max(1, Math.min(3, Number(limit) || 1))
  const query = [
    '?select=*',
    `platform=eq.${platform}`,
    'status=in.(queued,failed)',
    `attempts=lt.${maxAttempts}`,
    `next_attempt_at=lt.${encodeURIComponent(nowIso())}`,
    `order=created_at.asc&limit=${n}`
  ].join('&')
  const rows = await dbFetch(db, 'social_posts', { query })
  if (!rows?.length) return { ok: true, skipped: true, reason: 'पेन्डिङ पोस्ट छैन' }

  const results = []
  for (const post of rows) {
    const attempts = Number(post.attempts || 0) + 1
    try {
      const published = await postToFacebook(env, post, cfg)
      await dbFetch(db, 'social_posts', {
        method: 'PATCH',
        query: `?id=eq.${encodeURIComponent(post.id)}`,
        body: {
          status: 'posted', provider_post_id: published.id,
          attempts, posted_at: nowIso(), last_error: null
        },
        prefer: 'return=minimal'
      })
      log(`${platform}: पोस्ट भयो (${published.mode}, id ${published.id})`)
      results.push({ ok: true, id: post.id, digest_id: post.digest_id, mode: published.mode, postId: published.id })
    } catch (e) {
      const msg = truncate(e.message || e)
      const next = new Date(Date.now() + attempts * 5 * 60_000).toISOString()
      await dbFetch(db, 'social_posts', {
        method: 'PATCH',
        query: `?id=eq.${encodeURIComponent(post.id)}`,
        body: {
          status: attempts >= maxAttempts ? 'failed' : 'queued',
          attempts, next_attempt_at: next, last_error: msg,
          // MP4 already uploaded — reuse it on retry instead of regenerating
          ...(post.video_url ? { video_url: post.video_url } : {})
        },
        prefer: 'return=minimal'
      })
      log(`${platform} असफल (${attempts}/${maxAttempts}): ${msg}`)
      results.push({ ok: false, id: post.id, error: msg, attempts })
    }
  }
  return {
    ok: true, skipped: false, results,
    quietHours: { ...quiet, breaking, overridden: Boolean(force) }
  }
}

export async function socialStatus({ env = process.env } = {}) {
  const cfg = await socialConfig(env)
  const platform = String(required(cfg, 'platform'))
  const db = dbConfig(env)
  const quiet = quietWindow(cfg)
  const breaking = quiet.active ? await hasRecentBreaking({ cfg, db }) : false
  const rows = await dbFetch(db, 'social_posts', { query: '?select=status,platform' })
  const counts = { queued: 0, posted: 0, failed: 0, blocked: 0 }
  for (const r of rows || []) if (r.platform === platform && counts[r.status] != null) counts[r.status]++
  return {
    counts, platform, facebookReady: (await facebookConfig(env)).ready,
    quietHours: { ...quiet, breaking, blocked: quiet.active && !breaking }
  }
}
