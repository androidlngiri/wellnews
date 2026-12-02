/**
 * WellNews — LLM क्लाइन्ट
 * /api/llm (Vite dev proxy) मार्फत एजेन्टलाई लेखाउने।
 * सबै प्रम्प्ट Supabase app_config.prompts बाट; LLM नभए खाली मस्यौदा।
 */

import { CONFIG } from './data.js'

let cachedStatus = null
const UNAVAILABLE = 'LLM unavailable'

/** Markdown र अनावश्यक चिन्ह हटाउने (सादा पाठ मात्र) */
export function cleanText(text) {
  if (!text) return ''
  let t = String(text)
  // code fence
  t = t.replace(/```[\s\S]*?```/g, '')
  // bold/italic markers
  t = t.replace(/\*\*([^*]+)\*\*/g, '$1')
  t = t.replace(/__([^_]+)__/g, '$1')
  t = t.replace(/(^|\s)\*([^*\n]+)\*(?=\s|$)/g, '$1$2')
  // headings
  t = t.replace(/^#{1,6}\s*/gm, '')
  // bullet dashes at line start (keep as plain)
  t = t.replace(/^\s*[-*•]\s+/gm, '')
  return t.trim()
}

export async function llmStatus(force = false) {
  if (cachedStatus && !force) return cachedStatus
  try {
    const res = await fetch('/api/llm')
    if (!res.ok) throw new Error('status unavailable')
    cachedStatus = await res.json()
  } catch {
    cachedStatus = { ready: false, provider: null, model: null }
  }
  return cachedStatus
}

/* ---------- Prompts (config ले भर्छ; कोडमा कुनै persona/prompt छैन) ---------- */
const getPrompts = () => CONFIG.prompts || {}

/** app_config.nepaliNewsStyle — सबै एजेन्ट एउटै नेपाली समाचार भाषा निर्देशिका मानून् */
function withStyle(system) {
  const style = typeof CONFIG.nepaliNewsStyle === 'string' ? CONFIG.nepaliNewsStyle.trim() : ''
  const base = String(system || '').trim()
  if (!style) return base
  return `${base}\n\n${style}`
}

function promptSystem(kind) {
  const v = getPrompts()[kind]?.system
  return typeof v === 'string' ? withStyle(v) : ''
}
function promptTemplate(kind, field) {
  const v = getPrompts()[kind]?.[field]
  return typeof v === 'string' ? v : ''
}
function fillTokens(template, vars = {}) {
  return String(template || '').replace(/\{(\w+)\}/g, (_, key) =>
    vars[key] === undefined || vars[key] === null ? '' : String(vars[key]))
}

/** वास्तविक स्रोत सामग्री मात्र — कुनै काल्पनिक उद्धरण/डेमो पाठ होइन */
function sourcePayload(story, extra = {}, kind = 'write') {
  const fields = {
    title: story?.t,
    description: story?.desc,
    text: story?.body,
    source: story?.src,
    url: story?.url,
    beat: story?.b,
    ...extra
  }
  const filled = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v == null ? '' : String(v).trim()]))
  const template = promptTemplate(kind, 'user') || promptTemplate('write', 'user')
  if (template) return fillTokens(template, filled)
  return Object.entries(filled).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n')
}

function systemPrompt(story, agentName = '') {
  const agent = agentName || promptTemplate('write', 'defaultAgent')
  return fillTokens(promptSystem('write'), { agent, beat: story?.b || '' })
}

function refineSystemPrompt(agentName = '') {
  const agent = agentName || promptTemplate('refine', 'defaultAgent') || promptTemplate('write', 'defaultAgent')
  return fillTokens(promptSystem('refine'), { agent })
}

async function callLLM({ system, prompt, temperature, maxTokens }) {
  if (!system || !prompt) return { text: '', error: UNAVAILABLE }
  try {
    const body = { system, prompt }
    if (temperature !== undefined && temperature !== null && temperature !== '') body.temperature = temperature
    if (maxTokens !== undefined && maxTokens !== null && maxTokens !== '') body.maxTokens = maxTokens
    const res = await fetch('/api/llm', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || typeof data.text !== 'string' || !data.text.trim()) {
      return { text: '', error: data.error || UNAVAILABLE, provider: data.provider, model: data.model }
    }
    return { text: cleanText(data.text), provider: data.provider, model: data.model }
  } catch (e) {
    return { text: '', error: e?.message || UNAVAILABLE }
  }
}

const defaults = () => CONFIG.llm?.defaults || {}

/** LLM बाट मस्यौदा — उपलब्ध भएन भने खाली पाठ */
export async function generateDraft(story, agentName = '') {
  const status = await llmStatus()
  const system = systemPrompt(story, agentName)
  if (!status.ready || !story || !system) {
    return { text: '', demo: false, error: UNAVAILABLE, provider: null }
  }

  const prompt = sourcePayload(story)
  if (!prompt) return { text: '', demo: false, error: UNAVAILABLE, provider: null }

  const res = await callLLM({
    system, prompt,
    temperature: defaults().temperature,
    maxTokens: defaults().maxTokens
  })
  if (!res.text) return { text: '', demo: false, error: res.error || UNAVAILABLE, provider: null }

  // यदि पहिलो लाइन नेपाली छ भने शीर्षक अपडेट गर्ने (LLM बाट आएको वास्तविक पाठ)
  const firstLine = res.text.split('\n')[0].trim()
  if (firstLine && /[ऀ-ॿ]/.test(firstLine) && firstLine.length < 120 && !story.t.includes(firstLine)) {
    story.t = firstLine
  }

  return { text: res.text, demo: false, provider: res.provider, model: res.model }
}

/** मस्यौदा सम्पादन/परिष्कार (फ्याक्ट-चेक पास) */
export async function refineDraft(story, agentName = '') {
  const status = await llmStatus()
  const system = refineSystemPrompt(agentName)
  if (!status.ready || !story?.body || !system) {
    return { text: '', demo: false, error: UNAVAILABLE, provider: null }
  }

  const prompt = sourcePayload(story, { draft: story.body }, 'refine')
  const res = await callLLM({
    system, prompt,
    temperature: defaults().temperature,
    maxTokens: defaults().maxTokens
  })
  if (!res.text) return { text: '', demo: false, error: res.error || UNAVAILABLE, provider: null }
  return { text: res.text, demo: false, provider: res.provider, model: res.model }
}

/** स्टोरीको शीर्षक अंग्रेजी छ भने नेपालीमा अनुवाद गरी अपडेट गर्ने */
export async function translateStoryTitle(story) {
  if (!story || !story.t) return story
  if (/[ऀ-ॿ]/.test(story.t)) return story // already Nepali
  const nepali = await translateToNepali(story.t)
  if (nepali && nepali !== story.t) story.t = nepali
  return story
}

export async function translateToNepali(text) {
  if (!text) return text
  // यदि पाठमा देवनागरी छ भने अनुवाद आवश्यक छैन
  if (/[ऀ-ॿ]/.test(text)) return text

  const status = await llmStatus()
  const system = promptSystem('translate')
  if (!status.ready || !system) return text

  const res = await callLLM({
    system, prompt: text,
    temperature: getPrompts().translate?.temperature,
    maxTokens: getPrompts().translate?.maxTokens
  })
  return res.text || text
}

/** नेपाली (देवनागरी) पाठको व्याकरण सुधार — config प्रम्प्ट मात्र */
export async function polishNepali(text, title = '') {
  if (!text) return text
  const status = await llmStatus()
  const system = promptSystem('polish')
  if (!status.ready || !system) return text

  const prompt = title ? `${title}\n\n${text}` : text
  const res = await callLLM({ system, prompt })
  return res.text || text
}
