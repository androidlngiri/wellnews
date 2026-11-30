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
  const footer = tidyCaption(required(cfg, 'captions.footer'), fixes)
  const title = tidyCaption(post.title, fixes)
  const body = tidyCaption(post.description, fixes)

  // पुराना queue rows मा शीर्षक/footer पहिले नै description भित्र हुन सक्छ — दोहोर्याउँदैनौँ।
  let text = body
  if (title && !body.startsWith(title)) text = `${title}\n${body}`
  if (footer && !text.includes(footer)) text = `${text}\n${footer}`
  return tidyCaption(text, fixes)
}

/** सामान्य News Feed पोस्ट — Reels होइन। क्याप्शन/लिङ्क app_config बाट। */
async function postToFacebook(env, post, cfg) {
  const { pageId, token } = await facebookConfig(env)
  const site = String(required(cfg, 'siteUrl'))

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
