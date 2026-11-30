// WellNews TTS — सबै अडियो Gemini बाट मात्र (कन्फिग Supabase app_config.tts बाट)
// Edge/browser आवाज कहिल्यै प्रयोग हुँदैन; quota सकिएमा अडियो फिर्ता गरिँदैन।
import { createHash } from 'node:crypto'
import { loadTtsConfig, synthesize, toMp3, splitForSpeech, kalaTts } from '../tts-core.js'
import { getConfigKey, required } from '../server-config.js'
import { dbConfig } from '../server-db.js'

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
  const [cfg, digest] = await Promise.all([
    loadTtsConfig(env),
    getConfigKey(env, 'digest')
  ])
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
  const strict = cfg.requireGeminiForAllAudio === true || cfg.requireGeminiForDigest === true
  return {
    cfg, digest, model, models, voices, moods, maxChars, mp3Bitrate,
    defaultVoice, defaultMood, strict,
    bucket: String(required(digest, 'bucket'))
  }
}

function authHeaders(db) {
  return { apikey: db.key, authorization: `Bearer ${db.key}` }
}

/** Supabase storage मा पहिले नै भएको Gemini MP3 फिर्ता गर्छ (serverlessहरू बीच साझा क्यास) */
async function cachedAudio(db, bucket, name) {
  try {
    const head = await fetch(`${db.url}/storage/v1/object/${bucket}/${name}`, {
      method: 'HEAD', headers: authHeaders(db), signal: AbortSignal.timeout(8_000)
    })
    if (!head.ok) return null
    const r = await fetch(`${db.url}/storage/v1/object/public/${bucket}/${name}`, {
      signal: AbortSignal.timeout(15_000)
    })
    if (!r.ok) return null
    return Buffer.from(await r.arrayBuffer())
  } catch { return null }
}

async function saveAudio(db, bucket, name, buf) {
  try {
    const r = await fetch(`${db.url}/storage/v1/object/${bucket}/${name}`, {
      method: 'POST',
      headers: { ...authHeaders(db), 'content-type': 'audio/mpeg', 'x-upsert': 'true' },
      body: buf,
      signal: AbortSignal.timeout(25_000)
    })
    if (!r.ok) console.warn('[tts] storage cache upload skipped:', r.status)
  } catch (e) {
    console.warn('[tts] storage cache upload failed:', String(e.message).slice(0, 80))
  }
}

function send(res, buf, engine, cached = false, credit = '') {
  res.setHeader('content-type', 'audio/mpeg')
  res.setHeader('X-TTS-Engine', cached ? `${engine}-cache` : engine)
  if (credit) res.setHeader('X-TTS-Credit', credit)
  res.setHeader('Cache-Control', 'public, max-age=86400')
  return res.status(200).send(buf)
}

export default async function handler(req, res) {
  const env = process.env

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
      engines: { gemini: state.models },
      strictGemini: state.strict,
      fallback: state.cfg.fallback ? {
        articleEnabled: state.cfg.fallback.articleEnabled === true,
        speaker: state.cfg.fallback.speaker || null
      } : null,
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
  if (!state.voices.gemini?.[voice]) {
    return res.status(400).json({ error: `अमान्य voice: ${voice}` })
  }
  if (!state.moods[mood]) return res.status(400).json({ error: `अमान्य mood: ${mood}` })

  const limited = text.slice(0, state.maxChars)
  const modelsText = state.models.join(',')
  const key = cacheKey(limited, voice, mood, modelsText)
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_TTL) return send(res, hit.buf, hit.engine, true, hit.credit)

  const name = `tts/${createHash('sha256').update([limited, voice, mood, modelsText].join('|')).digest('hex')}.mp3`
  const db = dbConfig(env)
  const stored = await cachedAudio(db, state.bucket, name)
  if (stored && stored.length) {
    cache.set(key, { buf: stored, engine: 'gemini', at: Date.now() })
    return send(res, stored, 'gemini', true)
  }

  let audio
  let geminiError = ''
  try {
    const synthesized = await synthesize(limited, voice, mood, env, state.cfg, { strictGemini: state.strict })
    const mp3 = synthesized.mime !== 'audio/mpeg'
      ? toMp3(synthesized.buf, synthesized.mime, state.mp3Bitrate)
      : synthesized
    audio = { ...synthesized, ...mp3, mime: 'audio/mpeg', credit: '' }
  } catch (e) {
    // बुलेटिन/सोसल कहिल्यै यो बाटोमा आउँदैन — योendpoint केवल article player हो।
    geminiError = String(e.message || e).slice(0, 200)
    const fb = state.cfg.fallback
    if (fb?.articleEnabled !== true) {
      return res.status(502).json({ error: geminiError })
    }
    try {
      const parts = []
      let engine = ''
      let credit = ''
      for (const chunk of splitForSpeech(limited, state.maxChars)) {
        const k = await kalaTts(chunk, state.cfg)
        const mp3 = toMp3(k.buf, k.mime, state.mp3Bitrate)
        parts.push(mp3.buf)
        engine = k.engine
        credit = k.credit
      }
      if (!parts.length) throw new Error('empty article text')
      audio = { buf: Buffer.concat(parts), mime: 'audio/mpeg', engine, credit }
    } catch (fbErr) {
      return res.status(502).json({
        error: `${geminiError} | fallback: ${String(fbErr.message || fbErr).slice(0, 180)}`
      })
    }
  }

  cache.set(key, { buf: audio.buf, engine: audio.engine, credit: audio.credit || '', at: Date.now() })
  if (cache.size > 60) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0]
    if (oldest) cache.delete(oldest[0])
  }
  await saveAudio(db, state.bucket, name, audio.buf)
  return send(res, audio.buf, audio.engine, false, audio.credit || '')
}

export const config = { maxDuration: 60 }
