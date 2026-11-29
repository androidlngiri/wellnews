/**
 * WellNews — Public Site (सार्वजनिक साइट)
 * केवल प्रकाशित समाचारहरू मात्र देखिन्छन्।
 * पेशेवर समाचार-साइट लेआउट + ठूला अक्षर + समाचार सुन्ने (TTS) सुविधा।
 */

import { STAGES, STORIES, byId, bus } from './data.js'

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const NEPALI_DIGITS = '०१२३४५६७८९'
function toNepaliDigits(n) { return String(n).split('').map(d => NEPALI_DIGITS[+d] || d).join('') }
const NEPALI_WEEKDAYS = ['आइतबार', 'सोमबार', 'मङ्गलबार', 'बुधबार', 'बिहिबार', 'शुक्रबार', 'शनिबार']
const NEPALI_MONTHS = ['जनवरी', 'फेब्रुअरी', 'मार्च', 'अप्रिल', 'मे', 'जुन', 'जुलाई', 'अगस्ट', 'सेप्टेम्बर', 'अक्टोबर', 'नोभेम्बर', 'डिसेम्बर']
function nepaliDateStr(date) {
  const d = date || new Date()
  return `${NEPALI_WEEKDAYS[d.getDay()]}, ${toNepaliDigits(d.getDate())} ${NEPALI_MONTHS[d.getMonth()]} ${toNepaliDigits(d.getFullYear())}`
}
/** समाचार कहिले प्रकाशित भयो — वास्तविक published_at समय */
function publishedStr(s, withDate = false) {
  if (!s?.pub) return 'हालै'
  const d = new Date(s.pub)
  if (Number.isNaN(d.getTime())) return 'हालै'
  const now = new Date()
  const time = `${toNepaliDigits(d.getHours())}:${toNepaliDigits(String(d.getMinutes()).padStart(2, '0'))}`
  if (d.toDateString() === now.toDateString()) return `आज ${time}`
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (d.toDateString() === y.toDateString()) return `हिजो ${time}`
  if (withDate) return `${toNepaliDigits(d.getDate())} ${NEPALI_MONTHS[d.getMonth()]} ${toNepaliDigits(d.getFullYear())}, ${time}`
  return `${toNepaliDigits(d.getDate())} ${NEPALI_MONTHS[d.getMonth()]}, ${time}`
}

function publishedStories() { return STORIES.filter(s => s.st === 5) }
function agentName(s) { const a = byId[s.a]; return a ? a.name : 'वेलन्युज संवाददाता' }
function readTime(s) {
  const words = s.w || ((s.body || '').split(/\s+/).filter(Boolean).length)
  return Math.max(1, Math.round(words / 180))
}
function excerpt(s, n = 220) {
  const body = (s.body || '').replace(/\s+/g, ' ').trim()
  if (body) return body.length > n ? body.slice(0, n).trim() + '…' : body
  return `${s.t} — ${s.b} डेस्कबाट प्रकाशित समाचार।`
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
const DIGEST_LABELS = { fatafat: 'फटाफट', morning: 'बिहानको सारांश', evening: 'साँझको सारांश' }
const digestSlotHtml = () => '<div id="digestSlot" class="pubsite-digest-slot" aria-live="polite"></div>'

function digestIsFresh(d) {
  const t = Date.parse(d?.created_at || '')
  return Number.isFinite(t) && Date.now() - t < 45 * 60_000
}

function fatafatBlock(d) {
  const headlines = (d.headlines || []).slice(0, 5)
  const dur = fmtTime(d.duration_seconds)
  return `
    <section class="pubsite-fatafat ${digestIsFresh(d) ? 'fresh' : ''}">
      <div class="pubsite-fatafat-head">
        <span class="pubsite-fatafat-mark">${digestIsFresh(d) ? '● नयाँ' : '◆'}</span>
        <div class="pubsite-fatafat-title">
          <b>न्युज फटाफट</b>
          <span>${esc(publishedStr({ pub: d.created_at }))} · ${toNepaliDigits(d.headline_count || headlines.length)} समाचार</span>
        </div>
        <button class="pubsite-fatafat-play" data-digest="${esc(d.id)}">▶ ${dur} सुन्नुहोस्</button>
      </div>
      ${headlines.length ? `
      <ol class="pubsite-fatafat-list">
        ${headlines.map((h, i) => `<li><span>${toNepaliDigits(i + 1)}</span>${esc(h)}</li>`).join('')}
      </ol>` : ''}
    </section>
  `
}

function dailyDigestCard(d) {
  const label = DIGEST_LABELS[d.kind] || 'सारांश'
  const icon = d.kind === 'morning' ? '🌅' : '🌇'
  const dur = fmtTime(d.duration_seconds)
  return `
    <article class="pubsite-digest-card">
      <div class="pubsite-digest-icon">${icon}</div>
      <div class="pubsite-digest-body">
        <span class="pubsite-kicker">${esc(label)}</span>
        <h3>${esc(d.title || label)} · ${esc(publishedStr({ pub: d.created_at }))}</h3>
        <p>${toNepaliDigits(d.headline_count || (d.headlines || []).length)} समाचार · ${dur}</p>
        <div class="pubsite-digest-actions">
          <button class="pubsite-digest-play" data-digest="${esc(d.id)}">▶ सुन्नुहोस्</button>
          <a class="pubsite-digest-dl" href="${esc(d.audio_url)}" download>↓ MP3</a>
        </div>
      </div>
    </article>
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
        <div class="pubsite-daily-head"><h2>दैनिक सारांश</h2><span>५ मिनेटमा आजका मुख्य समाचार</span></div>
        <div class="pubsite-digest-grid">${daily.map(dailyDigestCard).join('')}</div>
      </section>` : ''}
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
    const r = await fetch('/api/digest?limit=12', { cache: 'no-store' })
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

// ---------- Text-to-Speech (नेपाली neural — Edge TTS via /api/tts) ----------
let browserVoice = null
function pickBrowserVoice() {
  if (!('speechSynthesis' in window)) return null
  const voices = window.speechSynthesis.getVoices()
  browserVoice =
    voices.find(v => /^ne([-_]|$)/i.test(v.lang)) ||
    voices.find(v => /nepali/i.test(v.name)) ||
    voices.find(v => /^hi([-_]|$)/i.test(v.lang)) || // देवनागरी उच्चारणको नजिकको विकल्प
    null
  return browserVoice
}
if ('speechSynthesis' in window) {
  pickBrowserVoice()
  window.speechSynthesis.onvoiceschanged = pickBrowserVoice
}

function getPreferredVoice() {
  try { return localStorage.getItem('wn:ttsVoice') === 'male' ? 'male' : 'female' } catch { return 'female' }
}
function setPreferredVoice(v) {
  try { localStorage.setItem('wn:ttsVoice', v === 'male' ? 'male' : 'female') } catch { /* ignore */ }
}
const TTS_MOODS = ['anchor', 'excited', 'serious']
function getPreferredMood() {
  try { const m = localStorage.getItem('wn:ttsMood'); return TTS_MOODS.includes(m) ? m : 'anchor' } catch { return 'anchor' }
}
function setPreferredMood(m) {
  try { localStorage.setItem('wn:ttsMood', TTS_MOODS.includes(m) ? m : 'anchor') } catch { /* ignore */ }
}

// ब्राउजरभित्र पनि क्यास — एकै समाचार पटकपटक डाउनलोड हुँदैन (free quota बचत)
const audioCache = new Map()
const audioCacheKey = (text, voice, mood) => `${voice}|${mood}|${text.slice(0, 400)}`

let ttsBar = null
let audioEl = null
let audioUrl = null
let ttsMode = null // 'audio' (neural) | 'browser' (fallback)

function ensureTtsBar() {
  if (ttsBar) return ttsBar
  ttsBar = document.createElement('div')
  ttsBar.className = 'pubsite-ttsbar'
  ttsBar.innerHTML = `
    <div class="pubsite-ttsbar-art">🎧</div>
    <div class="pubsite-ttsbar-info">
      <div class="pubsite-ttsbar-line">
        <b class="pubsite-ttsbar-title">समाचार सुनिँदैछ…</b>
        <span class="pubsite-ttsbar-badge" hidden></span>
      </div>
      <div class="pubsite-ttsbar-progress"><i class="pubsite-ttsbar-fill"></i></div>
      <div class="pubsite-ttsbar-meta">
        <span class="pubsite-ttsbar-time">०:०० / ०:००</span>
        <span class="pubsite-ttsbar-sub">वेलन्युज आवाज</span>
      </div>
    </div>
    <div class="pubsite-ttsbar-controls">
      <button class="pubsite-ttsbar-btn sm" data-tts="back" title="१० सेकेन्ड पछाडि">↺</button>
      <button class="pubsite-ttsbar-btn" data-tts="toggle" title="बजाउनुहोस् / रोक्नुहोस्">▶</button>
      <button class="pubsite-ttsbar-btn sm" data-tts="forward" title="१० सेकेन्ड अगाडि">↻</button>
      <button class="pubsite-ttsbar-btn txt" data-tts="speed" title="गति">१×</button>
      <button class="pubsite-ttsbar-btn txt" data-tts="transcript" title="लिखित पाठ">पाठ</button>
      <a class="pubsite-ttsbar-btn" data-tts="download" href="#" download title="डाउनलोड" hidden>↓</a>
      <button class="pubsite-ttsbar-btn sm" data-tts="stop" title="बन्द गर्नुहोस्">✕</button>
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
  if ((ttsMode === 'audio' || ttsMode === 'digest') && audioEl) {
    if (audioEl.paused) { audioEl.play().catch(() => {}); if (btn) btn.textContent = '⏸' }
    else { audioEl.pause(); if (btn) btn.textContent = '▶' }
    return
  }
  if ('speechSynthesis' in window) {
    if (window.speechSynthesis.paused) { window.speechSynthesis.resume(); if (btn) btn.textContent = '⏸' }
    else { window.speechSynthesis.pause(); if (btn) btn.textContent = '▶' }
  }
}

function skip(seconds) {
  if (!audioEl) return
  if ((ttsMode === 'audio' || ttsMode === 'digest') && Number.isFinite(audioEl.duration)) {
    audioEl.currentTime = Math.max(0, Math.min(audioEl.duration, audioEl.currentTime + seconds))
  }
}

const SPEEDS = [1, 1.25, 1.5]
let speedIndex = 0
function cycleSpeed() {
  speedIndex = (speedIndex + 1) % SPEEDS.length
  const rate = SPEEDS[speedIndex]
  if (audioEl) audioEl.playbackRate = rate
  const btn = ttsBar?.querySelector('[data-tts="speed"]')
  if (btn) btn.textContent = `${toNepaliDigits(String(rate))}×`
}

function stopTts() {
  if (audioEl) { try { audioEl.pause() } catch { /* ignore */ } audioEl = null }
  if (audioUrl) { try { URL.revokeObjectURL(audioUrl) } catch { /* ignore */ } audioUrl = null }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  ttsMode = null
  closeTranscript()
  if (ttsBar) {
    ttsBar.classList.remove('on', 'waiting')
    ttsBar.querySelector('.pubsite-ttsbar-fill').style.width = '0%'
    ttsBar.querySelector('.pubsite-ttsbar-time').textContent = '०:०० / ०:००'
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

function browserSpeak(text, title) {
  if (!('speechSynthesis' in window)) {
    alert('यो ब्राउजरमा आवाज सुविधा उपलब्ध छैन। कृपया Chrome वा Edge प्रयोग गर्नुहोस्।')
    return false
  }
  window.speechSynthesis.cancel()
  ttsMode = 'browser'
  setBar({
    on: true, title: title || 'समाचार', sub: 'ब्राउजर आवाज (fallback)',
    badge: 'ब्राउजर आवाज', progress: null, time: '— / —', toggle: '⏸'
  })
  const u = new SpeechSynthesisUtterance(text)
  const v = browserVoice || pickBrowserVoice()
  if (v) u.voice = v
  u.lang = v ? v.lang : 'ne-NP'
  u.rate = 0.95
  u.pitch = 1
  u.onend = () => { if (ttsMode === 'browser') { ttsMode = null; if (ttsBar) ttsBar.classList.remove('on') } }
  u.onerror = () => { if (ttsMode === 'browser') { ttsMode = null; if (ttsBar) ttsBar.classList.remove('on') } }
  window.speechSynthesis.speak(u)
  return true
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
      <button class="pubsite-transcript-close" title="बन्द">✕</button>
    </div>
    <div class="pubsite-transcript-body"></div>
  `
  document.body.appendChild(transcriptPanel)
  transcriptPanel.querySelector('.pubsite-transcript-close').addEventListener('click', closeTranscript)
  return transcriptPanel
}

function setTranscript(text, title) {
  transcriptText = String(text || '')
  transcriptTitle = String(title || 'समाचार')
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

const MOOD_LABELS = { anchor: 'समाचार वाचक', excited: 'उत्साहित', serious: 'गम्भीर' }

async function speak(text, title, moodOverride) {
  stopTts()
  const voice = getPreferredVoice()
  const mood = TTS_MOODS.includes(moodOverride) ? moodOverride : getPreferredMood()
  const label = MOOD_LABELS[mood]
  setBar({
    on: true,
    title: title || 'समाचार',
    sub: `${label} · ${voice === 'male' ? 'पुरुष' : 'महिला'} आवाज तयार हुँदैछ…`,
    badge: 'समाचार',
    progress: null,
    time: '०:०० / ०:००',
    toggle: '⏳'
  })
  setTranscript(`${title || 'समाचार'}। ${text}`, title)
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
      blob = await res.blob()
      if (!blob || !blob.size) throw new Error('empty audio')
      if (audioCache.size > 20) audioCache.delete(audioCache.keys().next().value)
      audioCache.set(ck, blob)
    }
    audioUrl = URL.createObjectURL(blob)
    audioEl = new Audio(audioUrl)
    audioEl.playbackRate = SPEEDS[speedIndex]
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
    audioEl.onerror = () => browserSpeak(text, title)
    setBar({ sub: `${label} · ${voice === 'male' ? 'पुरुष' : 'महिला'} आवाज · वेलन्युज`, toggle: '⏸' })
    await audioEl.play()
  } catch (e) {
    // server TTS उपलब्ध भएन → ब्राउजर आवाजमा fallback
    browserSpeak(text, title)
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
    title: digest.title || 'वेलन्युज बुलेटिन',
    sub: `${toNepaliDigits(digest.headline_count || (digest.headlines || []).length || 0)} समाचार · वेलन्युज`,
    badge: digest.kind === 'fatafat' ? 'फटाफट' : 'सारांश',
    progress: null,
    time: `०:०० / ${fmtTime(dur)}`,
    download: digest.audio_url,
    toggle: '⏳'
  })
  setTranscript(script, digest.title)
  audioEl = new Audio(digest.audio_url)
  audioEl.preload = 'metadata'
  audioEl.playbackRate = SPEEDS[speedIndex]
  audioEl.onloadedmetadata = () => {
    const d = Number.isFinite(audioEl.duration) ? audioEl.duration : dur
    setBar({ time: `०:०० / ${fmtTime(d)}` })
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
  audioEl.onerror = () => { audioEl = null; browserSpeak(script, digest.title) }
  try {
    await audioEl.play()
    setBar({ toggle: '⏸' })
  } catch {
    setBar({ toggle: '▶' })
  }
}

// ---------- Full article reader (modal) ----------
function openReader(story) {
  stopTts()
  const overlay = document.createElement('div')
  overlay.className = 'pubsite-reader-overlay'
  const summary = summaryFor(story)
  overlay.innerHTML = `
    <div class="pubsite-reader" role="dialog" aria-modal="true" aria-label="${esc(story.t)}">
      <button class="pubsite-reader-close" aria-label="बन्द गर्नुहोस्">×</button>
      <div class="pubsite-reader-top">
        <span class="pubsite-kicker">${esc(story.b)}</span>
        <h1 class="pubsite-reader-title">${esc(story.t)}</h1>
        <div class="pubsite-byline">
          <span class="pubsite-byline-name">${esc(agentName(story))}</span>
          <span class="pubsite-dot">•</span>
          <span title="${esc(story.pub || '')}">${publishedStr(story, true)}</span>
          <span class="pubsite-dot">•</span>
          <span>${toNepaliDigits(readTime(story))} मिनेट पढाई</span>
        </div>
      </div>

      <div class="pubsite-listen-card">
        <div class="pubsite-listen-text">
          <b>🔊 यो समाचार सुन्नुहोस्</b>
          <span>प्राकृतिक नेपाली आवाजमा सारांश वा पूरा समाचार सुन्नुहोस्।</span>
        </div>
        <div class="pubsite-voice-toggle" role="group" aria-label="आवाज छान्नुहोस्">
          <button data-voice="female" class="${getPreferredVoice() === 'female' ? 'on' : ''}">महिला</button>
          <button data-voice="male" class="${getPreferredVoice() === 'male' ? 'on' : ''}">पुरुष</button>
        </div>
        <div class="pubsite-mood-toggle" role="group" aria-label="शैली छान्नुहोस्">
          ${TTS_MOODS.map(m => `<button data-mood="${m}" class="${getPreferredMood() === m ? 'on' : ''}">${MOOD_LABELS[m]}</button>`).join('')}
        </div>
        <button class="pubsite-listen-btn" data-listen="summary">▶ सारांश सुन्नुहोस्</button>
        <button class="pubsite-listen-btn ghost" data-listen="full">पूरा सुन्नुहोस्</button>
      </div>

      <div class="pubsite-reader-body">${esc(story.body || excerpt(story, 10000)).replace(/\n/g, '</p><p>').replace(/^/, '<p>').replace(/$/, '</p>')}</div>

      <div class="pubsite-reader-actions">
        <button class="pubsite-action-btn" data-copy="${esc(story.body || story.t)}">📋 टेक्स्ट कपी</button>
        <a class="pubsite-action-btn" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(story.t)}" target="_blank" rel="noopener">𝕏 सेयर</a>
        <a class="pubsite-action-btn" href="https://wa.me/?text=${encodeURIComponent(story.t)}" target="_blank" rel="noopener">WhatsApp</a>
        ${story.url ? `<a class="pubsite-action-btn" href="${esc(story.url)}" target="_blank" rel="noopener">स्रोत →</a>` : ''}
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
      e.currentTarget.textContent = '✓ कपी भयो'
      setTimeout(() => e.currentTarget.textContent = '📋 टेक्स्ट कपी', 1600)
    } catch { /* ignore */ }
  })
}

// ---------- Reusable partials ----------
function leadBlock(s) {
  return `
    <article class="pubsite-lead" data-id="${esc(s.id)}" data-beat="${esc(s.b)}">
      <span class="pubsite-kicker">${esc(s.b)}</span>
      <h1 class="pubsite-lead-title">${esc(s.t)}</h1>
      <p class="pubsite-lead-dek">${esc(excerpt(s, 320))}</p>
      <div class="pubsite-byline">
        <span class="pubsite-byline-name">${esc(agentName(s))}</span>
        <span class="pubsite-dot">•</span>
        <span>${publishedStr(s)}</span>
        <span class="pubsite-dot">•</span>
        <span>${toNepaliDigits(readTime(s))} मिनेट पढाई</span>
      </div>
      <div class="pubsite-lead-actions">
        <button class="pubsite-readmore" data-id="${esc(s.id)}">पूरा पढ्नुहोस् →</button>
        <button class="pubsite-listen-mini" data-speak="${esc(s.id)}" title="सारांश सुन्नुहोस्">🔊 सुन्नुहोस्</button>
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
        <span>${publishedStr(s)}</span>
        <span class="pubsite-dot">•</span>
        <span>${toNepaliDigits(readTime(s))} मिनेट</span>
      </div>
      <div class="pubsite-card-actions">
        <button class="pubsite-readmore sm" data-id="${esc(s.id)}">पढ्नुहोस् →</button>
        <button class="pubsite-listen-mini" data-speak="${esc(s.id)}" title="सारांश सुन्नुहोस्">🔊</button>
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
        <span class="pubsite-side-meta">${esc(s.b)} · ${toNepaliDigits(readTime(s))} मिनेट</span>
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
            <a href="/admin">सम्पादकीय</a>
            <a href="#" data-beat="all">RSS</a>
            <a href="#footer">सम्पर्क</a>
          </div>
        </div>
      </div>

      <div class="pubsite-masthead">
        <a href="/" class="pubsite-logo">WellNews</a>
        <div class="pubsite-tagline">सत्य, स्वतन्त्र र निष्पक्ष समाचार</div>
      </div>

      <nav class="pubsite-navbar">
        <div class="pubsite-navbar-inner">
          <a href="#" class="pubsite-navlink ${activeBeat === 'all' ? 'on' : ''}" data-beat="all">मुख्य पृष्ठ</a>
          ${beats.map(b => `<a href="#" class="pubsite-navlink ${activeBeat === b ? 'on' : ''}" data-beat="${esc(b)}">${esc(b)}</a>`).join('')}
          <div class="pubsite-searchbox">
            <span class="pubsite-searchicon">🔍</span>
            <input type="search" id="pubSearch" placeholder="समाचार खोज्नुहोस्…" aria-label="समाचार खोज्नुहोस्" />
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
          <span class="pubsite-logo sm">WellNews</span>
          <p>नेपाली समाचार एजेन्सी · काठमाडौं</p>
          <p class="pubsite-footer-note">तथ्यमा आधारित, स्वतन्त्र र निष्पक्ष समाचार।</p>
        </div>
        <div class="pubsite-footer-col">
          <h4>विधा</h4>
          <p>राजनीति · अर्थतन्त्र · समाज</p>
          <p>खेलकुद · प्रविधि · विश्व</p>
        </div>
        <div class="pubsite-footer-col">
          <h4>सम्पर्क</h4>
          <p>info@wellnews.com.np</p>
          <p>काठमाडौं, नेपाल</p>
        </div>
        <div class="pubsite-footer-col">
          <h4>सामाजिक</h4>
          <p><a href="https://twitter.com" target="_blank" rel="noopener">𝕏 Twitter</a></p>
          <p><a href="https://facebook.com" target="_blank" rel="noopener">f Facebook</a></p>
        </div>
      </div>
      <div class="pubsite-copyright">
        © ${toNepaliDigits(new Date().getFullYear())} WellNews · सबै अधिकार सुरक्षित
      </div>
    </footer>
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
              <h2>ताजा अपडेट</h2>
              <span class="pubsite-live-dot"></span>
            </div>
            <ol class="pubsite-side-list">
              ${sidebar.map((s, i) => sideItem(s, i)).join('')}
            </ol>
          </aside>
        </section>

        ${grid.length ? `
        <section class="pubsite-section">
          <div class="pubsite-section-head"><h2>थप समाचार</h2></div>
          <div class="pubsite-grid">
            ${grid.map(cardBlock).join('')}
          </div>
        </section>` : ''}

        <section class="pubsite-cta">
          <div>
            <h2>दैनिक ब्रिफिङ इमेलमा</h2>
            <p>दिनको मुख्य समाचार सिधै तपाईंको इनबक्समा पाउनुहोस्।</p>
          </div>
          <div class="pubsite-subscribe">
            <input type="email" placeholder="तपाईंको इमेल" id="pubEmail" aria-label="इमेल" />
            <button class="pubsite-sub-btn" id="pubSubBtn">सब्स्क्राइब</button>
          </div>
          <div class="pubsite-sub-msg" id="pubSubMsg"></div>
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
            <span class="pubsite-kicker">नयाँ पुस्ताको समाचार एजेन्सी</span>
            <h1>स्वागत छ WellNews मा</h1>
            <p class="pubsite-welcome-sub">नेपालको नयाँ पुस्ताको समाचार एजेन्सी — तथ्यमा आधारित, स्वतन्त्र र निष्पक्ष।</p>
          </div>
          <div class="pubsite-welcome-grid">
            <div class="pubsite-welcome-card">
              <div class="pubsite-welcome-icon">📰</div>
              <h3>समाचार</h3>
              <p>राजनीति, अर्थतन्त्र, खेलकुद, प्रविधि, समाज — सबै विधाका ताजा समाचार।</p>
            </div>
            <div class="pubsite-welcome-card">
              <div class="pubsite-welcome-icon">🔊</div>
              <h3>सुन्न मिल्ने</h3>
              <p>हरेक समाचारको सारांश आवाजमा सुन्न सकिन्छ।</p>
            </div>
            <div class="pubsite-welcome-card">
              <div class="pubsite-welcome-icon">🔍</div>
              <h3>फ्याक्ट-चेक</h3>
              <p>प्रत्येक दाबी स्वतन्त्र रूपमा प्रमाणित गरिन्छ।</p>
            </div>
          </div>
          <div class="pubsite-welcome-cta">
            <h2>पहिलो समाचार आउँदैछ…</h2>
            <p>हाम्रो टोलीले समाचार तयार गर्दैछ। अपडेटका लागि सब्स्क्राइब गर्नुहोस्।</p>
            <div class="pubsite-subscribe">
              <input type="email" placeholder="तपाईंको इमेल" id="pubEmail" aria-label="इमेल" />
              <button class="pubsite-sub-btn" id="pubSubBtn">सब्स्क्राइब</button>
            </div>
            <div class="pubsite-sub-msg" id="pubSubMsg"></div>
          </div>
        </div>
      </main>
      ${footer()}
    </div>
  `
}

// ---------- Mount ----------
export function mountPublicSite() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()

  // Subscribe
  const subBtn = document.getElementById('pubSubBtn')
  if (subBtn) {
    subBtn.addEventListener('click', () => {
      const email = document.getElementById('pubEmail')?.value?.trim()
      const msg = document.getElementById('pubSubMsg')
      if (!email || !email.includes('@')) {
        if (msg) { msg.textContent = 'कृपया मान्य इमेल हाल्नुहोस्'; msg.style.color = '#c0392b' }
        return
      }
      if (msg) { msg.textContent = '✓ सब्स्क्राइब भयो! धन्यवाद।'; msg.style.color = '#1e8449' }
      localStorage.setItem('wn:subscriber', email)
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
