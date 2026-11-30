/**
 * WellNews — साझा TTS इन्जिन (server-side)
 * Gemini TTS (भावनात्मक नेपाली) नै प्राथमिक आवाज हो।
 * प्रकाशित बुलेटिन/सोसल अडियोमा Edge/कुनै fallback कहिल्यै प्रयोग हुँदैन (strict Gemini)।
 * लेख/आर्टिकल प्लेयरमा मात्र कन्फिग-नियन्त्रित 'कला' Nepali VITS fallback चल्छ।
 * सबै मोडेल, आवाज, भावना, सीमा, fallback URL/क्रेडिट Supabase app_config.tts बाट मात्र।
 */
import pkg from 'msedge-tts'
import lamejs from 'lamejs'
// lamejs १.२ मा MPEGMode ग्लोबल छुटेको छ — Node/ESM मा म्यानुअल्ली सेट गर्नु पर्छ
import MPEGMode from 'lamejs/src/js/MPEGMode.js'
import Lame from 'lamejs/src/js/Lame.js'
import BitStream from 'lamejs/src/js/BitStream.js'
import { getConfigKey, required } from './server-config.js'

if (typeof globalThis.MPEGMode === 'undefined') globalThis.MPEGMode = MPEGMode
if (typeof globalThis.Lame === 'undefined') globalThis.Lame = Lame
if (typeof globalThis.BitStream === 'undefined') globalThis.BitStream = BitStream

const { MsEdgeTTS, OUTPUT_FORMAT } = pkg

// Edge ले दिने MP3 को bitrate लाइब्रेरीको output format नामबाटै लिन्छौँ।
const EDGE_FORMAT = OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3
const EDGE_BITRATE = Number(String(EDGE_FORMAT).match(/(\d+)kbitrate/i)?.[1] || 0)

const sleep = ms => new Promise(r => setTimeout(r, ms))

/** app_config.tts — server-config क्यास प्रयोग गर्छ */
export async function loadTtsConfig(env = process.env) {
  return getConfigKey(env, 'tts')
}

/** प्राकृतिक विरामका लागि Gemini inline tags (सीमा कन्फिगबाट) */
export function addPauses(text, mood = 'anchor', config = {}) {
  let out = String(text)
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+।\s*/g, '। <short pause> ')
    .replace(/\s*\?\s*/g, '? <short pause> ')
    .replace(/<short pause>\s*(?=<short pause>)/g, '')
    .trim()
  const style = String(config?.moods?.[mood]?.style || '')
  if (/slow|solemn|serious/i.test(style)) out = out.replace(/। <short pause>/g, '। <long pause>')
  out = out.replace(/\s*(<short pause>|<long pause>)\s*$/, '')
  const max = Number(config?.maxChars)
  return Number.isFinite(max) && max > 0 ? out.slice(0, max) : out
}

function extractAudio(data) {
  let b64 = data?.output_audio?.data
  if (!b64) {
    for (const step of data?.steps || []) {
      for (const c of step?.content || []) if (c?.type === 'audio' && c?.data) b64 = c.data
    }
  }
  if (!b64) throw new Error('Gemini audio empty')
  const buf = Buffer.from(b64, 'base64')
  if (buf.length < 1000) throw new Error('Gemini audio too small')
  return buf
}

export async function geminiTts(text, voice = 'female', mood = 'anchor', apiKey, config = {}, modelOverride = null) {
  if (!apiKey) throw new Error('Gemini key missing')
  const model = String(modelOverride || required(config, 'model'))
  const style = String(required(config, `moods.${mood}.style`))
  const geminiVoice = String(required(config, `voices.gemini.${voice}`))
  const payload = {
    model,
    input: [{
      type: 'user_input',
      content: [{
        type: 'text',
        text: addPauses(text, mood, config),
        annotations: [{ type: 'speech_metadata', style }]
      }]
    }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: geminiVoice }] }
  }

  let lastErr
  // Free tier मा प्रति-मोडेल दैनिक quota सकिन सक्छ — quota error मा अर्को मोडेलमा जान्छौँ।
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/interactions?key=${apiKey}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(35_000)
    })
    if (r.ok) {
      const bitrate = Number(required(config, 'mp3Bitrate'))
      return { buf: extractAudio(await r.json()), mime: 'audio/wav', engine: model, bitrate, model }
    }
    const raw = await r.text()
    lastErr = new Error(`gemini ${model} ${r.status}: ${raw.slice(0, 180)}`)
    if (r.status === 429 || r.status >= 500) {
      if (/per day|daily|RPD/i.test(raw)) break
      const m = raw.match(/retry in (\d+)s/i)
      await sleep(m ? Math.min(Number(m[1]) + 1, 4) * 1000 : 500 * (attempt + 1))
      continue
    }
    break
  }
  throw lastErr
}

/** कला — article audio मात्रको लागि Nepali VITS fallback (CC BY-SA, attribution config बाट) */
export async function kalaTts(text, config = {}) {
  const fb = required(config, 'fallback')
  if (fb.articleEnabled !== true) throw new Error('kala fallback disabled')
  const base = String(required(fb, 'baseUrl')).replace(/\/$/, '')
  const path = String(required(fb, 'path'))
  const signal = AbortSignal.timeout(Number(required(fb, 'timeoutMs')))
  const speaker = String(required(fb, 'speaker'))
  const data = [
    String(text),
    speaker,
    Number(required(fb, 'lengthScale')),
    Number(required(fb, 'noiseScale')),
    Number(required(fb, 'noiseScaleW')),
    String(required(fb, 'modelKey')),
    Number(required(fb, 'questionRise')),
    Number(required(fb, 'punctuationHold')),
    required(fb, 'romanizedInput') === true
  ]

  const call = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ data }),
    signal
  })
  if (!call.ok) throw new Error(`kala call ${call.status}`)
  const started = await call.json()
  const eventId = String(started.event_id || '')
  if (!eventId) throw new Error('kala event missing')

  const stream = await fetch(`${base}${path}/${encodeURIComponent(eventId)}`, { signal })
  if (!stream.ok) throw new Error(`kala stream ${stream.status}`)
  const sse = await stream.text()
  let file = null
  for (const line of sse.split(/\r?\n/)) {
    if (!line.startsWith('data: ')) continue
    try {
      const parsed = JSON.parse(line.slice(6))
      if (Array.isArray(parsed) && parsed[0]?.url) { file = parsed[0]; break }
    } catch { /* other gradio event */ }
  }
  const url = String(file?.url || '')
  if (!url) throw new Error('kala audio url missing')
  const audioUrl = /^https?:\/\//i.test(url)
    ? url
    : `${base}${url.startsWith('/') ? '' : '/'}${url}`
  const r = await fetch(audioUrl, { signal })
  if (!r.ok) throw new Error(`kala audio ${r.status}`)
  const buf = Buffer.from(await r.arrayBuffer())
  if (buf.length < 1000) throw new Error('kala audio empty')
  return {
    buf,
    mime: 'audio/wav',
    engine: `kala-${speaker}`,
    credit: String(required(fb, 'credit'))
  }
}

function collect(stream) {
  return new Promise((resolve, reject) => {
    const chunks = []
    const timer = setTimeout(() => reject(new Error('tts timeout')), 30_000)
    stream.on('data', c => chunks.push(Buffer.from(c)))
    stream.on('end', () => { clearTimeout(timer); resolve(Buffer.concat(chunks)) })
    stream.on('error', e => { clearTimeout(timer); reject(e) })
  })
}

export async function edgeTts(text, voice = 'female', config = {}) {
  const edgeVoice = String(required(config, `voices.edge.${voice}`))
  const max = Number(required(config, 'maxChars'))
  if (!Number.isFinite(max) || max <= 0) throw new Error('app_config.tts.maxChars मान्य हुनुपर्छ')
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 10_000, synthesisTimeoutMs: 28_000 })
  try {
    await tts.setMetadata(edgeVoice, EDGE_FORMAT)
    const { audioStream } = tts.toStream(String(text).slice(0, max))
    const buf = await collect(audioStream)
    if (!buf.length) throw new Error('empty audio')
    return { buf, mime: 'audio/mpeg', engine: edgeVoice, bitrate: EDGE_BITRATE }
  } finally {
    try { tts.close() } catch { /* ignore */ }
  }
}

/** कन्फिगबाट Gemini मोडेल सूची (पहिले आउनेलाई प्राथमिकता) */
function geminiModels(cfg) {
  const list = cfg?.models
  const models = Array.isArray(list) && list.length ? list : [required(cfg, 'model')]
  return [...new Set(models.map(String).filter(Boolean))]
}

/**
 * एक खण्डको आवाज — कन्फिगको Gemini chain हेर्छ।
 * strictGemini=true हुँदा Edge मा कहिल्यै झर्दैन (प्रकाशित बुलेटिन)।
 */
export async function synthesize(text, voice, mood, env = process.env, config = null, options = {}) {
  const cfg = config || await loadTtsConfig(env)
  const chosenVoice = voice || String(required(cfg, 'defaultVoice'))
  const chosenMood = mood || String(required(cfg, 'defaultMood'))
  const { strictGemini = false, model = null } = options
  const key = env.GEMINI_API_KEY || env.GOOGLE_API_KEY

  if (!key) {
    if (strictGemini) throw new Error('Gemini key missing')
    return edgeTts(text, chosenVoice, cfg)
  }

  const preferred = model ? [String(model)] : []
  const models = [...preferred, ...geminiModels(cfg).filter(m => !preferred.includes(m))]
  let lastErr
  for (const candidate of models) {
    try {
      return await geminiTts(text, chosenVoice, chosenMood, key, cfg, candidate)
    } catch (e) {
      lastErr = e
      console.warn(`[tts] ${candidate} असफल: ${String(e.message).slice(0, 100)}`)
    }
  }
  if (strictGemini) throw lastErr || new Error('Gemini TTS unavailable')
  console.warn('[tts] सबै Gemini मोडेल असफल, edge प्रयोग')
  return edgeTts(text, chosenVoice, cfg)
}

/** WAV (PCM) → MP3। MP3 भइसकेको भए जस्ताको तस्तै फिर्ता। */
export function toMp3(buf, mime, bitrate = EDGE_BITRATE) {
  if (mime === 'audio/mpeg') return { buf, bitrate }
  const rate = Number(bitrate)
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('MP3 bitrate config मान्य छैन')

  let offset = 12
  let fmt = null
  let pcm = null
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4)
    const size = buf.readUInt32LE(offset + 4)
    const start = offset + 8
    if (id === 'fmt ' && size >= 16) {
      fmt = {
        format: buf.readUInt16LE(start),
        channels: buf.readUInt16LE(start + 2),
        sampleRate: buf.readUInt32LE(start + 4),
        bits: buf.readUInt16LE(start + 14)
      }
    } else if (id === 'data') {
      pcm = buf.subarray(start, Math.min(start + size, buf.length))
      break
    }
    offset = start + size + (size % 2)
  }
  if (!fmt || !pcm || fmt.format !== 1 || fmt.bits !== 16) {
    throw new Error('WAV decode unavailable')
  }

  const count = Math.floor(pcm.length / 2)
  const channels = Math.max(1, Math.min(2, fmt.channels))
  const samples = new Int16Array(Math.floor(count / channels))
  for (let i = 0; i < samples.length; i++) {
    if (channels === 1) samples[i] = pcm.readInt16LE(i * 2)
    else samples[i] = Math.round((pcm.readInt16LE(i * 4) + pcm.readInt16LE(i * 4 + 2)) / 2)
  }

  const encoder = new lamejs.Mp3Encoder(1, fmt.sampleRate, rate)
  const parts = []
  const block = 1152
  for (let i = 0; i < samples.length; i += block) {
    const mp3 = encoder.encodeBuffer(samples.subarray(i, Math.min(i + block, samples.length)))
    if (mp3.length) parts.push(Buffer.from(mp3))
  }
  const tail = encoder.flush()
  if (tail.length) parts.push(Buffer.from(tail))
  if (!parts.length) throw new Error('MP3 encode empty')
  return { buf: Buffer.concat(parts), bitrate: rate }
}

/** वाक्य-सीमामा खण्ड विभाजन (maxChars कन्फिगभित्र) */
export function splitForSpeech(text, max) {
  const clean = String(text || '').replace(/\r/g, '').trim()
  if (!clean) return []
  const cap = Number(max)
  if (!Number.isFinite(cap) || cap <= 0) return [clean]
  if (clean.length <= cap) return [clean]

  const parts = clean.split(/(?<=[।?!])\s+/)
  const chunks = []
  let cur = ''
  for (const part of parts) {
    const p = part.length > cap ? part.slice(0, cap) : part
    if ((cur + ' ' + p).trim().length > cap && cur) {
      chunks.push(cur)
      cur = p
    } else {
      cur = (cur + ' ' + p).trim()
    }
  }
  if (cur) chunks.push(cur)
  return chunks
}

/**
 * पूरा बुलेटिन → एउटा MP3।
 * कन्फिग एकै पटक लोड गरेर सबै खण्डहरूमा पास गर्छौँ।
 */
export async function synthesizeSpeech({ text, voice, mood, env = process.env, config = null, strictGemini = false } = {}) {
  const cfg = config || await loadTtsConfig(env)
  const maxChars = Number(required(cfg, 'maxChars'))
  if (!Number.isFinite(maxChars) || maxChars <= 0) throw new Error('app_config.tts.maxChars मान्य हुनुपर्छ')
  const chosenVoice = voice || String(required(cfg, 'defaultVoice'))
  const chosenMood = mood || String(required(cfg, 'defaultMood'))
  const chunks = splitForSpeech(text, maxChars)
  if (!chunks.length) throw new Error('खाली पाठ')

  const parts = []
  const engines = []
  let engine = ''
  let model = null
  let bitrate = 0
  for (const chunk of chunks) {
    // एउटै बुलेटिनमा एउटै Gemini मोडेल प्रयोग गर्छौँ; quota सकिएमात्र अर्को मोडेल।
    const audio = await synthesize(chunk, chosenVoice, chosenMood, env, cfg, { strictGemini, model })
    const mp3 = toMp3(audio.buf, audio.mime, audio.bitrate)
    engine = audio.engine
    model = audio.model || null
    engines.push(audio.engine)
    bitrate = mp3.bitrate
    parts.push(mp3.buf)
  }
  if (!bitrate) throw new Error('TTS bitrate उपलब्ध छैन')
  const buf = Buffer.concat(parts)
  const durationSeconds = Math.max(1, Math.round((buf.length * 8) / (bitrate * 1000)))
  return {
    buf, mime: 'audio/mpeg', engine, engines: [...new Set(engines)], model,
    durationSeconds, chunks: chunks.length
  }
}
