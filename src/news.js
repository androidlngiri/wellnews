/**
 * WellNews — Unified News Service
 * नेपाली RSS स्रोत + वैश्विक News API बाट समाचार ल्याउने सेवा
 */

// ---------- RSS स्रोतहरू ----------
export const NEPALI_RSS_FEEDS = [
  { id: 'gorkhapatra', name: 'गोरखपत्र', url: 'https://gorkhapatraonline.com/rss/', lang: 'ne' },
  { id: 'annapurna', name: 'अन्नपूर्ण पोस्ट', url: 'https://annapurnapost.com/rss', lang: 'ne' },
  { id: 'onlinekhabar', name: 'अनलाइन खबर', url: 'https://www.onlinekhabar.com/rss', lang: 'ne' },
  { id: 'setopati', name: 'सेतोपाटी', url: 'https://www.setopati.com/feed', lang: 'ne' },
  { id: 'ratopati', name: 'रतोपाटी', url: 'https://www.ratopati.com/feed', lang: 'ne' },
  { id: 'khabarhub', name: 'खबरहब', url: 'https://khabarhub.com/rss', lang: 'ne' },
  { id: 'dainiknepal', name: 'दैनिक नेपाल', url: 'https://dainiknepal.com/rss', lang: 'ne' },
  { id: 'kathmandupost', name: 'The Kathmandu Post', url: 'https://kathmandupost.com/rss', lang: 'en' }
]

// ---------- API कन्फिग ----------
const ENV = import.meta.env || {}

const API_CONFIG = {
  newsapi:    { base: 'https://newsapi.org/v2',    key: ENV.VITE_NEWSAPI_KEY },
  gnews:      { base: 'https://gnews.io/api/v4',   key: ENV.VITE_GNEWS_KEY },
  newsdata:   { base: 'https://newsdata.io/api/1', key: ENV.VITE_NEWSDATA_KEY },
  mediastack: { base: 'https://api.mediastack.com/v1', key: ENV.VITE_MEDIASTACK_KEY }
}

export function apiKeyStatus() {
  return {
    newsapi: !!API_CONFIG.newsapi.key,
    gnews: !!API_CONFIG.gnews.key,
    newsdata: !!API_CONFIG.newsdata.key,
    mediastack: !!API_CONFIG.mediastack.key,
    any: Object.values(API_CONFIG).some(c => !!c.key)
  }
}

// ---------- सहायक ----------
function hashId(str) {
  let h = 5381
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0
  return Math.abs(h).toString(36)
}

function stripHTML(html) {
  if (!html) return ''
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim()
  } catch {
    return String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  }
}

function isoDate(value) {
  const d = new Date(value)
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
}

// ---------- RSS पढ्ने ----------
function parseFeedXML(xmlText, feed, max) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml')
  if (doc.querySelector('parsererror')) throw new Error('XML parse error')

  const nodes = Array.from(doc.querySelectorAll('item, entry')).slice(0, max)

  return nodes.map(node => {
    const pick = (...sels) => {
      for (const s of sels) {
        const el = node.querySelector(s)
        if (el && el.textContent && el.textContent.trim()) return el.textContent.trim()
      }
      return ''
    }

    const title = pick('title')
    let link = pick('link')
    if (!link) {
      const linkEl = node.querySelector('link[href]')
      link = linkEl?.getAttribute('href') || ''
    }
    const description = pick('description', 'summary', 'content\\:encoded', 'content')
    const pubDate = pick('pubDate', 'published', 'updated', 'dc\\:date')

    let image = ''
    const media = node.querySelector('media\\:content, media\\:thumbnail, enclosure')
    if (media) image = media.getAttribute('url') || ''
    if (!image) {
      const m = description.match(/<img[^>]+src=["']([^"']+)["']/i)
      if (m) image = m[1]
    }

    return {
      id: `rss-${feed.id}-${hashId(link || title)}`,
      title,
      url: link,
      description: stripHTML(description).slice(0, 280),
      publishedAt: isoDate(pubDate),
      source: { id: feed.id, name: feed.name },
      sourceType: 'rss',
      image,
      language: feed.lang,
      category: 'general'
    }
  }).filter(a => a.title && a.url)
}

/** विकास सर्भरको /api/rss प्रयोग गर्ने, नभए सार्वजनिक proxy */
async function fetchFeedText(feedUrl) {
  const viaDev = `/api/rss?url=${encodeURIComponent(feedUrl)}`
  try {
    const res = await fetch(viaDev)
    if (res.ok) {
      const text = await res.text()
      if (text && text.includes('<')) return text
    }
  } catch { /* विकास proxy उपलब्ध छैन */ }

  const proxies = [
    u => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
    u => `https://corsproxy.io/?${encodeURIComponent(u)}`
  ]
  for (const make of proxies) {
    try {
      const res = await fetch(make(feedUrl))
      if (res.ok) {
        const text = await res.text()
        if (text && text.includes('<')) return text
      }
    } catch { /* अर्को proxy प्रयास */ }
  }
  throw new Error('फिड पढ्न सकिएन')
}

export async function fetchNepaliRSS(maxPerFeed = 8) {
  const results = await Promise.allSettled(
    NEPALI_RSS_FEEDS.map(async feed => {
      const xml = await fetchFeedText(feed.url)
      return parseFeedXML(xml, feed, maxPerFeed)
    })
  )

  const articles = []
  const errors = []

  results.forEach((r, i) => {
    if (r.status === 'fulfilled') articles.push(...r.value)
    else errors.push({ feed: NEPALI_RSS_FEEDS[i].name, error: r.reason?.message || 'त्रुटि' })
  })

  articles.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
  return { articles, errors }
}

// ---------- API फेचरहरू ----------
function normalise(article, api, fallbackSource) {
  return {
    id: `${api}-${hashId(article.url || article.link || article.title || Math.random())}`,
    title: article.title || '',
    url: article.url || article.link || '',
    description: stripHTML(article.description || article.content || '').slice(0, 280),
    publishedAt: isoDate(article.publishedAt || article.pubDate || article.published_at),
    source: { id: api, name: article.source?.name || article.source_id || fallbackSource },
    sourceType: 'api',
    image: article.urlToImage || article.image || article.image_url || '',
    language: article.language || 'en',
    category: article.category?.[0] || article.category || 'general'
  }
}

async function getJSON(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

async function fetchNewsAPI({ category, q, language = 'en', pageSize = 30 }) {
  const key = API_CONFIG.newsapi.key
  if (!key) return []
  const url = new URL(`${API_CONFIG.newsapi.base}/top-headlines`)
  url.searchParams.set('apiKey', key)
  url.searchParams.set('language', language)
  url.searchParams.set('pageSize', String(pageSize))
  if (category && category !== 'general') url.searchParams.set('category', category)
  if (q) url.searchParams.set('q', q)
  const data = await getJSON(url)
  return (data.articles || []).map(a => normalise(a, 'newsapi', 'NewsAPI'))
}

async function fetchGNews({ category, q, language = 'en', pageSize = 30 }) {
  const key = API_CONFIG.gnews.key
  if (!key) return []
  const url = new URL(`${API_CONFIG.gnews.base}/top-headlines`)
  url.searchParams.set('apikey', key)
  url.searchParams.set('lang', language)
  url.searchParams.set('max', String(pageSize))
  if (category && category !== 'general') url.searchParams.set('category', category)
  if (q) url.searchParams.set('q', q)
  const data = await getJSON(url)
  return (data.articles || []).map(a => normalise(a, 'gnews', 'GNews'))
}

async function fetchNewsData({ category, q, language = 'en', pageSize = 30 }) {
  const key = API_CONFIG.newsdata.key
  if (!key) return []
  const url = new URL(`${API_CONFIG.newsdata.base}/latest`)
  url.searchParams.set('apikey', key)
  url.searchParams.set('language', language)
  url.searchParams.set('size', String(Math.min(pageSize, 50)))
  if (category && category !== 'general') url.searchParams.set('category', category)
  if (q) url.searchParams.set('q', q)
  const data = await getJSON(url)
  return (data.results || []).map(a => normalise(a, 'newsdata', 'NewsData'))
}

async function fetchMediastack({ category, q, language = 'en', pageSize = 30 }) {
  const key = API_CONFIG.mediastack.key
  if (!key) return []
  const url = new URL(`${API_CONFIG.mediastack.base}/news`)
  url.searchParams.set('access_key', key)
  url.searchParams.set('languages', language)
  url.searchParams.set('limit', String(pageSize))
  if (category && category !== 'general') url.searchParams.set('categories', category)
  if (q) url.searchParams.set('keywords', q)
  const data = await getJSON(url)
  return (data.data || []).map(a => normalise(a, 'mediastack', 'Mediastack'))
}

export async function fetchGlobalNews(options = {}) {
  const providers = [
    ['NewsAPI', fetchNewsAPI],
    ['GNews', fetchGNews],
    ['NewsData', fetchNewsData],
    ['Mediastack', fetchMediastack]
  ]

  const results = await Promise.allSettled(providers.map(([, fn]) => fn(options)))
  const articles = []
  const errors = []

  results.forEach((r, i) => {
    if (r.status === 'fulfilled') articles.push(...r.value)
    else errors.push({ api: providers[i][0], error: r.reason?.message || 'त्रुटि' })
  })

  const seen = new Set()
  const unique = articles.filter(a => {
    if (!a.url || seen.has(a.url)) return false
    seen.add(a.url)
    return true
  })

  unique.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
  return { articles: unique, errors, hasKeys: apiKeyStatus().any }
}

export async function fetchAllNews(options = {}) {
  const [nepali, global] = await Promise.all([
    fetchNepaliRSS(options.maxPerFeed || 6),
    fetchGlobalNews(options)
  ])

  return {
    nepali: nepali.articles,
    global: global.articles,
    errors: [...nepali.errors, ...global.errors],
    hasApiKeys: global.hasKeys,
    total: nepali.articles.length + global.articles.length,
    fetchedAt: new Date().toISOString()
  }
}

// ---------- श्रेणी ----------
export const CATEGORIES = [
  { id: 'general', label: 'सामान्य' },
  { id: 'business', label: 'व्यवसाय' },
  { id: 'technology', label: 'प्रविधि' },
  { id: 'sports', label: 'खेलकुद' },
  { id: 'health', label: 'स्वास्थ्य' },
  { id: 'science', label: 'विज्ञान' },
  { id: 'entertainment', label: 'मनोरञ्जन' }
]

export function getCategoryLabel(id) {
  return CATEGORIES.find(c => c.id === id)?.label || id
}

export function sourceColor(sourceId) {
  const colors = {
    gorkhapatra: '#e0384a', kantipur: '#e2b04a', annapurna: '#37a894',
    nagarik: '#5b8def', ratopati: '#a37bf0', onlinekhabar: '#4fbf7b',
    setopati: '#ef7a94', khabarhub: '#7d8ea1', pahilopost: '#d7a93b',
    dainiknepal: '#e2b04a', kathmandupost: '#37a894', himalayan: '#5b8def',
    myrepublica: '#a37bf0', newsapi: '#e0384a', gnews: '#e2b04a',
    newsdata: '#37a894', mediastack: '#5b8def'
  }
  return colors[sourceId] || '#7d8ea1'
}