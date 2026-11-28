/**
 * WellNews — अटो-पाइलट
 * सम्पादकीय पाइपलाइनमा स्टोरीहरू स्वतः अघि बढाउने।
 * आइडिया → असाइनमेन्ट → रिपोर्टिङ → मस्यौदा (LLM) → सम्पादन (LLM) → प्रकाशित
 */

import { STAGES, STORIES, FEED, byId, advanceStory, bus } from './data.js'
import { generateDraft, refineDraft, translateStoryTitle } from './llm.js'

const PILOT_KEY = 'wn:autopilot'
const LOG_KEY = 'wn:pilotLog'

let running = localStorage.getItem(PILOT_KEY) === '1'
let busy = false
let timer = null
let processed = 0
let log = []
try { log = JSON.parse(localStorage.getItem(LOG_KEY) || '[]') } catch { log = [] }

function persist() {
  try { localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(-40))) } catch { /* ignore */ }
  localStorage.setItem(PILOT_KEY, running ? '1' : '0')
}

function pickNext() {
  const cands = STORIES.filter(s => s.st < 5)
  if (!cands.length) return null
  const indexed = cands.map(s => ({ s, i: STORIES.indexOf(s) }))
  // उच्च चरण पहिले (प्रकाशनतिर धकेल्ने), त्यसपछि पुराना
  indexed.sort((a, b) => b.s.st - a.s.st || b.i - a.i)
  return indexed[0].s
}

async function advanceOne(s) {
  const a = byId[s.a]
  const name = a?.name || 'संवाददाता'
  const from = STAGES[s.st]
  let action = ''

  if (s.st === 0) {
    await translateStoryTitle(s)
    advanceStory(s.id)
    action = `असाइन गरियो → ${STAGES[1]}`
  } else if (s.st === 1) {
    advanceStory(s.id)
    action = `रिपोर्टिङ सुरु → ${STAGES[2]}`
  } else if (s.st === 2) {
    const { text, demo, provider } = await generateDraft(s, name)
    s.body = text
    s.w = text.split(/\s+/).filter(Boolean).length
    advanceStory(s.id)
    action = `मस्यौदा लेखियो${demo ? ' (डेमो)' : ' (' + (provider || '') + ')'} → ${STAGES[3]}`
  } else if (s.st === 3) {
    const { text, demo } = await refineDraft(s, 'सम्पादक')
    if (text) { s.body = text; s.w = text.split(/\s+/).filter(Boolean).length }
    advanceStory(s.id)
    action = `मस्यौदा परिष्कार${demo ? ' (डेमो)' : ''} → ${STAGES[4]}`
  } else if (s.st === 4) {
    advanceStory(s.id)
    try { FEED.unshift({ a: s.a, t: s.t, tag: 'प्रकाशित' }); if (FEED.length > 14) FEED.pop() } catch { /* ignore */ }
    action = `प्रकाशन तयार → ${STAGES[5]}`
  }

  const entry = {
    time: new Date().toLocaleTimeString('ne-NP', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    title: s.t,
    action
  }
  log.unshift(entry)
  if (log.length > 40) log.pop()
  processed++
  persist()

  bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'pilot', story: s, action } }))
  bus.dispatchEvent(new CustomEvent('pilot', { detail: { type: 'advanced', story: s, action, entry } }))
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
    const entry = {
      time: new Date().toLocaleTimeString('ne-NP', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      title: s.t,
      action: `त्रुटि: ${e.message}`
    }
    log.unshift(entry)
    if (log.length > 40) log.pop()
    persist()
    bus.dispatchEvent(new CustomEvent('pilot', { detail: { type: 'error', story: s, error: e.message, entry } }))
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

export function initPilot() {
  if (running) {
    if (timer) clearInterval(timer)
    timer = setInterval(pilotTick, 15000)
    // kick one off shortly
    setTimeout(pilotTick, 2000)
  }
}

// expose for debugging
window.__pilot = { startPilot, stopPilot, togglePilot, runPilotOnce: () => pilotTick(true), pilotState, clearPilotLog }