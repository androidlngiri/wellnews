/**
 * WellNews — अटो-पाइलट
 * सम्पादकीय पाइपलाइनमा स्टोरीहरू स्वतः अघि बढाउने।
 * आइडिया → असाइनमेन्ट → रिपोर्टिङ → मस्यौदा (LLM) → सम्पादन (LLM) → प्रकाशित
 * state सबै Supabase app_state मा; LLM बिना कुनै सामग्री बन्ने छैन।
 */

import {
  STAGES, STORIES, FEED, byId, CONFIG, SITE, advanceStory, bus,
  getAppState, setAppState, saveActivity
} from './data.js'
import { generateDraft, refineDraft, translateStoryTitle } from './llm.js'
import { nepaliClock } from './nepali-date.js'

let running = false
let busy = false
let timer = null
let processed = 0
let log = []
let stateLoaded = false

function lookup(obj, path) {
  return String(path).split('.').reduce((v, k) => (v && typeof v === 'object') ? v[k] : undefined, obj)
}
function text(v) { return typeof v === 'string' || typeof v === 'number' ? String(v) : '' }
function copy(key) {
  const v = lookup(CONFIG, `pilot.${key}`) ?? lookup(CONFIG, `site.sections.${key}`)
    ?? lookup(SITE, `sections.${key}`) ?? lookup(SITE, key)
  return text(v)
}
function agentName() {
  return text(lookup(CONFIG, 'prompts.write.defaultAgent')) || text(lookup(SITE, 'fallback.byline'))
}
function editorName() {
  return text(lookup(CONFIG, 'prompts.refine.defaultAgent')) || text(lookup(CONFIG, 'prompts.refine.agent'))
}
function publishTag() {
  return text(lookup(CONFIG, 'site.sections.newBadge')) || text(lookup(SITE, 'sections.newBadge'))
}
function fillTokens(template, vars = {}) {
  return String(template || '').replace(/\{(\w+)\}/g, (_, k) =>
    vars[k] === undefined || vars[k] === null ? '' : String(vars[k]))
}
function stepCopy(key, vars = {}) {
  return fillTokens(copy(key), { stage: '', agent: '', provider: '', ...vars })
}
function errorCopy(error = '') {
  const template = copy('error')
  return template ? fillTokens(template, { error }) : error
}

function persist() {
  void setAppState('autopilot.running', running)
  void setAppState('autopilot.log', log.slice(-40))
  void setAppState('autopilot.processed', processed)
}

function pickNext() {
  const cands = STORIES.filter(s => s.st < 5)
  if (!cands.length) return null
  const indexed = cands.map(s => ({ s, i: STORIES.indexOf(s) }))
  // उच्च चरण पहिले (प्रकाशनतिर धकेल्ने), त्यसपछि पुराना
  indexed.sort((a, b) => b.s.st - a.s.st || b.i - a.i)
  return indexed[0].s
}

function record(story, action) {
  const entry = { time: nepaliClock(), title: story.t, action }
  log.unshift(entry)
  if (log.length > 40) log.pop()
  processed++
  persist()
  return entry
}

function reportFailure(story, error) {
  const entry = record(story, errorCopy(error))
  bus.dispatchEvent(new CustomEvent('pilot', { detail: { type: 'error', story, error, entry } }))
}

async function advanceOne(s) {
  const a = byId[s.a]
  const name = a?.name || agentName()
  let action = ''

  if (s.st === 0) {
    await translateStoryTitle(s)
    advanceStory(s.id)
    action = stepCopy('assigned', { stage: STAGES[1] || '', agent: name })
  } else if (s.st === 1) {
    advanceStory(s.id)
    action = stepCopy('reporting', { stage: STAGES[2] || '', agent: name })
  } else if (s.st === 2) {
    const { text, provider, error } = await generateDraft(s, name)
    // LLM ले वास्तविक पाठ नदिए चरण अघि नबढाउने — कुनै डेमो/काल्पनिक सामग्री होइन
    if (!text) { reportFailure(s, error || ''); return false }
    s.body = text
    s.w = text.split(/\s+/).filter(Boolean).length
    advanceStory(s.id)
    action = stepCopy('drafted', { stage: STAGES[3] || '', agent: name, provider: provider || '' })
  } else if (s.st === 3) {
    const { text, provider, error } = await refineDraft(s, editorName())
    if (!text) { reportFailure(s, error || ''); return false }
    s.body = text
    s.w = text.split(/\s+/).filter(Boolean).length
    advanceStory(s.id)
    action = stepCopy('refined', { stage: STAGES[4] || '', agent: name, provider: provider || '' })
  } else if (s.st === 4) {
    advanceStory(s.id)
    const tag = publishTag()
    FEED.unshift({ a: s.a, t: s.t, tag })
    if (FEED.length > 14) FEED.pop()
    void saveActivity(s.a, s.t, tag)
    action = stepCopy('published', { stage: STAGES[5] || '', agent: name })
  }

  record(s, action)
  bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'pilot', story: s, action } }))
  bus.dispatchEvent(new CustomEvent('pilot', { detail: { type: 'advanced', story: s, action } }))
  return true
}

export async function pilotTick(force = false) {
  if (busy) return
  if (!running && !force) return
  const s = pickNext()
  if (!s) {
    bus.dispatchEvent(new CustomEvent('pilot', { detail: { type: 'idle' } }))
    return
  }
  busy = true
  bus.dispatchEvent(new CustomEvent('pilot', { detail: { type: 'working', story: s } }))
  try {
    await advanceOne(s)
  } catch (e) {
    reportFailure(s, e?.message || '')
  } finally {
    busy = false
    bus.dispatchEvent(new CustomEvent('pilot', { detail: { type: 'done' } }))
  }
}

export function startPilot() {
  if (running) return
  running = true
  persist()
  pilotTick()
  if (timer) clearInterval(timer)
  timer = setInterval(pilotTick, 15000)
  bus.dispatchEvent(new CustomEvent('pilot', { detail: { type: 'started' } }))
}

export function stopPilot() {
  running = false
  if (timer) clearInterval(timer)
  timer = null
  persist()
  bus.dispatchEvent(new CustomEvent('pilot', { detail: { type: 'stopped' } }))
}

export function togglePilot() {
  if (running) stopPilot()
  else startPilot()
}

export function clearPilotLog() {
  log = []
  processed = 0
  persist()
  bus.dispatchEvent(new CustomEvent('pilot', { detail: { type: 'cleared' } }))
}

export function pilotState() {
  return {
    running,
    busy,
    processed,
    log: log.slice(),
    remaining: STORIES.filter(s => s.st < 5).length
  }
}

/** Supabase बाट state लोड गर्छ (sync pilotState() क्यासबाट चलिरहन्छ) */
export async function initPilot() {
  if (stateLoaded) return
  stateLoaded = true
  const [savedRunning, savedLog, savedProcessed] = await Promise.all([
    getAppState('autopilot.running', false),
    getAppState('autopilot.log', []),
    getAppState('autopilot.processed', 0)
  ])
  running = savedRunning === true || savedRunning === '1'
  log = Array.isArray(savedLog) ? savedLog.slice(-40) : []
  processed = Number(savedProcessed) || 0
  if (running) {
    if (timer) clearInterval(timer)
    timer = setInterval(pilotTick, 15000)
    setTimeout(pilotTick, 2000)
  }
  bus.dispatchEvent(new CustomEvent('pilot', { detail: { type: 'initialized' } }))
}

// expose for debugging
window.__pilot = { startPilot, stopPilot, togglePilot, runPilotOnce: () => pilotTick(true), pilotState, clearPilotLog }
