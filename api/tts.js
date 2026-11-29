// WellNews TTS — भावनात्मक नेपाली आवाज (सबै कन्फिग Supabase app_config.tts बाट)
import { loadTtsConfig, synthesize, toMp3 } from '../tts-core.js'
import { required } from '../server-config.js'

// serverless instances टिक्दैनन् — तर एउटै instance भित्र repeat call बचाउँछ
const cache = new Map()
const CACHE_TTL = 1000 * 60 * 60 * 6

function cacheKey(...parts) {
  let h = 0
  const s = parts.join('|')
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0
  return String(h)
}

async function ttsState(env) {
  const cfg = await loadTtsConfig(env)
  const model = String(required(cfg, 'model'))
  const models = [...new Set(required(cfg, 'models').map(String))]
  if (!models.length) throw new Error('app_config.tts.models खाली हुनुहुँदैन')
  const voices = required(cfg, 'voices')
  const moods = required(cfg, 'moods')
  const maxChars = Number(required(cfg, 'maxChars'))
  const mp3Bitrate = Number(required(cfg, 'mp3Bitrate'))
  const defaultVoice = String(required(cfg, 'defaultVoice'))
  const defaultMood = String(required(cfg, 'defaultMood'))
  if (!Number.isFinite(maxChars) || maxChars <= 0 || !Number.isFinite(mp3Bitrate) || mp3Bitrate <= 0) {
    throw new Error('app_config.tts.maxChars/mp3Bitrate मान्य हुनुपर्छ')
  }
  return { cfg, model, models, voices, moods, maxChars, mp3Bitrate, defaultVoice, defaultMood }
}

export default async function handler(req, res) {
  const env = process.env
  res.setHeader('content-type', 'application/json')

  let state
  try {
    state = await ttsState(env)
  } catch (e) {
    return res.status(503).json({ error: `TTS config unavailable: ${String(e.message || e).slice(0, 200)}` })
  }

  if (req.method === 'GET') {
    return res.status(200).json({
      ready: true,
      free: true,
      lang: state.cfg.lang || '',
      model: state.model,
      models: state.models,
      engines: {
        gemini: state.models,
        edge: Object.values(state.voices.edge || {})
      },
      voices: state.voices,
      moods: state.moods,
      speeds: state.cfg.speeds || [],
      defaultVoice: state.defaultVoice,
      defaultMood: state.defaultMood,
      maxChars: state.maxChars,
      mp3Bitrate: state.mp3Bitrate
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
  const voice = body.voice || state.defaultVoice
  const mood = body.mood || state.defaultMood
  if (!(state.voices.gemini?.[voice] || state.voices.edge?.[voice])) {
    return res.status(400).json({ error: `अमान्य voice: ${voice}` })
  }
  if (!state.moods[mood]) return res.status(400).json({ error: `अमान्य mood: ${mood}` })

  const limited = text.slice(0, state.maxChars)
  const key = cacheKey(limited, voice, mood, state.models.join(','))
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL) {
    res.setHeader('content-type', hit.mime)
    res.setHeader('X-TTS-Engine', hit.engine + '-cache')
    res.setHeader('Cache-Control', 'public, max-age=86400')
    return res.status(200).send(hit.buf)
  }

  let audio
  try {
    const synthesized = await synthesize(limited, voice, mood, env, state.cfg)
    // Gemini WAV लाई config bitrate मा MP3 बनाउँछौँ; Edge MP3 जस्ताको तस्तै फिर्ता।
    const mp3 = synthesized.mime !== 'audio/mpeg'
      ? toMp3(synthesized.buf, synthesized.mime, state.mp3Bitrate)
      : synthesized
    audio = { ...synthesized, ...mp3, mime: 'audio/mpeg' }
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e).slice(0, 300) })
  }

  const result = { buf: audio.buf, mime: 'audio/mpeg', engine: audio.engine, at: Date.now() }
  cache.set(key, result)
  if (cache.size > 60) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0]
    if (oldest) cache.delete(oldest[0])
  }
  res.setHeader('content-type', result.mime)
  res.setHeader('X-TTS-Engine', result.engine)
  res.setHeader('Cache-Control', 'public, max-age=86400')
  return res.status(200).send(result.buf)
}

export const config = { maxDuration: 60 }
