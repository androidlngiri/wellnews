/**
 * WellNews — साझा TTS इन्जिन (server-side)
 * Gemini 3.8 Flash TTS (भावनात्मक नेपाली) → Microsoft Edge neural (निःशुल्क fallback)
 * लामो पाठ खण्डमा बाँटेर MP3 मा जोड्ने काम पनि यहीँ हुन्छ।
 */
import pkg from 'msedge-tts'
import lamejs from 'lamejs'
// lamejs १.२ मा MPEGMode ग्लोबल छुटेको छ — Node/ESM मा म्यानुअल्ली सेट गर्नु पर्छ
import MPEGMode from 'lamejs/src/js/MPEGMode.js'
import Lame from 'lamejs/src/js/Lame.js'
import BitStream from 'lamejs/src/js/BitStream.js'

if (typeof globalThis.MPEGMode === 'undefined') globalThis.MPEGMode = MPEGMode
if (typeof globalThis.Lame === 'undefined') globalThis.Lame = Lame
if (typeof globalThis.BitStream === 'undefined') globalThis.BitStream = BitStream

const { MsEdgeTTS, OUTPUT_FORMAT } = pkg

export const GEMINI_MODEL = 'gemini-3.8-flash-tts'
export const MAX_CHARS = 3500
const MP3_BITRATE = 128

const GEMINI_VOICES = { female: 'Sulafat', male: 'Charon' }
const EDGE_VOICES = { female: 'ne-NP-HemkalaNeural', male: 'ne-NP-SagarNeural' }

export const MOODS = {
  anchor: {
    label: 'समाचार वाचक',
    style: 'calm, confident, warm and natural Nepali news anchor, expressive but measured, short natural pauses'
  },
  excited: {
    label: 'उत्साहित',
    style: 'enthusiastic, energetic and joyful news reader, excited inflection, lively pacing, natural pauses'
  },
  serious: {
    label: 'गम्भीर',
    style: 'solemn, serious and respectful news reader, slow thoughtful pacing, gentle emphasis on key facts'
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

/** प्राकृतिक विरामका लागि Gemini inline tags */
export function addPauses(text, mood = 'anchor') {
  let out = String(text)
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+।\s*/g, '। <short pause> ')
    .replace(/\s*\?\s*/g, '? <short pause> ')
    .replace(/<short pause>\s*(?=<short pause>)/g, '')
    .trim()
  if (mood === 'serious') out = out.replace(/। <short pause>/g, '। <long pause>')
  return out.replace(/\s*(<short pause>|<long pause>)\s*$/, '').slice(0, MAX_CHARS)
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

export async function geminiTts(text, voice = 'female', mood = 'anchor', apiKey) {
  if (!apiKey) throw new Error('Gemini key missing')
  const style = (MOODS[mood] || MOODS.anchor).style
  const payload = {
    model: GEMINI_MODEL,
    input: [{
      type: 'user_input',
      content: [{
        type: 'text',
        text: addPauses(text, mood),
        annotations: [{ type: 'speech_metadata', style }]
      }]
    }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: GEMINI_VOICES[voice] || GEMINI_VOICES.female }] }
  }

  let lastErr
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/interactions?key=${apiKey}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(35_000)
    })
    if (r.ok) return { buf: extractAudio(await r.json()), mime: 'audio/wav', engine: 'gemini-3.8-tts' }
    const raw = await r.text()
    lastErr = new Error(`gemini ${r.status}: ${raw.slice(0, 180)}`)
    if (r.status === 429 || r.status >= 500) {
      const m = raw.match(/retry in (\d+)s/i)
      await sleep(m ? Math.min(Number(m[1]) + 1, 12) * 1000 : 1500 * (attempt + 1))
      continue
    }
    break
  }
  throw lastErr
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

export async function edgeTts(text, voice = 'female') {
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 10_000, synthesisTimeoutMs: 28_000 })
  try {
    await tts.setMetadata(EDGE_VOICES[voice] || EDGE_VOICES.female, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3)
    const { audioStream } = tts.toStream(String(text).slice(0, MAX_CHARS))
    const buf = await collect(audioStream)
    if (!buf.length) throw new Error('empty audio')
    return { buf, mime: 'audio/mpeg', engine: 'edge-neural' }
  } finally {
    try { tts.close() } catch { /* ignore */ }
  }
}

/** एक खण्डको आवाज — Gemini पहिले, असफल भए Edge */
export async function synthesize(text, voice, mood, env = process.env) {
  const key = env.GEMINI_API_KEY || env.GOOGLE_API_KEY
  if (key) {
    try {
      return await geminiTts(text, voice, mood, key)
    } catch (e) {
      console.warn('[tts] gemini failed, using edge:', String(e.message).slice(0, 120))
    }
  }
  return edgeTts(text, voice)
}

/** WAV (PCM) → MP3। MP3 भइसकेको भए 그대로 फिर्ता। */
export function toMp3(buf, mime) {
  if (mime === 'audio/mpeg') return { buf, bitrate: 96 }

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

  const encoder = new lamejs.Mp3Encoder(1, fmt.sampleRate, MP3_BITRATE)
  const parts = []
  const block = 1152
  for (let i = 0; i < samples.length; i += block) {
    const mp3 = encoder.encodeBuffer(samples.subarray(i, Math.min(i + block, samples.length)))
    if (mp3.length) parts.push(Buffer.from(mp3))
  }
  const tail = encoder.flush()
  if (tail.length) parts.push(Buffer.from(tail))
  if (!parts.length) throw new Error('MP3 encode empty')
  return { buf: Buffer.concat(parts), bitrate: MP3_BITRATE }
}

/** वाक्य-सीमामा खण्ड विभाजन (TTS को ३,५०० अक्षर सीमाभित्र) */
export function splitForSpeech(text, max = 3200) {
  const clean = String(text || '').replace(/\r/g, '').trim()
  if (!clean) return []
  if (clean.length <= max) return [clean]

  const parts = clean.split(/(?<=[।?!])\s+/)
  const chunks = []
  let cur = ''
  for (const part of parts) {
    const p = part.length > max ? part.slice(0, max) : part
    if ((cur + ' ' + p).trim().length > max && cur) {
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
 * पूरो बुलेटिन → एउटा MP3।
 * खण्डहरू छुट्टाछुट्टै synthesize गरेर MP3 फ्रेम जोडिन्छन्।
 */
export async function synthesizeSpeech({ text, voice = 'female', mood = 'anchor', env = process.env }) {
  const chunks = splitForSpeech(String(text || '').slice(0, 12_000))
  if (!chunks.length) throw new Error('खाली पाठ')

  const parts = []
  let engine = 'edge-neural'
  let bitrate = 96
  for (const chunk of chunks) {
    const audio = await synthesize(chunk, voice, mood, env)
    const mp3 = toMp3(audio.buf, audio.mime)
    engine = audio.engine
    bitrate = mp3.bitrate
    parts.push(mp3.buf)
  }
  const buf = Buffer.concat(parts)
  const durationSeconds = Math.max(1, Math.round((buf.length * 8) / (bitrate * 1000)))
  return { buf, mime: 'audio/mpeg', engine, durationSeconds, chunks: chunks.length }
}
