/**
 * WellNews — अडियो बुलेटिन कोर (server-side)
 * • फटाफट: नयाँ समाचार आएपछि १–२ मिनेट
 * • बिहान/साँझ: दिनमा दुई पटक ५ मिनेटको सारांश
 * सबै स्क्रिप्ट शुद्ध नेपाली, MP3 Supabase Storage मा।
 * कन्फिग/प्रम्प्ट/लेबल Supabase app_config बाट मात्र लोड हुन्छ।
 */
import { dbConfig, dbFetch } from './server-db.js'
import { getConfigKey, loadFullConfig, required, withNepaliStyle } from './server-config.js'
import { llmChain } from './llm-core.js'
import { generate, cleanNepali, hasLatin, renderPrompt } from './pipeline-core.js'
import { synthesizeSpeech } from './tts-core.js'
import { queueDigestSocial } from './social-core.js'

function nepalDateKey(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(d)
}

function newId(kind) {
  return `${kind.slice(0, 2)}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

function storyStoriesText(stories) {
  return stories.map((s, i) => [
    `${i + 1}. ${s.title}`,
    (s.body || '').replace(/\s+/g, ' ').slice(0, 520)
  ].join('\n')).join('\n\n')
}

/** LLM उपलब्ध नभए पनि बुलेटिन चलिरहोस् — समाचारबाटै सरल स्क्रिप्ट (config बाट) */
function fallbackScript(stories, kind, cfg) {
  const intro = required(cfg, `digest.intro.${kind}`)
  const marks = required(cfg, 'digest.marks')
  const per = required(cfg, `digest.perStoryChars.${kind}`)
  const limit = Number(required(cfg, 'digest.storyLimit'))
  const items = stories.slice(0, limit).map((s, i) => {
    const body = String(s.body || '').replace(/\s+/g, ' ')
    const first = body.split(/(?<=[।?!])\s+/).filter(Boolean)[0] || s.title
    const brief = first.length > per ? first.slice(0, per).replace(/\s+\S*$/, '') + '।' : first
    return `${marks[i] || ''}। ${brief}`.replace(/^।\s*/, '')
  })
  const outro = required(cfg, `digest.outro.${kind === 'fatafat' ? 'fatafat' : 'daily'}`)
  return cleanNepali([intro, ...items, outro].join('\n\n'))
}

async function bulletinScript(stories, kind, chain, cfg, log) {
  const prompt = renderPrompt(required(cfg, 'prompts.bulletin.user'), {
    intro: required(cfg, `digest.intro.${kind}`),
    count: String(stories.length),
    targetChars: required(cfg, `digest.targetChars.${kind}`),
    stories: storyStoriesText(stories),
    instruction: required(cfg, 'prompts.bulletin.instruction')
  })

  let raw
  try {
    raw = await generate(chain, withNepaliStyle(cfg, required(cfg, 'prompts.bulletin.system')), prompt, log)
  } catch (e) {
    log(`LLM अनुपलब्ध — समाचारबाटै बुलेटिन: ${String(e.message).slice(0, 90)}`)
    return validateScript(fallbackScript(stories, kind, cfg), stories, kind, cfg)
  }
  let script = cleanNepali(raw)

  if (hasLatin(script)) {
    log('बुलेटिनमा रोमन अक्षर — नेपालीकरण पास')
    try {
      const polishPrompt = String(required(cfg, 'digest.polishPrompt'))
        .replace('{script}', script)
      raw = await generate(chain, withNepaliStyle(cfg, required(cfg, 'prompts.bulletin.polish')), polishPrompt, log)
      script = cleanNepali(raw)
    } catch (e) {
      log(`नेपालीकरण असफल — fallback: ${String(e.message).slice(0, 90)}`)
      script = fallbackScript(stories, kind, cfg)
    }
  }
  return validateScript(script, stories, kind, cfg)
}

function validateScript(script, stories, kind, cfg) {
  if (hasLatin(script)) throw new Error('बुलेटिन नेपालीकरण गर्न सकिएन')
  if ((script.match(/[\u0900-\u097F]/g) || []).length < 120) throw new Error('बुलेटिन धेरै छोटो छ')

  const min = Number(required(cfg, `digest.minChars.${kind}`))
  if (script.length < min) {
    const extra = []
    for (const s of stories) {
      const sentences = String(s.body || '').split(/(?<=[।?!])\s+/).filter(Boolean)
      for (const sent of sentences) {
        if (script.length + extra.join(' ').length + sent.length >= min + 250) break
        if (sent.length > 40 && !extra.includes(sent)) extra.push(sent)
      }
      if (script.length + extra.join(' ').length >= min) break
    }
    if (extra.length) {
      const parts = script.trim().split(/\n{2,}/)
      const outro = parts.pop()
      script = [...parts, cleanNepali(extra.join(' ')), outro].filter(Boolean).join('\n\n')
    }
  }

  if (hasLatin(script)) throw new Error('थप वाक्य नेपालीकरण गर्न सकिएन')
  const max = Number(required(cfg, 'digest.maxScriptChars'))
  if (script.length > max) script = script.slice(0, max).replace(/\s+\S*$/, '') + '।'
  return script
}

async function uploadMp3(db, bucket, filename, buf) {
  const r = await fetch(`${db.url}/storage/v1/object/${bucket}/${filename}`, {
    method: 'POST',
    headers: {
      apikey: db.key,
      authorization: `Bearer ${db.key}`,
      'content-type': 'audio/mpeg',
      'x-upsert': 'true'
    },
    body: buf,
    signal: AbortSignal.timeout(25_000)
  })
  const txt = await r.text()
  if (!r.ok) throw new Error(`storage upload: ${r.status} ${txt.slice(0, 180)}`)
  return `${db.url}/storage/v1/object/public/${bucket}/${filename}`
}

const authHeader = db => ({ apikey: db.key, authorization: `Bearer ${db.key}` })

/** कुन इन्जिनका अडियो सार्वजनिक गर्ने भन्ने सूची app_config.digest.audioEngines बाट मात्र लिइन्छ */
function audioEngines(cfg) {
  const list = required(cfg, 'digest.audioEngines')
  const engines = [...new Set((Array.isArray(list) ? list : []).map(String).filter(Boolean))]
  if (!engines.length) throw new Error('app_config.digest.audioEngines खाली हुनुहुँदैन')
  return engines
}

/** सार्वजनिक URL बाट storage object निकाल्छ — पुराना MP3 मेटाउन */
function objectNameFromUrl(url, bucket) {
  const marker = `/storage/v1/object/public/${bucket}/`
  const i = String(url || '').indexOf(marker)
  return i >= 0 ? decodeURIComponent(String(url).slice(i + marker.length).split('?')[0]) : ''
}

/**
 * पुराना र गैर-Gemini बुलेटिन + तिनका MP3 हटाउँछ — storage खर्च नियन्त्रण।
 * सीमा app_config.digest.retentionHours र अनुमति सूची audioEngines बाट मात्र लिइन्छ।
 */
export async function pruneDigests({ env = process.env, log = () => {} } = {}) {
  const cfg = await loadFullConfig(env)
  const hours = Number(required(cfg, 'digest.retentionHours'))
  if (!Number.isFinite(hours) || hours <= 0) throw new Error('app_config.digest.retentionHours मान्य हुनुपर्छ')
  const engines = audioEngines(cfg)
  const db = dbConfig(env)
  const bucket = String(required(cfg, 'digest.bucket'))
  const cutoff = new Date(Date.now() - hours * 3_600_000).toISOString()
  const cutoffMs = Date.parse(cutoff)
  const rows = await dbFetch(db, 'audio_digests', {
    query: '?select=id,audio_url,engine,created_at&order=created_at.asc&limit=500'
  })
  const stale = (rows || []).filter(row => {
    const at = Date.parse(row.created_at || '')
    const tooOld = Number.isFinite(at) && at < cutoffMs
    const wrongEngine = !engines.includes(String(row.engine || ''))
    return tooOld || wrongEngine
  })

  let removedStale = 0
  let removedEngine = 0
  for (const row of stale) {
    const name = objectNameFromUrl(row.audio_url, bucket)
    if (name) {
      try {
        await fetch(`${db.url}/storage/v1/object/${bucket}/${name}`, {
          method: 'DELETE',
          headers: authHeader(db),
          signal: AbortSignal.timeout(15_000)
        })
      } catch (e) {
        log(`पुरानो MP3 मेटाउन सकिएन: ${String(e.message).slice(0, 80)}`)
      }
    }
    try {
      await dbFetch(db, 'audio_digests', {
        method: 'DELETE', query: `?id=eq.${encodeURIComponent(row.id)}`, prefer: 'return=minimal'
      })
      if (!engines.includes(String(row.engine || ''))) removedEngine++
      else removedStale++
    } catch (e) {
      log(`पुरानो बुलेटिन मेटाउन सकिएन: ${String(e.message).slice(0, 80)}`)
    }
  }

  // /api/tts को साझा क्यास (tts/ फोल्डर) पनि सोही सीमामा सफा गर्छौँ।
  let prunedCache = 0
  for (let i = 0; i < 50; i++) {
    let items = []
    try {
      const r = await fetch(`${db.url}/storage/v1/object/list/${bucket}`, {
        method: 'POST',
        headers: { ...authHeader(db), 'content-type': 'application/json' },
        body: JSON.stringify({ prefix: 'tts/', limit: 100, offset: 0, sortBy: { column: 'created_at', order: 'asc' } }),
        signal: AbortSignal.timeout(15_000)
      })
      if (!r.ok) break
      items = await r.json()
    } catch { break }
    if (!Array.isArray(items) || !items.length) break
    let deleted = 0
    for (const it of items) {
      const created = Date.parse(it.created_at || it.updated_at || '')
      if (!Number.isFinite(created) || created >= cutoffMs) break
      try {
        await fetch(`${db.url}/storage/v1/object/${bucket}/tts/${encodeURIComponent(it.name)}`, {
          method: 'DELETE', headers: authHeader(db), signal: AbortSignal.timeout(15_000)
        })
        deleted++
      } catch { break }
    }
    if (!deleted) break
    prunedCache += deleted
  }
  const removed = removedStale + removedEngine
  if (removed || prunedCache) {
    log(`भण्डारण सफा: ${removedStale} पुरानो, ${removedEngine} गैर-Gemini बुलेटिन, ${prunedCache} आवाज क्यास हटाइयो`)
  }
  return { removed, removedStale, removedEngine, prunedCache, hours, cutoff, engines }
}

/**
 * नयाँ बुलेटिन बनाउँछ र प्रकाशित गर्छ।
 * @returns {{ok:boolean, skipped?:boolean, reason?:string, id?:string, audioUrl?:string}}
 */
export async function generateDigest({ env = process.env, kind = 'fatafat', force = false, log = () => {} } = {}) {
  // डटेड required() कुञ्जीहरू (digest.*, prompts.*, tts.*) रूट app_config बाट हल हुन्छन्।
  const [cfg, labels, tts] = await Promise.all([
    loadFullConfig(env),
    getConfigKey(env, 'digestLabels'),
    getConfigKey(env, 'tts')
  ])
  const kinds = required(cfg, 'digest.kinds')
  if (!kinds.includes(kind)) throw new Error('अमान्य बुलेटिन प्रकार')

  const db = dbConfig(env)
  const chain = await llmChain(env)
  if (!chain.length) log('LLM chain खाली — कन्फिग-आधारित बुलेटिन प्रयोग हुनेछ')

  const slot = kind === 'fatafat' ? null : nepalDateKey()

  if (!force && slot) {
    const dup = await dbFetch(db, 'audio_digests', { query: `?select=id&kind=eq.${kind}&slot=eq.${slot}&limit=1` })
    if (dup?.length) return { ok: true, skipped: true, reason: 'आजको बुलेटिन पहिले नै छ', kind, slot }
  }

  const sinceMs = required(cfg, `digest.sinceMs.${kind === 'fatafat' ? 'fatafat' : 'daily'}`)
  const since = new Date(Date.now() - Number(sinceMs))
  const limit = required(cfg, `digest.maxStories.${kind}`)
  const query = [
    '?select=id,title,body,beat,published_at',
    'stage=eq.5',
    `published_at=gt.${encodeURIComponent(since.toISOString())}`,
    `order=published_at.desc&limit=${limit}`
  ].join('&')
  let stories = await dbFetch(db, 'stories', { query })
  stories = (stories || []).filter(s => s.title && /[\u0900-\u097F]/.test(s.title) && !hasLatin(s.title))
  if (!stories.length) return { ok: true, skipped: true, reason: 'नयाँ प्रकाशित समाचार छैन', kind, slot, since: since.toISOString() }

  log(`${kind}: ${stories.length} समाचारबाट बुलेटिन तयार गर्दै`)
  const script = await bulletinScript(stories, kind, chain, cfg, log)
  const voice = required(cfg, 'tts.defaultVoice')
  const mood = required(cfg, `tts.digestMoods.${kind}`)
  const strictGemini = Boolean(required(tts, 'requireGeminiForDigest'))
  // एउटै कन्फिग सबै खण्डहरूमा पास गर्छौँ — प्रति-खण्ड DB कल हुँदैन।
  // strict Gemini: quota सकिएमा Edge audio कहिल्यै प्रकाशित/queue हुँदैन।
  const audio = await synthesizeSpeech({ text: script, voice, mood, env, config: tts, strictGemini })
  const engines = audioEngines(cfg)
  if (!audio.engines?.length || !audio.engines.every(e => engines.includes(String(e)))) {
    throw new Error(`अनुमतिबाहिरको अडियो इन्जिन: ${audio.engines?.join(',') || 'अज्ञात'}`)
  }
  log(`${kind}: अडियो तयार (${audio.durationSeconds} सेकेन्ड, ${audio.engines.join(' + ')}, ${audio.chunks} खण्ड)`)

  const bucket = required(cfg, 'digest.bucket')
  const stamp = nepalDateKey().replace(/-/g, '')
  const filename = `${kind}-${stamp}-${Date.now().toString(36)}.mp3`
  const audioUrl = await uploadMp3(db, bucket, filename, audio.buf)

  const row = {
    id: newId(kind),
    kind,
    title: required(labels, kind),
    script,
    audio_url: audioUrl,
    duration_seconds: audio.durationSeconds,
    story_ids: stories.map(s => s.id),
    headlines: stories.map(s => s.title),
    headline_count: stories.length,
    engine: audio.engine,
    slot,
    created_at: new Date().toISOString()
  }
  if (slot && force) {
    try {
      await dbFetch(db, 'audio_digests', {
        method: 'DELETE', query: `?kind=eq.${kind}&slot=eq.${slot}`, prefer: 'return=minimal'
      })
    } catch { /* पुरानो रेकर्ड नभएको हुन सक्छ */ }
  }
  await dbFetch(db, 'audio_digests', { method: 'POST', body: row, prefer: 'return=minimal' })
  log(`${kind}: प्रकाशित ✓`)

  try { await pruneDigests({ env, log }) } catch (e) {
    log(`भण्डारण सफा असफल (प्रकाशनलाई असर गर्दैन): ${String(e.message).slice(0, 80)}`)
  }

  try {
    await queueDigestSocial({ env, digest: row, log })
  } catch (e) {
    log(`social queue असफल (मुख्य प्रकाशनलाई असर गर्दैन): ${String(e.message).slice(0, 100)}`)
  }

  return {
    ok: true, skipped: false, kind, slot, id: row.id,
    audioUrl, durationSeconds: audio.durationSeconds,
    engine: audio.engine, stories: stories.length, title: row.title
  }
}

export async function listDigests({ env = process.env, kind = null, limit = 12, hours = null } = {}) {
  const cfg = await loadFullConfig(env)
  const db = dbConfig(env)
  const n = Math.max(1, Math.min(100, Number(limit) || 12))
  const parts = ['?select=id,kind,title,script,audio_url,duration_seconds,headlines,headline_count,engine,slot,created_at']
  const kinds = required(cfg, 'digest.kinds')
  const engines = audioEngines(cfg)
  parts.push(`engine=in.(${engines.map(encodeURIComponent).join(',')})`)
  if (kinds.includes(kind)) parts.push(`kind=eq.${kind}`)
  if (Number.isFinite(Number(hours)) && Number(hours) > 0) {
    const since = new Date(Date.now() - Number(hours) * 3_600_000).toISOString()
    parts.push(`created_at=gt.${encodeURIComponent(since)}`)
  }
  parts.push(`order=created_at.desc&limit=${n}`)
  const rows = await dbFetch(db, 'audio_digests', { query: parts.join('&') })
  return rows || []
}
