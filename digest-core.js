/**
 * WellNews — अडियो बुलेटिन कोर (server-side)
 * • फटाफट: नयाँ समाचार आएपछि १–२ मिनेट
 * • बिहान/साँझ: दिनमा दुई पटक ५ मिनेटको सारांश
 * सबै स्क्रिप्ट शुद्ध नेपाली, MP3 Supabase Storage मा।
 */
import {
  dbConfig, dbFetch, llmChain, generate, cleanNepali, hasLatin
} from './pipeline-core.js'
import { synthesizeSpeech } from './tts-core.js'
import { queueDigestSocial } from './social-core.js'

const BUCKET = 'digests'
const MAX_STORIES = { fatafat: 5, morning: 10, evening: 10 }
const TARGET_CHARS = { fatafat: '४५०–६५०', morning: '३४००–३९००', evening: '३४००–३९००' }

const BULLETIN_SYSTEM = [
  'तपाईं वेलन्युजका अनुभवी नेपाली समाचार वाचक हुनुहुन्छ। रेडियो समाचार बुलेटिनजस्तै स्वाभाविक, स्पष्ट र सम्मानजनक नेपालीमा लेख्नुहुन्छ।',
  'कडा नियम:',
  '- केवल देवनागरी नेपाली। कुनै अंग्रेजी अक्षर, शब्द वा संक्षेप नलेख्नुहोस्।',
  '- Markdown, heading, bullet, कोड फेन्स, उद्धरण चिन्ह नप्रयोग गर्नुहोस्। सादा पाठ मात्र।',
  '- श्रोताले सुन्दै गरेको जस्तो छोटो वाक्य प्रयोग गर्नुहोस्। लामो वाक्य नलेख्नुहोस्।',
  '- दिइएका समाचारमा भएको तथ्य मात्र भन्नुहोस्। नयाँ नाम, संख्या वा दाबी नथप्नुहोस्।',
  '- सुरुमा छोटो परिचय, त्यसपछि क्रमशः समाचार, अन्त्यमा एक लाइन समापन लेख्नुहोस्।',
  '- क्रम नेपाली अंक/शब्दमा दिनुहोस्: एक। दुई। तीन। ...',
  '- शीर्षक दोहोर्याउनु बिना समाचारको सार बोल्नुहोस्।'
].join('\n')

const POLISH_SYSTEM = [
  'तपाईं वेलन्युजका वरिष्ठ नेपाली सम्पादक हुनुहुन्छ।',
  'दिइएको समाचार बुलेटिनमा भएको कुनै पनि रोमन अक्षर वा अंग्रेजी शब्दलाई स्वाभाविक देवनागरी नेपालीमा बदल्नुहोस्।',
  '- क्रम, तथ्य, संख्या र अर्थ नबदल्नुहोस्।',
  '- Markdown वा चिन्ह नप्रयोग गर्नुहोस्। सम्पादित पूरा बुलेटिन मात्र फिर्ता गर्नुहोस्।'
].join('\n')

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

/** LLM उपलब्ध नभए पनि बुलेटिन चलिरहोस् — समाचारबाटै सरल स्क्रिप्ट */
function fallbackScript(stories, kind) {
  const intro = kind === 'fatafat'
    ? 'वेलन्युज फटाफट। अहिलेका मुख्य समाचारहरू।'
    : kind === 'morning'
      ? 'सुप्रभात। वेलन्युजको बिहानको सारांश सुरु हुँदैछ।'
      : 'सुसाँझ। वेलन्युजको साँझको सारांश सुरु हुँदैछ।'
  const marks = ['एक', 'दुई', 'तीन', 'चार', 'पाँच', 'छ', 'सात', 'आठ', 'नौ', 'दश']
  const per = kind === 'fatafat' ? 130 : 330
  const items = stories.slice(0, 10).map((s, i) => {
    const body = String(s.body || '').replace(/\s+/g, ' ')
    const first = body.split(/(?<=[।?!])\s+/).filter(Boolean)[0] || s.title
    const brief = first.length > per ? first.slice(0, per).replace(/\s+\S*$/, '') + '।' : first
    return `${marks[i] || ''}। ${brief}`.replace(/^।\s*/, '')
  })
  const outro = kind === 'fatafat'
    ? 'यी थिए अहिलेका मुख्य समाचार। वेलन्युजमा निरन्तर अपडेट हेर्नुहोस्।'
    : 'आजका मुख्य समाचार यसैँगरी सकिए। थप जानकारी वेलन्युजमा उपलब्ध छ।'
  return cleanNepali([intro, ...items, outro].join('\n\n'))
}

async function bulletinScript(stories, kind, chain, log) {
  const n = stories.length
  const label = kind === 'fatafat' ? 'फटाफट' : kind === 'morning' ? 'बिहानको सारांश' : 'साँझको सारांश'
  const intro = kind === 'fatafat'
    ? `तल ${n} वटा हालै प्रकाशित समाचार छन्। १–२ मिनेटको “वेलन्युज फटाफट” बुलेटिन लेख्नुहोस्। सबै समाचार क्रमशः समेट्नुहोस्। सुरुमा “वेलन्युज फटाफट। अहिलेका मुख्य समाचारहरू।” भन्नुहोस्।`
    : `तलका समाचारमा आधारित ${label} तयार गर्नुहोस्। ${kind === 'morning' ? 'सुरुमा “सुप्रभात। वेलन्युजको बिहानको सारांश सुरु हुँदैछ।”' : 'सुरुमा “सुसाँझ। वेलन्युजको साँझको सारांश सुरु हुँदैछ।”'} भन्नुहोस्। मुख्य ८–१० समाचार समेट्नुहोस्। अन्त्यमा आजका समाचार यसैँगरी सकिएको जानकारी दिनुहोस्।`

  const prompt = [
    intro,
    `कुल लम्बाइ ${TARGET_CHARS[kind]} अक्षर।`,
    '',
    storyStoriesText(stories),
    '',
    'माथिको जानकारीमा आधारित पूरा बुलेटिन लेख्नुहोस्।'
  ].join('\n')

  let raw
  try {
    raw = await generate(chain, BULLETIN_SYSTEM, prompt, log)
  } catch (e) {
    log(`LLM अनुपलब्ध — समाचारबाटै बुलेटिन: ${String(e.message).slice(0, 90)}`)
    return validateScript(fallbackScript(stories, kind), stories, kind)
  }
  let script = cleanNepali(raw)

  if (hasLatin(script)) {
    log('बुलेटिनमा रोमन अक्षर — नेपालीकरण पास')
    try {
      raw = await generate(chain, POLISH_SYSTEM, `${script}\n\nसबै रोमन अक्षर हटाएर शुद्ध देवनागरी नेपालीमा पूरा बुलेटिन फिर्ता गर्नुहोस्।`, log)
      script = cleanNepali(raw)
    } catch (e) {
      log(`नेपालीकरण असफल — fallback: ${String(e.message).slice(0, 90)}`)
      script = fallbackScript(stories, kind)
    }
  }
  return validateScript(script, stories, kind)
}

function validateScript(script, stories, kind) {
  if (hasLatin(script)) throw new Error('बुलेटिन नेपालीकरण गर्न सकिएन')
  if ((script.match(/[\u0900-\u097F]/g) || []).length < 120) throw new Error('बुलेटिन धेरै छोटो छ')

  // ५ मिनेट पूरा गर्न छोटो स्क्रिप्टमा समाचारका थप वाक्य जोड्छौँ
  const min = kind === 'fatafat' ? 480 : 3300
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
  // TTS खण्ड सीमाभित्र रहोस्
  if (script.length > 11_500) script = script.slice(0, 11_500).replace(/\s+\S*$/, '') + '।'
  return script
}

async function uploadMp3(db, filename, buf) {
  const r = await fetch(`${db.url}/storage/v1/object/${BUCKET}/${filename}`, {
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
  return `${db.url}/storage/v1/object/public/${BUCKET}/${filename}`
}

/**
 * नयाँ बुलेटिन बनाउँछ र प्रकाशित गर्छ।
 * @returns {{ok:boolean, skipped?:boolean, reason?:string, id?:string, audioUrl?:string}}
 */
export async function generateDigest({ env = process.env, kind = 'fatafat', force = false, log = () => {} } = {}) {
  if (!['fatafat', 'morning', 'evening'].includes(kind)) throw new Error('अमान्य बुलेटिन प्रकार')
  const db = dbConfig(env)
  const chain = llmChain(env)
  if (!chain.length) throw new Error('LLM key सेट गरिएको छैन')

  const slot = kind === 'fatafat' ? null : nepalDateKey()

  if (!force && slot) {
    const dup = await dbFetch(db, 'audio_digests', { query: `?select=id&kind=eq.${kind}&slot=eq.${slot}&limit=1` })
    if (dup?.length) return { ok: true, skipped: true, reason: 'आजको बुलेटिन पहिले नै छ', kind, slot }
  }

  let since
  if (kind === 'fatafat' && !force) {
    const last = await dbFetch(db, 'audio_digests', {
      query: '?select=created_at&kind=eq.fatafat&order=created_at.desc&limit=1'
    })
    since = last?.[0]?.created_at ? new Date(last[0].created_at) : new Date(Date.now() - 30 * 60_000)
  } else {
    since = new Date(Date.now() - 16 * 60 * 60_000)
  }

  const query = [
    '?select=id,title,body,beat,published_at',
    'stage=eq.5',
    `published_at=gt.${encodeURIComponent(since.toISOString())}`,
    `order=published_at.desc&limit=${MAX_STORIES[kind]}`
  ].join('&')
  let stories = await dbFetch(db, 'stories', { query })
  stories = (stories || []).filter(s => s.title && /[\u0900-\u097F]/.test(s.title) && !hasLatin(s.title))
  if (!stories.length) return { ok: true, skipped: true, reason: 'नयाँ प्रकाशित समाचार छैन', kind, slot, since: since.toISOString() }

  log(`${kind}: ${stories.length} समाचारबाट बुलेटिन तयार गर्दै`)
  const script = await bulletinScript(stories, kind, chain, log)
  const audio = await synthesizeSpeech({ text: script, voice: 'female', mood: kind === 'fatafat' ? 'excited' : 'anchor', env })
  log(`${kind}: अडियो तयार (${audio.durationSeconds} सेकेन्ड, ${audio.engine}, ${audio.chunks} खण्ड)`)

  const stamp = nepalDateKey().replace(/-/g, '')
  const filename = `${kind}-${stamp}-${Date.now().toString(36)}.mp3`
  const audioUrl = await uploadMp3(db, filename, audio.buf)

  const row = {
    id: newId(kind),
    kind,
    title: kind === 'fatafat' ? 'न्युज फटाफट' : kind === 'morning' ? 'बिहानको सारांश' : 'साँझको सारांश',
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
  // force ले पुनः उत्पादन गर्दा पुरानो_slot हटाउँछ (unique index बचाउन)
  if (slot && force) {
    try {
      await dbFetch(db, 'audio_digests', {
        method: 'DELETE', query: `?kind=eq.${kind}&slot=eq.${slot}`, prefer: 'return=minimal'
      })
    } catch { /* पुरानो रेकर्ड नभएको हुन सक्छ */ }
  }
  await dbFetch(db, 'audio_digests', { method: 'POST', body: row, prefer: 'return=minimal' })
  log(`${kind}: प्रकाशित ✓`)

  // सामाजिक सञ्जालमा स्वतः पोस्टको लागि queue (Facebook मात्र; token नभए blocked)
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

export async function listDigests({ env = process.env, kind = null, limit = 12 } = {}) {
  const db = dbConfig(env)
  const n = Math.max(1, Math.min(30, Number(limit) || 12))
  const parts = ['?select=id,kind,title,script,audio_url,duration_seconds,headlines,headline_count,engine,slot,created_at']
  if (['fatafat', 'morning', 'evening'].includes(kind)) parts.push(`kind=eq.${kind}`)
  parts.push(`order=created_at.desc&limit=${n}`)
  const rows = await dbFetch(db, 'audio_digests', { query: parts.join('&') })
  return rows || []
}
