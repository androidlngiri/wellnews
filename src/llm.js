/**
 * WellNews — LLM क्लाइन्ट
 * /api/llm (Vite dev proxy) मार्फत एजेन्टलाई लेखाउने। key नभए डेमो मस्यौदा।
 */

let cachedStatus = null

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

const PERSONA = {
  'राजनीति': 'संसद् र सरकारको कभरेज गर्ने वरिष्ठ राजनीतिक संवाददाता',
  'अर्थतन्त्र': 'मौद्रिक नीति र बजार विश्लेषण गर्ने अर्थ संवाददाता',
  'खेलकुद': 'खेलकुद प्रतियोगिता कभर गर्ने खेल संवाददाता',
  'प्रविधि': 'प्रविधि नीति र डिजिटल अधिकार कभर गर्ने संवाददाता',
  'समाज': 'स्वास्थ्य, शिक्षा र सामाजिक न्याय कभर गर्ने संवाददाता',
  'मनोरञ्जन': 'कला र संस्कृति कभर गर्ने संवाददाता',
  'अन्तर्राष्ट्रिय': 'विश्व घटनाक्रमलाई नेपाली सन्दर्भमा व्याख्या गर्ने संवाददाता',
  'अनुसन्धान': 'डेटा र तथ्यमा आधारित अनुसन्धान गर्ने पत्रकार'
}

function systemPrompt(story, agentName) {
  return [
    `तपाईं WellNews समाचार एजेन्सीका ${agentName} हुनुहुन्छ। तपाईंको नेपाली भाषामा उत्कृष्ट पकड छ — तपाईं नेपाली दैनिक पत्रिकाका अनुभवी पत्रकारझैँ लेख्नुहुन्छ।`,
    `भूमिका: ${PERSONA[story.b] || 'समाचार संवाददाता'}।`,
    'नियम:',
    '- शुद्ध, स्वाभाविक नेपाली भाषामा लेख्नुहोस् (देवनागरी)। यो अनुवाद होइन — नेपालीमा सोझै लेखिएको मूल समाचार हो।',
    '- व्याकरण अनिवार्य रूपमा शुद्ध: कर्ता-क्रिया मिल्नुपर्छ (एकवचन/बहुवचन, पुलिङ्ग/स्त्रीलिङ्ग), काल र पक्ष सही हुनुपर्छ।',
    '- गलत शब्द-रूप नलेख्नुहोस् (जस्तै "घट्ना थप्दो छ" होइन — "घटना बढ्दै गएको छ" वा "घटना थपिँदै गएको छ")।',
    '- अंग्रेजी वाक्य-संरचनालाई शब्दशः नेपालीमा नजोड्नुहोस्; नेपाली पत्रकारिताको स्वाभाविक शैलीमा लेख्नुहोस्।',
    '- शीर्षक (पहिलो लाइन) पनि नेपालीमा लेख्नुहोस्। अंग्रेजी शीर्षक नदिनुहोस्।',
    '- Markdown चिन्ह नप्रयोग गर्नुहोस् (bold, heading, bullet, code fence आदि नगर्नुहोस्); सादा पाठ मात्र।',
    '- ३००–४५० शब्दको समाचार संरचना: ब्युरो डेटलाइन, मुख्य तथ्य, सन्दर्भ, भनाइ, अन्त्य।',
    '- तथ्य नबनाउनुहोस्; उपलब्ध जानकारीमा मात्र आधारित रहनुहोस्। अनिश्चित भए "स्रोतका अनुसार" भन्नुहोस्।',
    '- कुनै पनि निष्कर्ष वा पूर्वाग्रह नथोप्नुहोस्।',
    '- शीर्षक दिनुहोस्, त्यसपछि समाचारको मुख्य भाग।'
  ].join('\n')
}

function userPrompt(story) {
  return [
    `शीर्षक/विषय: ${story.t}`,
    'माथिको शीर्षक अंग्रेजीमा भए नेपालीमा अनुवाद गरेर समाचार लेख्नुहोस्।',
    story.desc ? `उपलब्ध जानकारी: ${story.desc}` : '',
    story.src ? `स्रोत: ${story.src}` : '',
    `बिट: ${story.b}`,
    '',
    'माथिका जानकारीलाई आधार मानेर प्रकाशनयोग्य नेपाली समाचार मस्यौदा लेख्नुहोस्।'
  ].filter(Boolean).join('\n')
}

/** LLM बाट मस्यौदा */
/** अंग्रेजी शीर्षक/पाठलाई नेपालीमा अनुवाद गर्ने */
/** स्टोरीको शीर्षक अंग्रेजी छ भने नेपालीमा अनुवाद गरी अपडेट गर्ने */
export async function translateStoryTitle(story) {
  if (!story || !story.t) return story
  if (/[ऀ-ॿ]/.test(story.t)) return story // already Nepali
  const nepali = await translateToNepali(story.t)
  if (nepali && nepali !== story.t) {
    story.t = nepali
  }
  return story
}

export async function translateToNepali(text) {
  if (!text) return text
  // यदि पाठमा देवनागरी छ भने अनुवाद आवश्यक छैन
  if (/[ऀ-ॿ]/.test(text)) return text

  const status = await llmStatus()
  if (!status.ready) {
    // LLM छैन भने मूल पाठ फिर्ता गर्ने
    return text
  }

  try {
    const res = await fetch('/api/llm', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        system: 'तपाईं नेपाली समाचार शीर्षक अनुवादक हुनुहुन्छ। दिइएको अंग्रेजी समाचार शीर्षकलाई स्वाभाविक, संक्षिप्त र पत्रकारिता-योग्य नेपाली (देवनागरी) मा अनुवाद गर्नुहोस्। शाब्दिक अनुवाद नगर्नुहोस् — नेपाली पाठकले पढ्दा स्वाभाविक लाग्ने गरी लेख्नुहोस्। केवल अनुवादित शीर्षक मात्र फिर्ता गर्नुहोस्।',
        prompt: text,
        temperature: 0.3,
        maxTokens: 1500
      })
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok && data.text) return cleanText(data.text)
  } catch { /* ignore */ }
  return text
}

/** नेपाली (देवनागरी) पाठको व्याकरण सुधार — पुराना खराब मस्यौदा मर्मत गर्न */
export async function polishNepali(text, title = '') {
  if (!text) return text
  const status = await llmStatus()
  if (!status.ready) return text

  try {
    const res = await fetch('/api/llm', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        system: 'तपाईं नेपाली भाषाका वरिष्ठ सम्पादक हुनुहुन्छ, जसको नेपाली व्याकरणमा पूर्ण पकड छ। दिइएको समाचारमा व्याकरणिक त्रुटि (कर्ता-क्रिया नमिलेका, गलत शब्द-रूप, अस्वाभाविक वाक्य-संरचना) भए सच्याउनुहोस्। अर्थ र तथ्य नबदल्नुहोस्; वाक्य घटाउनु वा थप्नु हुँदैन। स्वाभाविक, पत्रकारिता-योग्य शुद्ध नेपालीमा पूरा समाचार फिर्ता गर्नुहोस्। Markdown चिन्ह नप्रयोग गर्नुहोस्।',
        prompt: title ? `शीर्षक: ${title}\n\nसमाचार:\n${text}` : text,
        temperature: 0.3,
        maxTokens: 2000
      })
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok && data.text) return cleanText(data.text)
  } catch { /* ignore */ }
  return text
}

export async function generateDraft(story, agentName = 'संवाददाता') {
  const status = await llmStatus()

  if (!status.ready) {
    return { text: cleanText(demoDraft(story)), demo: true, provider: null }
  }

  const res = await fetch('/api/llm', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      system: systemPrompt(story, agentName),
      prompt: userPrompt(story)
    })
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.text) {
    return { text: cleanText(demoDraft(story)), demo: true, provider: null, error: data.error }
  }

  const cleaned = cleanText(data.text)
  // यदि पहिलो लाइन नेपाली छ भने शीर्षक अपडेट गर्ने
  const firstLine = cleaned.split('\n')[0].trim()
  if (firstLine && /[ऀ-ॿ]/.test(firstLine) && firstLine.length < 120 && !story.t.includes(firstLine)) {
    story.t = firstLine
  }

  return { text: cleaned, demo: false, provider: data.provider, model: data.model }
}

/** मस्यौदा सम्पादन/परिष्कार (फ्याक्ट-चेक पास) */
export async function refineDraft(story, agentName = 'सम्पादक') {
  const status = await llmStatus()

  const fallback = () => cleanText(story.body || demoDraft(story))

  if (!status.ready) {
    return { text: fallback(), demo: true, provider: null }
  }

  const res = await fetch('/api/llm', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      system: [
        `तपाईं WellNews का वरिष्ठ सम्पादक ${agentName} हुनुहुन्छ।`,
        'काम: तलको मस्यौदालाई तथ्य, भाषा, संरचना र शैलीका हिसाबले परिष्कार गर्नुहोस्।',
        'नियम:',
        '- नेपाली व्याकरण र वाक्य संरचना सही राख्नुहोस्। शाब्दिक अनुवाद नगर्नुहोस्।',
        '- तथ्य नबदल्नुहोस्; जानकारी थप्नु परे "स्रोतका अनुसार" भन्नुहोस्।',
        '- Markdown चिन्ह नप्रयोग गर्नुहोस्; सादा पाठ मात्र।',
        '- ३००–४५० शब्द राख्नुहोस्।',
        '- शीर्षक सहित पूरा समाचार फिर्ता गर्नुहोस्।'
      ].join('\n'),
      prompt: [
        `शीर्षक/विषय: ${story.t}`,
        story.desc ? `उपलब्ध जानकारी: ${story.desc}` : '',
        story.src ? `स्रोत: ${story.src}` : '',
        '',
        'वर्तमान मस्यौदा:',
        story.body || '',
        '',
        'परिष्कार गरिएको अन्तिम मस्यौदा लेख्नुहोस्।'
      ].filter(Boolean).join('\n')
    })
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.text) {
    return { text: fallback(), demo: true, provider: null, error: data.error }
  }

  return { text: cleanText(data.text), demo: false, provider: data.provider, model: data.model }
}

/** key नभएको अवस्थामा टेम्प्लेट-आधारित मस्यौदा */
export function demoDraft(story) {
  const today = new Date().toLocaleDateString('ne-NP', { year: 'numeric', month: 'long', day: 'numeric' })
  const src = story.src || 'WellNews संवाददाता'

  return [
    `काठमाडौं। ${story.t}`,
    '',
    `${src} ले दिएको जानकारीअनुसार यस विषयमा थप विवरण संकलन भइरहेको छ। ${story.desc ? story.desc : 'घटनाको पुष्टि स्वतन्त्र स्रोतबाट गर्न बाँकी छ।'}`,
    '',
    `यो विषय ${story.b} डेस्कको प्राथमिकतामा परेको छ। सम्पादकीय टोलीले तथ्य जाँच गर्दै थप सन्दर्भ सामग्री जुटाउने काम गरिरहेको छ।`,
    '',
    `“हामी तथ्यमा आधारित र सन्तुलित रिपोर्टिङ गर्न प्रतिबद्ध छौं,” WellNews का सम्पादकले भने। “पाठकसमक्ष पुग्नुअघि प्रत्येक दाबी स्वतन्त्र रूपमा प्रमाणित गरिन्छ।”`,
    '',
    `यसअघि यही विषयमा विभिन्न सञ्चारमाध्यमले समाचार प्रकाशित गरेका थिए। WellNews ले भने स्वतन्त्र स्रोतबाट पुष्टि भएपछि मात्र थप विवरण सार्वजनिक गर्ने जनाएको छ।`,
    '',
    `थप जानकारी आएपछि यो समाचार अद्यावधिक गरिनेछ।`,
    '',
    `— ${today} · डेमो मस्यौदा (LLM key सेट गरिएको छैन)`
  ].join('\n')
}