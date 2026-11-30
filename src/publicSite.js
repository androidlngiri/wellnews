/**
 * WellNews — Public Site (सार्वजनिक साइट)
 * केवल प्रकाशित समाचारहरू मात्र देखिन्छन्।
 * सबै देखिने कपी/कन्फिग Supabase app_config.site बाट; कोडमा कुनै कपी छैन।
 */

import {
  STORIES, byId, bus, SITE, DIGEST_LABELS as CFG_DIGEST_LABELS, TTS_CONFIG,
  getAppState, setAppState, subscribeNewsletter
} from './data.js'
import { nepaliDigits, nepaliDateFull, nepaliDateShort, nepaliClock } from './nepali-date.js'

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/* ---------- Config helpers: absent key => true empty string ---------- */
function lookup(obj, path) {
  return String(path).split('.').reduce((v, k) => (v && typeof v === 'object') ? v[k] : undefined, obj)
}
function t(key, fallback = '') {
  const v = lookup(SITE, key)
  return v === undefined || v === null ? fallback : v
}
const cfg = key => { const v = t(key); return typeof v === 'string' || typeof v === 'number' ? String(v) : '' }
const cfgList = key => { const v = t(key); return Array.isArray(v) ? v : [] }
const brand = () => cfg('brandLatin') || cfg('brand')
const digestLabel = kind => {
  const v = CFG_DIGEST_LABELS[kind]
  return typeof v === 'string' || typeof v === 'number' ? String(v) : ''
}
const toNepaliDigits = nepaliDigits
const nepaliDateStr = nepaliDateFull
const nepaliYear = () => nepaliDateShort().split(' ').pop() || ''
const fill = (template, vars = {}) => {
  let out = String(template || '')
  for (const [key, value] of Object.entries(vars)) out = out.split(`{${key}}`).join(String(value))
  return out
}

/** समाचार कहिले प्रकाशित भयो — वास्तविक published_at, नेपाल समय (बि.सं.) */
function publishedStr(story, withDate = false) {
  const pub = story?.pub
  if (!pub) return cfg('fallback.noStory')
  const date = nepaliDateShort(pub)
  const time = nepaliClock(pub)
  if (!date || !time) return cfg('fallback.noStory')
  const dayMonth = date.split(' ').slice(0, 2).join(' ')
  if (date === nepaliDateShort()) return [cfg('sections.today'), time].filter(Boolean).join(' ')
  if (date === nepaliDateShort(Date.now() - 86400000)) return [cfg('sections.yesterday'), time].filter(Boolean).join(' ')
  return `${withDate ? date : dayMonth}, ${time}`
}

/** कति समयअघि प्रकाशित — वास्तविक published_at बाट, सबै लेबल app_config.site.timeAgo बाट */
function agoStr(pub) {
  if (!pub) return ''
  const diff = Date.now() - Date.parse(pub)
  if (!Number.isFinite(diff) || diff < 0) return ''
  const minutes = Math.floor(diff / 60000)
  if (minutes < 1) return cfg('timeAgo.justNow')
  if (minutes < 60) return fill(cfg('timeAgo.minutes'), { n: toNepaliDigits(minutes) })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return fill(cfg('timeAgo.hours'), { n: toNepaliDigits(hours) })
  const days = Math.floor(hours / 24)
  if (days < 30) return fill(cfg('timeAgo.days'), { n: toNepaliDigits(days) })
  const months = Math.floor(days / 30)
  if (months < 12) return fill(cfg('timeAgo.months'), { n: toNepaliDigits(months) })
  return fill(cfg('timeAgo.years'), { n: toNepaliDigits(Math.floor(days / 365)) })
}

function pubWithAgo(story, withDate = false) {
  return [publishedStr(story, withDate), agoStr(story?.pub)].filter(Boolean).join(' · ')
}

function publishedStories() { return STORIES.filter(s => s.st === 5) }
function agentName(s) { return byId[s.a]?.name || cfg('fallback.byline') }
function readTime(s) {
  const words = s.w || ((s.body || '').split(/\s+/).filter(Boolean).length)
  return Math.max(1, Math.round(words / 180))
}
function excerpt(s, n = 220) {
  const body = (s.body || '').replace(/\s+/g, ' ').trim()
  if (body) return body.length > n ? body.slice(0, n).trim() + '…' : body
  const beat = s.b ? ` — ${s.b}` : ''
  const note = cfg('fallback.excerpt') ? ` ${cfg('fallback.excerpt')}` : ''
  return `${s.t}${beat}${note}`
}
/** सुन्नका लागि छोटो सारांश (पहिलो २–३ वाक्य) */
function summaryFor(s, max = 480) {
  const body = (s.body || '').replace(/\s+/g, ' ').trim()
  if (!body) return s.t
  const sentences = body.split(/(?<=[।?!])\s+/).filter(Boolean)
  let out = ''
  for (const sent of sentences) {
    if ((out + ' ' + sent).trim().length > max && out) break
    out = (out + ' ' + sent).trim()
  }
  return out || body.slice(0, max)
}

// ---------- अडियो बुलेटिन (फटाफट / बिहान / साँझ) ----------
let DIGESTS = []
const digestById = Object.create(null)
const digestSlotHtml = () => '<div id="digestSlot" class="pubsite-digest-slot" aria-live="polite"></div>'

function digestIsFresh(d) {
  const t = Date.parse(d?.created_at || '')
  return Number.isFinite(t) && Date.now() - t < 45 * 60_000
}

function fatafatBlock(d) {
  const headlines = (d.headlines || []).slice(0, 5)
  const dur = fmtTime(d.duration_seconds)
  const freshMark = digestIsFresh(d) ? (digestLabel('new') || cfg('sections.newBadge')) : ''
  return `
    <section class="pubsite-fatafat ${digestIsFresh(d) ? 'fresh' : ''}">
      <div class="pubsite-fatafat-head">
        <span class="pubsite-fatafat-mark">${esc(freshMark || '◆')}</span>
        <div class="pubsite-fatafat-title">
          <b>${esc(digestLabel('fatafat'))}</b>
          <span>${esc(pubWithAgo({ pub: d.created_at }))} · ${toNepaliDigits(d.headline_count || headlines.length)} ${esc(cfg('sections.news'))}</span>
        </div>
        <button class="pubsite-fatafat-play" data-digest="${esc(d.id)}">▶ ${dur} ${esc(cfg('sections.listen'))}</button>
      </div>
      ${headlines.length ? `
      <ol class="pubsite-fatafat-list">
        ${headlines.map((h, i) => `<li><span>${toNepaliDigits(i + 1)}</span>${esc(h)}</li>`).join('')}
      </ol>` : ''}
    </section>
  `
}

function dailyDigestCard(d) {
  const label = digestLabel(d.kind)
  const icon = cfg(`digestIcons.${d.kind}`)
  const dur = fmtTime(d.duration_seconds)
  return `
    <article class="pubsite-digest-card">
      <div class="pubsite-digest-icon">${esc(icon)}</div>
      <div class="pubsite-digest-body">
        <span class="pubsite-kicker">${esc(label)}</span>
        <h3>${esc(d.title || label)} · ${esc(pubWithAgo({ pub: d.created_at }))}</h3>
        <p>${toNepaliDigits(d.headline_count || (d.headlines || []).length)} ${esc(cfg('sections.news'))} · ${dur}</p>
        <div class="pubsite-digest-actions">
          <button class="pubsite-digest-play" data-digest="${esc(d.id)}">▶ ${esc(cfg('sections.listen'))}</button>
          <a class="pubsite-digest-dl" href="${esc(d.audio_url)}" download>↓ ${esc(cfg('sections.download'))}</a>
        </div>
      </div>
    </article>
  `
}

/** पछिल्लो २४ घण्टाका सबै बुलेटिन — कपी app_config.site.audioLibrary बाट */
function audioLibraryBlock(digests) {
  const lib = (typeof SITE.audioLibrary === 'object' && SITE.audioLibrary) ? SITE.audioLibrary : {}
  const label = key => typeof lib[key] === 'string' || typeof lib[key] === 'number' ? String(lib[key]) : ''
  const rows = digests.map(d => `
    <li class="pubsite-library-item">
      <span class="pubsite-library-kind">${esc(digestLabel(d.kind) || label('title'))}</span>
      <div class="pubsite-library-main">
        <b>${esc(d.title || digestLabel(d.kind))}</b>
        <span>${esc(pubWithAgo({ pub: d.created_at }))} · ${toNepaliDigits(d.headline_count || (d.headlines || []).length)} ${esc(cfg('sections.news'))} · ${fmtTime(d.duration_seconds)}</span>
      </div>
      <div class="pubsite-library-actions">
        <button class="pubsite-digest-play" data-digest="${esc(d.id)}">▶ ${esc(label('listen') || cfg('sections.listen'))}</button>
        <a class="pubsite-digest-dl" href="${esc(d.audio_url)}" download>↓ ${esc(label('download') || cfg('sections.download'))}</a>
      </div>
    </li>`).join('')
  return `
    <section class="pubsite-audio-library" id="audioLibrary">
      <div class="pubsite-daily-head"><h2>${esc(label('title'))}</h2><span>${esc(label('subtitle'))}</span></div>
      ${rows ? `<ol class="pubsite-library-list">${rows}</ol>` : `<p class="pubsite-library-empty">${esc(label('empty'))}</p>`}
    </section>
  `
}

function fillDigests() {
  const slot = document.getElementById('digestSlot')
  if (!slot) return
  const fatafat = DIGESTS.find(d => d.kind === 'fatafat')
  const daily = DIGESTS.filter(d => d.kind === 'morning' || d.kind === 'evening').slice(0, 2)
  if (!fatafat && !daily.length) { slot.innerHTML = ''; return }
  slot.innerHTML = `
    ${fatafat ? fatafatBlock(fatafat) : ''}
    ${daily.length ? `
      <section class="pubsite-daily-digests">
        <div class="pubsite-daily-head"><h2>${esc(cfg('sections.dailyDigest'))}</h2><span>${esc(cfg('sections.dailyDigestSub'))}</span></div>
        <div class="pubsite-digest-grid">${daily.map(dailyDigestCard).join('')}</div>
      </section>` : ''}
    ${DIGESTS.length ? audioLibraryBlock(DIGESTS) : ''}
  `
  slot.querySelectorAll('[data-digest]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation()
      const d = digestById[btn.dataset.digest]
      if (d) playDigest(d)
    })
  })
}

async function loadDigests() {
  try {
    const r = await fetch('/api/digest?library=1&limit=100', { cache: 'no-store' })
    if (!r.ok) throw new Error('digest ' + r.status)
    const j = await r.json()
    DIGESTS = Array.isArray(j.digests) ? j.digests : []
    Object.keys(digestById).forEach(k => delete digestById[k])
    DIGESTS.forEach(d => { digestById[d.id] = d })
  } catch {
    DIGESTS = []
  }
  fillDigests()
}

// ---------- Text-to-Speech (Gemini भावनात्मक नेपाली आवाज — /api/tts बाट मात्र) ----------
// ब्राउजर/Edge आवाज कहिल्यै प्रयोग हुँदैन; quota सकिएमा कन्फिग-आधारित सन्देश देखाइन्छ।

/* Preferences live in app_state (no localStorage). Values read at call time
   because TTS_CONFIG / SITE are filled after module evaluation by loadData(). */
const voiceIds = () => {
  const v = TTS_CONFIG.voices
  if (Array.isArray(v)) return v.map(x => typeof x === 'string' ? x : x?.id).filter(Boolean)
  if (v?.gemini) return Object.keys(v.gemini)
  if (v?.edge) return Object.keys(v.edge)
  return [] // कुनै आवाज कन्फिग नभए खाली — कडा कोडमा कपी/डेमो छैन
}
const voiceLabel = id => cfg(`tts.gender${id.charAt(0).toUpperCase()}${id.slice(1)}`)
const getMoods = () => {
  const m = TTS_CONFIG.moods
  if (Array.isArray(m)) {
    return m.map(x => typeof x === 'string' ? x : (x?.id || x?.key || x?.name)).filter(Boolean)
  }
  return Object.keys(m || {})
}
const getMoodLabel = id => {
  const m = TTS_CONFIG.moods
  const val = Array.isArray(m)
    ? m.find(x => (typeof x === 'string' ? x : (x?.id || x?.key || x?.name)) === id)
    : m?.[id]
  return typeof val === 'string' ? val : (val?.label || '')
}
const getSpeeds = () => Array.isArray(TTS_CONFIG.speeds)
  ? TTS_CONFIG.speeds.filter(v => Number(v) > 0)
  : []
const defaultVoice = () => typeof TTS_CONFIG.defaultVoice === 'string' ? TTS_CONFIG.defaultVoice : (voiceIds()[0] || '')
const defaultMood = () => typeof TTS_CONFIG.defaultMood === 'string' ? TTS_CONFIG.defaultMood : (getMoods()[0] || '')

let ttsVoice = ''
let ttsMood = ''
let prefsPromise = null
function ensureTtsPrefs() {
  if (!prefsPromise) {
    prefsPromise = Promise.all([
      getAppState('tts.voice', ''),
      getAppState('tts.mood', '')
    ]).then(([v, m]) => {
      if (typeof v === 'string') ttsVoice = v
      if (typeof m === 'string') ttsMood = m
    }).catch(() => {})
  }
  return prefsPromise
}
ensureTtsPrefs()

function getPreferredVoice() { return voiceIds().includes(ttsVoice) ? ttsVoice : defaultVoice() }
function setPreferredVoice(v) {
  if (!voiceIds().includes(v)) return
  ttsVoice = v
  void setAppState('tts.voice', v)
}
function getPreferredMood() { return getMoods().includes(ttsMood) ? ttsMood : defaultMood() }
function setPreferredMood(m) {
  if (!getMoods().includes(m)) return
  ttsMood = m
  void setAppState('tts.mood', m)
}

// ब्राउजरभित्र पनि क्यास — एकै समाचार पटकपटक डाउनलोड हुँदैन (free quota बचत)
const audioCache = new Map()
const audioCacheKey = (text, voice, mood) => `${voice}|${mood}|${text.slice(0, 400)}`

let ttsBar = null
let audioEl = null
let audioUrl = null
let ttsMode = null // 'audio' (Gemini) | 'digest' (पूर्व-निर्मित Gemini MP3)

function ensureTtsBar() {
  if (ttsBar) return ttsBar
  ttsBar = document.createElement('div')
  ttsBar.className = 'pubsite-ttsbar'
  ttsBar.innerHTML = `
    <div class="pubsite-ttsbar-art">${esc(cfg('icons.audio'))}</div>
    <div class="pubsite-ttsbar-info">
      <div class="pubsite-ttsbar-line">
        <b class="pubsite-ttsbar-title">${esc(cfg('tts.barTitle'))}</b>
        <span class="pubsite-ttsbar-badge" hidden></span>
      </div>
      <div class="pubsite-ttsbar-progress"><i class="pubsite-ttsbar-fill"></i></div>
      <div class="pubsite-ttsbar-meta">
        <span class="pubsite-ttsbar-time">${toNepaliDigits('0:00 / 0:00')}</span>
        <span class="pubsite-ttsbar-sub">${esc(cfg('tts.voice'))}</span>
      </div>
    </div>
    <div class="pubsite-ttsbar-controls">
      <button class="pubsite-ttsbar-btn sm" data-tts="back" title="${esc(cfg('tts.back'))}">↺</button>
      <button class="pubsite-ttsbar-btn" data-tts="toggle" title="${esc(cfg('tts.toggle'))}">▶</button>
      <button class="pubsite-ttsbar-btn sm" data-tts="forward" title="${esc(cfg('tts.forward'))}">↻</button>
      <button class="pubsite-ttsbar-btn txt" data-tts="speed" title="${esc(cfg('tts.speed'))}">${toNepaliDigits(String(getSpeeds()[0] || ''))}×</button>
      <button class="pubsite-ttsbar-btn txt" data-tts="transcript" title="${esc(cfg('tts.transcriptTitle'))}">${esc(cfg('tts.transcript'))}</button>
      <a class="pubsite-ttsbar-btn" data-tts="download" href="#" download title="${esc(cfg('tts.download'))}" hidden>↓</a>
      <button class="pubsite-ttsbar-btn sm" data-tts="stop" title="${esc(cfg('tts.close'))}">✕</button>
    </div>
  `
  document.body.appendChild(ttsBar)
  ttsBar.querySelector('[data-tts="toggle"]').addEventListener('click', togglePlayback)
  ttsBar.querySelector('[data-tts="back"]').addEventListener('click', () => skip(-10))
  ttsBar.querySelector('[data-tts="forward"]').addEventListener('click', () => skip(10))
  ttsBar.querySelector('[data-tts="speed"]').addEventListener('click', cycleSpeed)
  ttsBar.querySelector('[data-tts="transcript"]').addEventListener('click', toggleTranscript)
  ttsBar.querySelector('[data-tts="stop"]').addEventListener('click', stopTts)
  return ttsBar
}

const fmtTime = sec => {
  const s = Math.max(0, Math.floor(Number(sec) || 0))
  return `${toNepaliDigits(Math.floor(s / 60))}:${toNepaliDigits(String(s % 60).padStart(2, '0'))}`
}

function setBar({ on, title, sub, toggle, badge, progress, time, download }) {
  const bar = ensureTtsBar()
  if (typeof on === 'boolean') bar.classList.toggle('on', on)
  const t = bar.querySelector('.pubsite-ttsbar-title')
  const s = bar.querySelector('.pubsite-ttsbar-sub')
  const b = bar.querySelector('[data-tts="toggle"]')
  if (title != null) t.textContent = title
  if (sub != null) s.textContent = sub
  if (toggle != null) { b.textContent = toggle; b.disabled = toggle === '⏳' }

  const badgeEl = bar.querySelector('.pubsite-ttsbar-badge')
  if (badge != null) {
    badgeEl.textContent = badge
    badgeEl.hidden = !badge
  }
  const fill = bar.querySelector('.pubsite-ttsbar-fill')
  if (progress != null) {
    fill.style.width = `${Math.max(0, Math.min(1, progress)) * 100}%`
    bar.classList.remove('waiting')
  } else if (progress === null) {
    fill.style.width = '0%'
    bar.classList.add('waiting')
  }
  if (time != null) bar.querySelector('.pubsite-ttsbar-time').textContent = time
  const dl = bar.querySelector('[data-tts="download"]')
  if (download) { dl.href = download; dl.hidden = false }
  else { dl.removeAttribute('href'); dl.hidden = true }
}

function togglePlayback() {
  const btn = ttsBar?.querySelector('[data-tts="toggle"]')
  if (!audioEl || (ttsMode !== 'audio' && ttsMode !== 'digest')) return
  if (audioEl.paused) { audioEl.play().catch(() => {}); if (btn) btn.textContent = '⏸' }
  else { audioEl.pause(); if (btn) btn.textContent = '▶' }
}

function skip(seconds) {
  if (!audioEl) return
  if ((ttsMode === 'audio' || ttsMode === 'digest') && Number.isFinite(audioEl.duration)) {
    audioEl.currentTime = Math.max(0, Math.min(audioEl.duration, audioEl.currentTime + seconds))
  }
}

let speedIndex = 0
function cycleSpeed() {
  const speeds = getSpeeds()
  if (!speeds.length) return
  speedIndex = (speedIndex + 1) % speeds.length
  const rate = speeds[speedIndex]
  if (audioEl) audioEl.playbackRate = rate
  const btn = ttsBar?.querySelector('[data-tts="speed"]')
  if (btn) btn.textContent = `${toNepaliDigits(String(rate))}×`
}

/** Gemini उपलब्ध नभए कन्फिग-आधारित सन्देश — कुनै रोबोट/ब्राउजर आवाज छैन */
function ttsUnavailable(title) {
  stopTts()
  setBar({
    on: true,
    title: title || cfg('tts.news'),
    sub: cfg('tts.unavailable') || '',
    badge: '',
    progress: 0,
    time: '— / —',
    toggle: '▶'
  })
}

function stopTts() {
  if (audioEl) { try { audioEl.pause() } catch { /* ignore */ } audioEl = null }
  if (audioUrl) { try { URL.revokeObjectURL(audioUrl) } catch { /* ignore */ } audioUrl = null }
  ttsMode = null
  closeTranscript()
  if (ttsBar) {
    ttsBar.classList.remove('on', 'waiting')
    ttsBar.querySelector('.pubsite-ttsbar-fill').style.width = '0%'
    ttsBar.querySelector('.pubsite-ttsbar-time').textContent = toNepaliDigits('0:00 / 0:00')
    const badge = ttsBar.querySelector('.pubsite-ttsbar-badge')
    badge.hidden = true
    badge.textContent = ''
    const b = ttsBar.querySelector('[data-tts="toggle"]')
    if (b) { b.textContent = '▶'; b.disabled = false }
    const dl = ttsBar.querySelector('[data-tts="download"]')
    dl.hidden = true
    dl.removeAttribute('href')
  }
}

// ---------- लिखित पाठ (transcript) ----------
let transcriptPanel = null
let transcriptText = ''
let transcriptTitle = ''
let transcriptSpans = []

function ensureTranscriptPanel() {
  if (transcriptPanel) return transcriptPanel
  transcriptPanel = document.createElement('div')
  transcriptPanel.className = 'pubsite-transcript'
  transcriptPanel.innerHTML = `
    <div class="pubsite-transcript-head">
      <b class="pubsite-transcript-title"></b>
      <button class="pubsite-transcript-close" title="${esc(cfg('tts.close'))}">✕</button>
    </div>
    <div class="pubsite-transcript-body"></div>
  `
  document.body.appendChild(transcriptPanel)
  transcriptPanel.querySelector('.pubsite-transcript-close').addEventListener('click', closeTranscript)
  return transcriptPanel
}

function setTranscript(text, title) {
  transcriptText = String(text || '')
  transcriptTitle = String(title || cfg('tts.news'))
  transcriptSpans = []
  if (transcriptPanel) transcriptPanel.classList.remove('on')
}

function renderTranscript() {
  const panel = ensureTranscriptPanel()
  panel.querySelector('.pubsite-transcript-title').textContent = transcriptTitle
  const body = panel.querySelector('.pubsite-transcript-body')
  const sentences = transcriptText.split(/(?<=[।?!])\s+/).filter(Boolean)
  body.innerHTML = sentences.map(s => `<span class="pubsite-transcript-sent">${esc(s)}</span>`).join(' ')
  transcriptSpans = [...body.querySelectorAll('.pubsite-transcript-sent')]
  panel.classList.add('on')
  const btn = ttsBar?.querySelector('[data-tts="transcript"]')
  if (btn) btn.classList.add('on')
}

function toggleTranscript() {
  if (!transcriptPanel || !transcriptPanel.classList.contains('on')) renderTranscript()
  else closeTranscript()
}

function closeTranscript() {
  if (transcriptPanel) transcriptPanel.classList.remove('on')
  const btn = ttsBar?.querySelector('[data-tts="transcript"]')
  if (btn) btn.classList.remove('on')
}

function highlightTranscript(progress = 0) {
  if (!transcriptSpans.length || !transcriptPanel?.classList.contains('on')) return
  const idx = Math.min(transcriptSpans.length - 1, Math.max(0, Math.floor(progress * transcriptSpans.length)))
  transcriptSpans.forEach((el, i) => el.classList.toggle('on', i === idx))
}

async function speak(text, title, moodOverride) {
  stopTts()
  const voice = getPreferredVoice()
  const mood = getMoods().includes(moodOverride) ? moodOverride : getPreferredMood()
  const label = getMoodLabel(mood)
  const voiceLabelText = voiceLabel(voice)
  const sub = [label, voiceLabelText, cfg('tts.voice'), cfg('tts.preparing')].filter(Boolean).join(' · ')
  setBar({
    on: true,
    title: title || cfg('tts.news'),
    sub,
    badge: cfg('tts.news'),
    progress: null,
    time: toNepaliDigits('0:00 / 0:00'),
    toggle: '⏳'
  })
  setTranscript(`${title || cfg('tts.news')}। ${text}`, title)
  let credit = ''
  try {
    const ck = audioCacheKey(text, voice, mood)
    let blob = audioCache.get(ck)
    if (!blob) {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, voice, mood })
      })
      if (!res.ok) throw new Error('tts ' + res.status)
      credit = res.headers.get('x-tts-credit') || ''
      blob = await res.blob()
      if (!blob || !blob.size) throw new Error('empty audio')
      if (audioCache.size > 20) audioCache.delete(audioCache.keys().next().value)
      audioCache.set(ck, blob)
    }
    audioUrl = URL.createObjectURL(blob)
    audioEl = new Audio(audioUrl)
    audioEl.playbackRate = getSpeeds()[speedIndex] || 1
    ttsMode = 'audio'
    audioEl.onended = () => {
      if (ttsMode === 'audio') { ttsMode = null; if (ttsBar) ttsBar.classList.remove('on') }
    }
    audioEl.ontimeupdate = () => {
      const dur = audioEl.duration || 0
      setBar({
        progress: dur ? audioEl.currentTime / dur : 0,
        time: `${fmtTime(audioEl.currentTime)} / ${fmtTime(dur)}`
      })
      highlightTranscript(dur ? audioEl.currentTime / dur : 0)
    }
    audioEl.onerror = () => ttsUnavailable(title || cfg('tts.news'))
    setBar({ sub: [label, voiceLabelText, cfg('tts.voice'), credit].filter(Boolean).join(' · '), toggle: '⏸' })
    await audioEl.play()
  } catch {
    // Gemini उपलब्ध भएन → कन्फिग-आधारित सन्देश; Edge/ब्राउजर आवाज कहिल्यै होइन
    ttsUnavailable(title || cfg('tts.news'))
  }
}

/** पहिले नै तयार गरिएको MP3 बुलेटिन बजाउँछ */
async function playDigest(digest) {
  stopTts()
  const script = String(digest.script || (digest.headlines || []).join('। ') || digest.title || '')
  const dur = Number(digest.duration_seconds) || 0
  ttsMode = 'digest'
  setBar({
    on: true,
    title: digest.title || cfg('tts.news'),
    sub: [toNepaliDigits(digest.headline_count || (digest.headlines || []).length || 0), cfg('sections.news'), cfg('tts.voice')].filter(Boolean).join(' · '),
    badge: digestLabel(digest.kind),
    progress: null,
    time: `${fmtTime(0)} / ${fmtTime(dur)}`,
    download: digest.audio_url,
    toggle: '⏳'
  })
  setTranscript(script, digest.title)
  audioEl = new Audio(digest.audio_url)
  audioEl.preload = 'metadata'
  audioEl.playbackRate = getSpeeds()[speedIndex] || 1
  audioEl.onloadedmetadata = () => {
    const d = Number.isFinite(audioEl.duration) ? audioEl.duration : dur
    setBar({ time: `${fmtTime(0)} / ${fmtTime(d)}` })
  }
  audioEl.ontimeupdate = () => {
    const d = Number.isFinite(audioEl.duration) ? audioEl.duration : dur
    const p = d ? audioEl.currentTime / d : 0
    setBar({ progress: p, time: `${fmtTime(audioEl.currentTime)} / ${fmtTime(d)}` })
    highlightTranscript(p)
  }
  audioEl.onended = () => {
    if (ttsMode === 'digest') { ttsMode = null; setBar({ on: false, toggle: '▶' }) }
  }
  audioEl.onerror = () => ttsUnavailable(digest.title || cfg('tts.news'))
  try {
    await audioEl.play()
    setBar({ toggle: '⏸' })
  } catch {
    setBar({ toggle: '▶' })
  }
}

// ---------- Reusable partials ----------
function shareLinks(story) {
  const text = encodeURIComponent(story.t)
  const tw = cfg('shareUrl')
  const wa = cfg('social.whatsapp')
  return `
    ${tw ? `<a class="pubsite-action-btn" href="${esc(tw + text)}" target="_blank" rel="noopener">${esc(cfg('social.twitterLabel'))} ${esc(cfg('sections.share'))}</a>` : ''}
    ${wa ? `<a class="pubsite-action-btn" href="${esc(wa + text)}" target="_blank" rel="noopener">${esc(cfg('social.whatsappLabel'))}</a>` : ''}
  `
}

// ---------- Full article reader (modal) ----------
function openReader(story) {
  stopTts()
  const summary = summaryFor(story)
  const overlay = document.createElement('div')
  overlay.className = 'pubsite-reader-overlay'
  overlay.innerHTML = `
    <div class="pubsite-reader" role="dialog" aria-modal="true" aria-label="${esc(story.t)}">
      <button class="pubsite-reader-close" aria-label="${esc(cfg('sections.close'))}">${esc(cfg('sections.closeIcon') || '✕')}</button>
      <div class="pubsite-reader-top">
        <span class="pubsite-kicker">${esc(story.b)}</span>
        <h1 class="pubsite-reader-title">${esc(story.t)}</h1>
        <div class="pubsite-byline">
          <span class="pubsite-byline-name">${esc(agentName(story))}</span>
          <span class="pubsite-dot">•</span>
          <span title="${esc(story.pub || '')}">${esc(pubWithAgo(story, true))}</span>
          <span class="pubsite-dot">•</span>
          <span>${toNepaliDigits(readTime(story))} ${esc(cfg('sections.readTime'))}</span>
        </div>
      </div>

      <div class="pubsite-listen-card">
        <div class="pubsite-listen-text">
          <b>${esc(cfg('icons.listen'))} ${esc(cfg('sections.listenThis'))}</b>
          <span>${esc(cfg('sections.listenDesc'))}</span>
        </div>
        <div class="pubsite-voice-toggle" role="group" aria-label="${esc(cfg('sections.voiceSelect'))}">
          ${voiceIds().map(v => `<button data-voice="${esc(v)}" class="${getPreferredVoice() === v ? 'on' : ''}">${esc(voiceLabel(v))}</button>`).join('')}
        </div>
        <div class="pubsite-mood-toggle" role="group" aria-label="${esc(cfg('sections.moodSelect'))}">
          ${getMoods().map(m => `<button data-mood="${esc(m)}" class="${getPreferredMood() === m ? 'on' : ''}">${esc(getMoodLabel(m))}</button>`).join('')}
        </div>
        <button class="pubsite-listen-btn" data-listen="summary">▶ ${esc(cfg('sections.listenSummary'))}</button>
        <button class="pubsite-listen-btn ghost" data-listen="full">${esc(cfg('sections.listenFull'))}</button>
      </div>

      <div class="pubsite-reader-body">${esc(story.body || excerpt(story, 10000)).replace(/\n/g, '</p><p>').replace(/^/, '<p>').replace(/$/, '</p>')}</div>

      <div class="pubsite-reader-actions">
        <button class="pubsite-action-btn" data-copy="${esc(story.body || story.t)}">${esc(cfg('icons.copy'))} ${esc(cfg('sections.copyText'))}</button>
        ${shareLinks(story)}
        ${story.url ? `<a class="pubsite-action-btn" href="${esc(story.url)}" target="_blank" rel="noopener">${esc(cfg('sections.source'))} →</a>` : ''}
      </div>
    </div>
  `
  document.body.appendChild(overlay)
  document.body.style.overflow = 'hidden'

  const close = () => {
    stopTts()
    overlay.remove()
    document.body.style.overflow = ''
    document.removeEventListener('keydown', onKey)
  }
  const onKey = (e) => { if (e.key === 'Escape') close() }
  overlay.querySelector('.pubsite-reader-close').addEventListener('click', close)
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close() })
  document.addEventListener('keydown', onKey)

  overlay.querySelectorAll('[data-voice]').forEach(b => {
    b.addEventListener('click', () => {
      setPreferredVoice(b.dataset.voice)
      overlay.querySelectorAll('[data-voice]').forEach(x => x.classList.toggle('on', x === b))
    })
  })
  overlay.querySelectorAll('[data-mood]').forEach(b => {
    b.addEventListener('click', () => {
      setPreferredMood(b.dataset.mood)
      overlay.querySelectorAll('[data-mood]').forEach(x => x.classList.toggle('on', x === b))
    })
  })

  overlay.querySelector('[data-listen="summary"]')?.addEventListener('click', () => speak(summary, story.t))
  overlay.querySelector('[data-listen="full"]')?.addEventListener('click', () => speak(`${story.t}. ${story.body || summary}`, story.t))

  overlay.querySelector('[data-copy]')?.addEventListener('click', async (e) => {
    try {
      await navigator.clipboard.writeText(e.currentTarget.dataset.copy)
      e.currentTarget.textContent = `✓ ${cfg('sections.copyDone')}`
      setTimeout(() => { e.currentTarget.textContent = `${cfg('icons.copy')} ${cfg('sections.copyText')}` }, 1600)
    } catch { /* ignore */ }
  })
}

function leadBlock(s) {
  return `
    <article class="pubsite-lead" data-id="${esc(s.id)}" data-beat="${esc(s.b)}">
      <span class="pubsite-kicker">${esc(s.b)}</span>
      <h1 class="pubsite-lead-title">${esc(s.t)}</h1>
      <p class="pubsite-lead-dek">${esc(excerpt(s, 320))}</p>
      <div class="pubsite-byline">
        <span class="pubsite-byline-name">${esc(agentName(s))}</span>
        <span class="pubsite-dot">•</span>
        <span>${esc(pubWithAgo(s))}</span>
        <span class="pubsite-dot">•</span>
        <span>${toNepaliDigits(readTime(s))} ${esc(cfg('sections.readTime'))}</span>
      </div>
      <div class="pubsite-lead-actions">
        <button class="pubsite-readmore" data-id="${esc(s.id)}">${esc(cfg('sections.readFull'))} →</button>
        <button class="pubsite-listen-mini" data-speak="${esc(s.id)}" title="${esc(cfg('sections.listenSummary'))}">${esc(cfg('icons.listen'))} ${esc(cfg('sections.listen'))}</button>
      </div>
    </article>
  `
}

function cardBlock(s) {
  return `
    <article class="pubsite-card" data-id="${esc(s.id)}" data-beat="${esc(s.b)}">
      <span class="pubsite-kicker">${esc(s.b)}</span>
      <h2 class="pubsite-card-title">${esc(s.t)}</h2>
      <p class="pubsite-card-dek">${esc(excerpt(s, 150))}</p>
      <div class="pubsite-byline">
        <span class="pubsite-byline-name">${esc(agentName(s))}</span>
        <span class="pubsite-dot">•</span>
        <span>${esc(pubWithAgo(s))}</span>
        <span class="pubsite-dot">•</span>
        <span>${toNepaliDigits(readTime(s))} ${esc(cfg('sections.readTime'))}</span>
      </div>
      <div class="pubsite-card-actions">
        <button class="pubsite-readmore sm" data-id="${esc(s.id)}">${esc(cfg('sections.readMore'))} →</button>
        <button class="pubsite-listen-mini" data-speak="${esc(s.id)}" title="${esc(cfg('sections.listenSummary'))}">${esc(cfg('icons.listen'))}</button>
      </div>
    </article>
  `
}

function sideItem(s, i) {
  return `
    <li class="pubsite-side-item" data-id="${esc(s.id)}" data-beat="${esc(s.b)}">
      <span class="pubsite-side-num">${toNepaliDigits(i + 1)}</span>
      <div>
        <h3 class="pubsite-side-title">${esc(s.t)}</h3>
        <span class="pubsite-side-meta">${esc(s.b)} · ${esc(pubWithAgo(s))} · ${toNepaliDigits(readTime(s))} ${esc(cfg('sections.readTime'))}</span>
      </div>
    </li>
  `
}

function header(beats, activeBeat) {
  return `
    <header class="pubsite-header">
      <div class="pubsite-utility">
        <div class="pubsite-utility-inner">
          <span class="pubsite-utility-date">${nepaliDateStr()}</span>
          <div class="pubsite-utility-links">
            ${cfgList('headerLinks').map(l => `<a href="${esc(l.href || '#')}"${l.beat !== undefined ? ` data-beat="${esc(l.beat)}"` : ''}>${esc(l.label)}</a>`).join('')}
          </div>
        </div>
      </div>

      <div class="pubsite-masthead">
        <a href="/" class="pubsite-logo">${esc(brand())}</a>
        <div class="pubsite-tagline">${esc(cfg('tagline'))}</div>
      </div>

      <nav class="pubsite-navbar">
        <div class="pubsite-navbar-inner">
          <a href="#" class="pubsite-navlink ${activeBeat === 'all' ? 'on' : ''}" data-beat="all">${esc(cfg('sections.home'))}</a>
          ${beats.map(b => `<a href="#" class="pubsite-navlink ${activeBeat === b ? 'on' : ''}" data-beat="${esc(b)}">${esc(b)}</a>`).join('')}
          <div class="pubsite-searchbox">
            <span class="pubsite-searchicon">${esc(cfg('icons.search'))}</span>
            <input type="search" id="pubSearch" placeholder="${esc(cfg('sections.searchPlaceholder'))}" aria-label="${esc(cfg('sections.search'))}" />
          </div>
        </div>
      </nav>
    </header>
  `
}

function footer() {
  return `
    <footer class="pubsite-footer" id="footer">
      <div class="pubsite-footer-inner">
        <div class="pubsite-footer-brand">
          <span class="pubsite-logo sm">${esc(brand())}</span>
          <p>${esc(cfg('note'))}</p>
          <p class="pubsite-footer-note">${esc(cfg('email'))} · ${esc(cfg('address'))}</p>
        </div>
        ${cfgList('footerColumns').map(col => `
          <div class="pubsite-footer-col">
            <h4>${esc(col.title)}</h4>
            ${(Array.isArray(col.lines) ? col.lines : []).map(line => `<p>${esc(line)}</p>`).join('')}
            ${(Array.isArray(col.links) ? col.links : []).map(link => `<p><a href="${esc(link.url)}" target="_blank" rel="noopener">${esc(link.label)}</a></p>`).join('')}
          </div>`).join('')}
      </div>
      <div class="pubsite-copyright">
        © ${nepaliYear()} ${esc(brand())} · ${esc(cfg('copyright'))}
      </div>
    </footer>
  `
}

function subscribeBlock() {
  return `
    <div class="pubsite-subscribe">
      <input type="email" placeholder="${esc(cfg('cta.placeholder'))}" id="pubEmail" aria-label="${esc(cfg('cta.emailLabel'))}" />
      <button class="pubsite-sub-btn" id="pubSubBtn">${esc(cfg('cta.button'))}</button>
    </div>
    <div class="pubsite-sub-msg" id="pubSubMsg"></div>
  `
}

// ---------- Main render ----------
export function renderPublicSite() {
  const stories = publishedStories()
  const beats = [...new Set(stories.map(s => s.b))].filter(Boolean)

  if (stories.length === 0) return renderWelcome(beats)

  const lead = stories[0]
  const rest = stories.slice(1)
  const sidebar = rest.slice(0, 5)
  const grid = rest.slice(5)

  return `
    <div class="pubsite">
      ${header(beats, 'all')}
      <main class="pubsite-main">
        ${digestSlotHtml()}
        <section class="pubsite-hero">
          ${leadBlock(lead)}
          <aside class="pubsite-sidebar">
            <div class="pubsite-sidebar-head">
              <h2>${esc(cfg('sections.freshUpdates'))}</h2>
              <span class="pubsite-live-dot"></span>
            </div>
            <ol class="pubsite-side-list">
              ${sidebar.map((s, i) => sideItem(s, i)).join('')}
            </ol>
          </aside>
        </section>

        ${grid.length ? `
        <section class="pubsite-section">
          <div class="pubsite-section-head"><h2>${esc(cfg('sections.moreNews'))}</h2></div>
          <div class="pubsite-grid">
            ${grid.map(cardBlock).join('')}
          </div>
        </section>` : ''}

        <section class="pubsite-cta">
          <div>
            <h2>${esc(cfg('cta.title'))}</h2>
            <p>${esc(cfg('cta.text'))}</p>
          </div>
          ${subscribeBlock()}
        </section>
      </main>
      ${footer()}
    </div>
  `
}

function renderWelcome(beats = []) {
  return `
    <div class="pubsite">
      ${header(beats, 'all')}
      <main class="pubsite-main">
        ${digestSlotHtml()}
        <div class="pubsite-welcome">
          <div class="pubsite-welcome-hero">
            <span class="pubsite-kicker">${esc(cfg('welcome.kicker'))}</span>
            <h1>${esc(cfg('welcome.title'))}</h1>
            <p class="pubsite-welcome-sub">${esc(cfg('welcome.sub'))}</p>
          </div>
          <div class="pubsite-welcome-grid">
            ${cfgList('welcome.features').map(f => `
              <div class="pubsite-welcome-card">
                <div class="pubsite-welcome-icon">${esc(f.icon)}</div>
                <h3>${esc(f.title)}</h3>
                <p>${esc(f.text)}</p>
              </div>`).join('')}
          </div>
          <div class="pubsite-welcome-cta">
            <h2>${esc(cfg('welcome.ctaTitle'))}</h2>
            <p>${esc(cfg('welcome.ctaText'))}</p>
            ${subscribeBlock()}
          </div>
        </div>
      </main>
      ${footer()}
    </div>
  `
}

// ---------- Mount ----------
export function mountPublicSite() {
  void ensureTtsPrefs()

  // Subscribe
  const subBtn = document.getElementById('pubSubBtn')
  if (subBtn) {
    subBtn.addEventListener('click', async () => {
      const email = document.getElementById('pubEmail')?.value?.trim()
      const msg = document.getElementById('pubSubMsg')
      if (!email || !email.includes('@')) {
        if (msg) { msg.textContent = cfg('cta.invalid'); msg.style.color = '#c0392b' }
        return
      }
      const ok = await subscribeNewsletter(email)
      if (msg) {
        msg.textContent = ok ? cfg('cta.success') : cfg('cta.failure')
        msg.style.color = ok ? '#1e8449' : '#c0392b'
      }
    })
  }

  // Search + beat filter (combined)
  let activeBeat = 'all'
  const applyFilter = () => {
    const q = (document.getElementById('pubSearch')?.value || '').toLowerCase().trim()
    document.querySelectorAll('.pubsite-lead, .pubsite-card, .pubsite-side-item').forEach(card => {
      const beat = card.dataset.beat || ''
      const matchBeat = activeBeat === 'all' || beat === activeBeat
      const matchSearch = !q || card.textContent.toLowerCase().includes(q)
      card.style.display = (matchBeat && matchSearch) ? '' : 'none'
    })
  }
  const searchInput = document.getElementById('pubSearch')
  if (searchInput) searchInput.addEventListener('input', applyFilter)

  document.querySelectorAll('.pubsite-navlink').forEach(a => {
    a.addEventListener('click', (e) => {
      e.preventDefault()
      activeBeat = a.dataset.beat
      document.querySelectorAll('.pubsite-navlink').forEach(x => x.classList.remove('on'))
      a.classList.add('on')
      applyFilter()
    })
  })

  // Read more
  document.querySelectorAll('.pubsite-readmore').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      const story = STORIES.find(s => s.id === btn.dataset.id)
      if (story) openReader(story)
    })
  })

  // Listen buttons (summary)
  document.querySelectorAll('[data-speak]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      const story = STORIES.find(s => s.id === btn.dataset.speak)
      if (story) speak(summaryFor(story), story.t)
    })
  })

  // Card / lead click opens reader
  document.querySelectorAll('.pubsite-lead, .pubsite-card, .pubsite-side-item').forEach(card => {
    card.style.cursor = 'pointer'
    card.addEventListener('click', (e) => {
      if (e.target.closest('a, button')) return
      const story = STORIES.find(s => s.id === card.dataset.id)
      if (story) openReader(story)
    })
  })

  // अडियो बुलेटिन लोड गर्छ (फटाफट + बिहान/साँझ)
  loadDigests()
}

// Auto-refresh when stories change
if (!window.__pubsiteWired) {
  window.__pubsiteWired = true
  bus.addEventListener('stories', () => {
    const main = document.querySelector('main')
    if (main && document.querySelector('.pubsite')) {
      const scrollY = window.scrollY
      main.innerHTML = renderPublicSite()
      mountPublicSite()
      window.scrollTo(0, scrollY)
    }
  })
}

// अडियो सर्टकट र हल्का अद्यावधिक
if (!window.__wnAudioWired) {
  window.__wnAudioWired = true
  document.addEventListener('keydown', e => {
    if (!ttsBar?.classList.contains('on')) return
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return
    if (e.code === 'Space') { e.preventDefault(); togglePlayback() }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); skip(-10) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); skip(10) }
    else if (e.key === 'Escape') stopTts()
  })
  setInterval(() => {
    if (document.querySelector('.pubsite')) loadDigests()
  }, 5 * 60_000)
}
