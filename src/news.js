/**
 * WellNews — Unified News Service
 * नेपाली RSS स्रोत + वैश्विक News API बाट समाचार ल्याउने सेवा
 */

import { FEEDS as DB_FEEDS, CATEGORIES as DB_CATEGORIES, SOURCE_COLORS as DB_COLORS, CONFIG } from './data.js'

// ---------- RSS स्रोतहरू (Supabase बाट) ----------
export const NEPALI_RSS_FEEDS = DB_FEEDS

// ---------- API कन्फिग (Supabase app_config.newsApis बाट; env मा केवल कुञ्जी) ----------
const ENV = import.meta.env || {}

function apiConfig(id) {
  const c = CONFIG.newsApis?.[id] || {}
  return {
    base: typeof c.base === 'string' ? c.base : '',
    key: typeof c.env === 'string' ? String(ENV[c.env] || '') : '',
    label: typeof c.label === 'string' ? c.label : id
  }
}

export function apiKeyStatus() {
  const ids = Object.keys(CONFIG.newsApis || {})
  const status = Object.fromEntries(ids.map(id => [id, !!apiConfig(id).key]))
  status.any = ids.some(id => status[id])
  return status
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

/** RSS proxy टेम्पलेटहरू Supabase app_config.rssProxies बाट आउँछन् */
async function fetchFeedText(feedUrl) {
  const templates = Array.isArray(CONFIG.rssProxies) ? CONFIG.rssProxies : []
  for (const template of templates) {
    if (typeof template !== 'string' || !template.includes('{url}')) continue
    try {
      const res = await fetch(template.replace('{url}', encodeURIComponent(feedUrl)))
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
  const cfg = apiConfig('newsapi')
  if (!cfg.key || !cfg.base) return []
  const url = new URL(`${cfg.base}/top-headlines`)
  url.searchParams.set('apiKey', cfg.key)
  url.searchParams.set('language', language)
  url.searchParams.set('pageSize', String(pageSize))
  if (category && category !== 'general') url.searchParams.set('category', category)
  if (q) url.searchParams.set('q', q)
  const data = await getJSON(url)
  return (data.articles || []).map(a => normalise(a, 'newsapi', cfg.label))
}

async function fetchGNews({ category, q, language = 'en', pageSize = 30 }) {
  const cfg = apiConfig('gnews')
  if (!cfg.key || !cfg.base) return []
  const url = new URL(`${cfg.base}/top-headlines`)
  url.searchParams.set('apikey', cfg.key)
  url.searchParams.set('lang', language)
  url.searchParams.set('max', String(pageSize))
  if (category && category !== 'general') url.searchParams.set('category', category)
  if (q) url.searchParams.set('q', q)
  const data = await getJSON(url)
  return (data.articles || []).map(a => normalise(a, 'gnews', cfg.label))
}

async function fetchNewsData({ category, q, language = 'en', pageSize = 30 }) {
  const cfg = apiConfig('newsdata')
  if (!cfg.key || !cfg.base) return []
  const url = new URL(`${cfg.base}/latest`)
  url.searchParams.set('apikey', cfg.key)
  url.searchParams.set('language', language)
  url.searchParams.set('size', String(Math.min(pageSize, 50)))
  if (category && category !== 'general') url.searchParams.set('category', category)
  if (q) url.searchParams.set('q', q)
  const data = await getJSON(url)
  return (data.results || []).map(a => normalise(a, 'newsdata', cfg.label))
}

async function fetchMediastack({ category, q, language = 'en', pageSize = 30 }) {
  const cfg = apiConfig('mediastack')
  if (!cfg.key || !cfg.base) return []
  const url = new URL(`${cfg.base}/news`)
  url.searchParams.set('access_key', cfg.key)
  url.searchParams.set('languages', language)
  url.searchParams.set('limit', String(pageSize))
  if (category && category !== 'general') url.searchParams.set('categories', category)
  if (q) url.searchParams.set('keywords', q)
  const data = await getJSON(url)
  return (data.data || []).map(a => normalise(a, 'mediastack', cfg.label))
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

// ---------- श्रेणी (Supabase बाट) ----------
export const CATEGORIES = DB_CATEGORIES

export function getCategoryLabel(id) {
  return CATEGORIES.find(c => c.id === id)?.label || id
}

export function sourceColor(sourceId) {
  return DB_COLORS[sourceId] || ''
}