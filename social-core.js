/**
 * WellNews — Facebook स्वतः प्रकाशन कोर
 * • डाइजेस्ट प्रकाशित हुनासाथ social_posts मा queue हुन्छ
 * • अर्को cron ले MP3 → static Nepali cover MP4 बनाएर Facebook Page मा सामान्य feed video को रूपमा पोस्ट गर्छ
 * • retry + dedupe + token नभए "blocked"(status) राख्छ
 * • Reels edge होइन — followers को News Feed मा देखिने video post चाहिन्छ
 */
import { createFFmpeg } from '@ffmpeg/ffmpeg'
import fsSync from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { dbConfig, dbFetch } from './pipeline-core.js'
import { getConfigKey, required } from './server-config.js'
import { COVER_DATA_URL } from './social-cover.js'

const CORE_VERSION = '0.11.0'
const CORE_CDN = [
  `https://unpkg.com/@ffmpeg/core@${CORE_VERSION}/dist`,
  `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VERSION}/dist`
]

const nowIso = () => new Date().toISOString()
const truncate = (s, n = 280) => String(s || '').slice(0, n)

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

function facebookConfig(env, cfg = {}) {
  const pageId = String(env.FB_PAGE_ID || '').trim()
  // FB_PAGE_METADATA_TOKEN ले नयाँ (valid) page token प्रयोग गर्छ; पुरानो FB_PAGE_ACCESS_TOKEN expire हुन सक्छ।
  const token = String(env.FB_PAGE_METADATA_TOKEN || env.FB_PAGE_ACCESS_TOKEN || '').trim()
  // Resumable Upload API चाहिन्छ — app ID स्रोतमा नराखी app_config बाट ल्याउँछौँ।
  const appId = String(cfg.fbAppId || '').trim()
  return { pageId, token, appId, ready: Boolean(pageId && token && appId) }
}

/** डाइजेस्ट प्रकाशित भएपछि队列 मा हाल्छ — facebook नभए पनि blocked रेकर्ड राख्छ */
export async function queueDigestSocial({ env = process.env, digest = {}, log = () => {} } = {}) {
  if (!digest?.id) return { skipped: true, reason: 'digest id छैन' }
  const cfg = await socialConfig(env)
  const platform = String(required(cfg, 'platform'))
  const captions = required(cfg, 'captions')
  const db = dbConfig(env)
  const fb = facebookConfig(env, cfg)

  const existing = await dbFetch(db, 'social_posts', {
    query: `?select=id,status&digest_id=eq.${encodeURIComponent(digest.id)}&platform=eq.${platform}&limit=1`
  })
  if (existing?.length) return { skipped: true, reason: 'पहिले नै queue भइसकेको छ', status: existing[0].status }

  const headlines = Array.isArray(digest.headlines) ? digest.headlines : []
  const description = [
    digest.title || String(required(captions, 'defaultTitle')),
    headlines.slice(0, 3).join('। '),
    String(required(captions, 'footer')),
    String(required(cfg, 'siteUrl'))
  ].filter(Boolean).join('। ')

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
    last_error: fb.ready ? null : 'FB_PAGE_ID / Facebook token / app_config.social.fbAppId सेट गरिएको छैन',
    created_at: nowIso()
  }
  await dbFetch(db, 'social_posts', { method: 'POST', body: row, prefer: 'return=minimal' })
  log(`${platform} queue: ${row.status} (${digest.kind || 'fatafat'})`)
  return { ok: true, status: row.status, id: row.id }
}

/* ---------- MP4 بنانे (ffmpeg.wasm, १ fps static cover) ---------- */

async function ensureCore() {
  const dir = path.join(os.tmpdir(), 'wn-ffmpeg-core')
  await fs.mkdir(dir, { recursive: true })
  const files = ['ffmpeg-core.js', 'ffmpeg-core.wasm', 'ffmpeg-core.worker.js']
  for (const f of files) {
    const target = path.join(dir, f)
    try {
      const st = await fs.stat(target)
      if (st.size > 1000) continue
    } catch { /* download गर्छौँ */ }

    let ok = false
    for (const base of CORE_CDN) {
      try {
        const r = await fetch(`${base}/${f}`, { signal: AbortSignal.timeout(30_000) })
        if (!r.ok) continue
        await fs.writeFile(target, Buffer.from(await r.arrayBuffer()))
        ok = true
        break
      } catch { /* अर्को CDN */ }
    }
    if (!ok) throw new Error(`ffmpeg core डाउनलोड गर्न सकिएन: ${f}`)
  }
  return path.join(dir, 'ffmpeg-core.js')
}

/** ffmpeg-core लाई local file path मा fetch गर्न दिने अस्थायी प्याच */
function patchLocalFetch() {
  const original = globalThis.fetch
  globalThis.fetch = (input, init) => {
    const u = typeof input === 'string' ? input : (input instanceof URL ? input.href : (input?.url || input?.href))
    if (u && (u.startsWith('file:') || /^[A-Za-z]:[\\/]/.test(u) || u.startsWith('/tmp/'))) {
      try {
        const buf = u.startsWith('file:') ? fsSync.readFileSync(new URL(u)) : fsSync.readFileSync(u)
        return Promise.resolve(new Response(buf, { headers: { 'content-type': 'application/wasm' } }))
      } catch (e) { return Promise.reject(e) }
    }
    return original(input, init)
  }
  return () => { globalThis.fetch = original }
}

async function makeMp4(audioUrl, log, platform) {
  const restoreFetch = patchLocalFetch()
  let ffmpeg
  try {
    const corePath = await ensureCore()
    ffmpeg = createFFmpeg({ corePath, log: false })
    await ffmpeg.load()

    ffmpeg.FS('writeFile', 'cover.png', Buffer.from(COVER_DATA_URL.split(',')[1], 'base64'))
    const r = await fetch(audioUrl, { signal: AbortSignal.timeout(30_000) })
    if (!r.ok) throw new Error(`audio download: ${r.status}`)
    ffmpeg.FS('writeFile', 'audio.mp3', new Uint8Array(await r.arrayBuffer()))

    const started = Date.now()
    await ffmpeg.run(
      // Facebook को video processing लागि 1fps ले अपर्याप्त हुन सक्छ — 24fps मा बनाउँछौँ।
      '-loop', '1', '-framerate', '24', '-i', 'cover.png',
      '-i', 'audio.mp3',
      '-c:v', 'libx264', '-tune', 'stillimage', '-preset', 'ultrafast',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2',
      '-pix_fmt', 'yuv420p', '-r', '24', '-shortest',
      'out.mp4'
    )
    const buf = Buffer.from(ffmpeg.FS('readFile', 'out.mp4'))
    if (buf.subarray(4, 8).toString() !== 'ftyp') throw new Error('अमान्य MP4')
    log(`${platform}: MP4 तयार (${Math.round(buf.length / 1024)} KB, ${Math.round((Date.now() - started) / 1000)}s)`)
    return buf
  } finally {
    try { ffmpeg?.exit() } catch { /* ignore */ }
    restoreFetch()
  }
}

async function uploadVideo(db, bucket, filename, buf) {
  const r = await fetch(`${db.url}/storage/v1/object/${bucket}/${filename}`, {
    method: 'POST',
    headers: {
      apikey: db.key,
      authorization: `Bearer ${db.key}`,
      'content-type': 'video/mp4',
      'x-upsert': 'true'
    },
    body: buf,
    signal: AbortSignal.timeout(25_000)
  })
  const txt = await r.text()
  if (!r.ok) throw new Error(`storage upload: ${r.status} ${txt.slice(0, 160)}`)
  return `${db.url}/storage/v1/object/public/${bucket}/${filename}`
}

/* ---------- Facebook पोस्ट ---------- */

function fbMessage(post, cfg) {
  const footer = String(required(cfg, 'captions.footer'))
  const body = String(post.description || '')
  const text = [post.title, body].filter(Boolean).join('\n')
  // queue मा footer पहिले नै छ — दोहोर्याउनुहुँदैन।
  return footer && !body.includes(footer) ? `${text}\n${footer}` : text
}

/** Resumable Upload API — file_url ले Reels बन्छ; feed video चाहिन्छ। */
async function uploadFacebookVideo(fb, videoUrl) {
  const { pageId, token, appId } = fb
  const r = await fetch(videoUrl, { signal: AbortSignal.timeout(30_000) })
  if (!r.ok) throw new Error(`video download: ${r.status}`)
  const buf = Buffer.from(await r.arrayBuffer())

  const startParams = new URLSearchParams({
    file_name: 'wellnews.mp4',
    file_length: String(buf.length),
    file_type: 'video/mp4',
    access_token: token
  })
  const start = await fetch(`https://graph.facebook.com/v27.0/${encodeURIComponent(appId)}/uploads?${startParams}`, {
    method: 'POST', signal: AbortSignal.timeout(30_000)
  })
  const started = await start.json()
  if (!start.ok || !started.id) {
    throw new Error(started.error?.message || `upload session: ${start.status}`)
  }

  // Resumable Upload API: /upload:<session>?sig=... मैं अपलोड गरिन्छ।
  // graph.facebook.com लाई token र file_offset query बाट दिँदा सबैभन्दा भरपर्दो छ।
  const uploadUrl = new URL(`https://graph.facebook.com/v27.0/${started.id}`)
  uploadUrl.searchParams.set('access_token', token)
  uploadUrl.searchParams.set('file_offset', '0')
  const uploaded = await fetch(uploadUrl.toString(), {
    method: 'POST',
    body: buf,
    signal: AbortSignal.timeout(60_000)
  })
  const bodyText = await uploaded.text()
  let result = {}
  try { result = JSON.parse(bodyText) } catch { /* text error */ }
  const handle = result.h || result.handle || result.video_handle
  if (!uploaded.ok || !handle) {
    throw new Error(result.error?.message || bodyText.slice(0, 180) || `video upload: ${uploaded.status}`)
  }
  return { handle, pageId }
}

async function publishFacebookVideo({ pageId, token }, handle, post, cfg) {
  const params = new URLSearchParams({
    access_token: token,
    fbuploader_video_file_chunk: handle,
    title: String(post.title || ''),
    description: fbMessage(post, cfg),
    content_category: 'NEWS',
    published: 'true',
    hide_from_newsfeed: 'false'
  })
  const r = await fetch(`https://graph-video.facebook.com/v27.0/${encodeURIComponent(pageId)}/videos?${params}`, {
    method: 'POST', signal: AbortSignal.timeout(45_000)
  })
  const j = await r.json()
  if (!r.ok || !j.id) throw new Error(j.error?.message || `facebook publish: ${r.status}`)
  return j.id
}

/** पुरानो file_url/multipart बाटो — नयाँ resumable बाटो असफल भएमा मात्र */
async function legacyPostToFacebook(fb, post, videoUrl, cfg, firstError) {
  const { pageId, token } = fb
  const endpoint = `https://graph.facebook.com/${encodeURIComponent(pageId)}/videos`
  const params = new URLSearchParams({ access_token: token })

  try {
    const r = await fetch(`${endpoint}?${params}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ file_url: videoUrl, title: post.title, description: fbMessage(post, cfg) }),
      signal: AbortSignal.timeout(45_000)
    })
    const j = await r.json()
    if (r.ok && j.id) return { id: j.id, mode: 'file_url' }
    if (!r.ok) var error = `${r.status}: ${j.error?.message || JSON.stringify(j).slice(0, 160)}`
  } catch (e) { var error = String(e.message).slice(0, 160) }

  const form = new FormData()
  form.append('access_token', token)
  form.append('title', post.title)
  form.append('description', fbMessage(post, cfg))
  form.append('file', new Blob([await (await fetch(videoUrl)).arrayBuffer()], { type: 'video/mp4' }), 'wellnews.mp4')
  const r2 = await fetch(endpoint, { method: 'POST', body: form, signal: AbortSignal.timeout(45_000) })
  const j2 = await r2.json()
  if (r2.ok && j2.id) return { id: j2.id, mode: 'multipart' }
  throw new Error(firstError || error || `${r2.status}: ${j2.error?.message || 'facebook upload failed'}`)
}

async function postToFacebook(env, post, videoUrl, cfg, log = () => {}) {
  const fb = facebookConfig(env, cfg)
  try {
    const uploaded = await uploadFacebookVideo(fb, videoUrl)
    const id = await publishFacebookVideo(uploaded, uploaded.handle, post, cfg)
    return { id, mode: 'feed-video' }
  } catch (e) {
    log(`facebook: feed-video बाटो असफल — ${truncate(e.message || e, 180)}`)
    return legacyPostToFacebook(fb, post, videoUrl, cfg, truncate(e.message || e, 180))
  }
}

/* ---------- Queue processor ---------- */

export async function processSocialQueue({ env = process.env, limit = 1, log = () => {}, force = false } = {}) {
  const cfg = await socialConfig(env)
  const platform = String(required(cfg, 'platform'))
  const bucket = String(required(cfg, 'bucket'))
  const maxAttempts = Number(required(cfg, 'maxAttempts'))
  if (!Number.isFinite(maxAttempts) || maxAttempts <= 0) {
    throw new Error('app_config.social.maxAttempts मान्य हुनुपर्छ')
  }
  const db = dbConfig(env)
  const fb = facebookConfig(env, cfg)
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
      if (!post.video_url) {
        if (!post.audio_url) throw new Error('audio_url छैन')
        const mp4 = await makeMp4(post.audio_url, log, platform)
        const filename = `video/${post.digest_id || post.id}-${Date.now().toString(36)}.mp4`
        post.video_url = await uploadVideo(db, bucket, filename, mp4)
      }
      const published = await postToFacebook(env, post, post.video_url, cfg, log)
      await dbFetch(db, 'social_posts', {
        method: 'PATCH',
        query: `?id=eq.${encodeURIComponent(post.id)}`,
        body: {
          status: 'posted', video_url: post.video_url, provider_post_id: published.id,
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
    counts, platform, facebookReady: facebookConfig(env).ready,
    quietHours: { ...quiet, breaking, blocked: quiet.active && !breaking }
  }
}
