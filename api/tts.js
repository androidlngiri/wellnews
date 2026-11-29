// WellNews TTS — भावनात्मक नेपाली आवाज
// १) Gemini 3.8 Flash TTS (भावना, उत्साह, विराम — निःशुल्क, नेपाली समर्थित)
// २) fallback: Microsoft Edge neural आवाज (निःशुल्क, key चाहिँदैन)
import pkg from 'msedge-tts'
const { MsEdgeTTS, OUTPUT_FORMAT } = pkg

const GEMINI_MODEL = 'gemini-3.8-flash-tts'
const EDGE_VOICES = { female: 'ne-NP-HemkalaNeural', male: 'ne-NP-SagarNeural' }
const GEMINI_VOICES = {
  female: 'Sulafat',   // warm
  male: 'Charon'       // informative
}
const MAX_CHARS = 3500

// भावना / शैली — श्रोताले छान्न सक्छ
const MOODS = {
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

// serverless instances टिक्दैनन् — तर एउटै instance भित्र repeat call बचाउँछ
const cache = new Map()
const CACHE_TTL = 1000 * 60 * 60 * 6
function cacheKey(...parts) {
  let h = 0
  const s = parts.join('|')
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0
  return String(h)
}
const sleep = ms => new Promise(r => setTimeout(r, ms))

/** वाक्यहरूमा प्राकृतिक विराम थप्छ (Gemini inline tags) */
function addPauses(text, mood) {
  let out = text
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s+।\s*/g, '। <short pause> ')
    .replace(/\s*\?\s*/g, '? <short pause> ')
    .replace(/<short pause>\s*(?=<short pause>)/g, '')
    .trim()
  if (mood === 'serious') out = out.replace(/। <short pause>/g, '। <long pause>')
  // अन्तिम ट्याग हटाउँछ (अनावश्यक silence)
  out = out.replace(/\s*<short pause>\s*$/, '').replace(/\s*<long pause>\s*$/, '')
  return out.slice(0, MAX_CHARS)
}

async function geminiTts(text, voice, mood, apiKey) {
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
      body: JSON.stringify(payload)
    })
    if (r.ok) {
      const data = await r.json()
      let b64 = data.output_audio?.data
      if (!b64) {
        for (const step of data.steps || []) {
          for (const c of step.content || []) if (c.type === 'audio' && c.data) b64 = c.data
        }
      }
      if (!b64) throw new Error('Gemini audio empty')
      const buf = Buffer.from(b64, 'base64')
      if (buf.length < 1000) throw new Error('Gemini audio too small')
      return { buf, mime: 'audio/wav', engine: 'gemini-3.8-tts' }
    }
    const raw = await r.text()
    lastErr = new Error(`gemini ${r.status}: ${raw.slice(0, 200)}`)
    if (r.status === 429 || r.status >= 500) {
      const m = raw.match(/retry in (\d+)s/i)
      const wait = m ? Math.min(Number(m[1]) + 1, 30) * 1000 : 2000 * (attempt + 1)
      await sleep(wait)
      continue
    }
    break
  }
  throw lastErr
}

function collect(stream) {
  return new Promise((resolve, reject) => {
    const chunks = []
    const timer = setTimeout(() => reject(new Error('tts timeout')), 25000)
    stream.on('data', c => chunks.push(Buffer.from(c)))
    stream.on('end', () => { clearTimeout(timer); resolve(Buffer.concat(chunks)) })
    stream.on('error', e => { clearTimeout(timer); reject(e) })
  })
}

async function edgeTts(text, voice) {
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 10000, synthesisTimeoutMs: 25000 })
  try {
    await tts.setMetadata(EDGE_VOICES[voice] || EDGE_VOICES.female, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3)
    const { audioStream } = tts.toStream(text.slice(0, MAX_CHARS))
    const buf = await collect(audioStream)
    if (!buf.length) throw new Error('empty audio')
    return { buf, mime: 'audio/mpeg', engine: 'edge-neural' }
  } finally {
    try { tts.close() } catch { /* ignore */ }
  }
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({
      ready: true,
      engines: ['gemini-3.8-tts', 'edge-neural'],
      moods: Object.keys(MOODS),
      voices: { gemini: GEMINI_VOICES, edge: EDGE_VOICES },
      free: true
    })
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })

  let body = {}
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {})
  } catch (e) {
    return res.status(400).json({ error: 'bad json: ' + e.message })
  }

  const text = String(body.text || '').replace(/\s+/g, ' ').trim()
  if (!text) return res.status(400).json({ error: 'text required' })
  const voice = body.voice === 'male' ? 'male' : 'female'
  const mood = MOODS[body.mood] ? body.mood : 'anchor'
  const key = cacheKey(text.slice(0, MAX_CHARS), voice, mood)

  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL) {
    res.setHeader('Content-Type', hit.mime)
    res.setHeader('X-TTS-Engine', hit.engine + '-cache')
    return res.status(200).send(hit.buf)
  }

  let result
  const apiKey = process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY
  if (apiKey) {
    try {
      result = await geminiTts(text, voice, mood, apiKey)
    } catch (e) {
      console.warn('Gemini TTS failed, using Edge fallback:', e.message)
    }
  }
  if (!result) {
    try {
      result = await edgeTts(text, voice)
    } catch (e) {
      return res.status(502).json({ error: String(e.message || e) })
    }
  }

  cache.set(key, { ...result, at: Date.now() })
  if (cache.size > 60) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0]
    if (oldest) cache.delete(oldest[0])
  }
  res.setHeader('Content-Type', result.mime)
  res.setHeader('X-TTS-Engine', result.engine)
  res.setHeader('Cache-Control', 'public, max-age=86400')
  return res.status(200).send(result.buf)
}

export const config = { maxDuration: 60 }
