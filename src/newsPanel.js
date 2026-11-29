/**
 * WellNews — Live News Panel
 * वास्तविक RSS + API समाचार देखाउने प्यानल
 */

import {
  fetchNepaliRSS, fetchGlobalNews, fetchAllNews,
  CATEGORIES, getCategoryLabel, sourceColor, apiKeyStatus
} from './news.js'
import { createStory, bus, getAppState, setAppState, CONFIG } from './data.js'
import { translateStoryTitle } from './llm.js'
import { nepaliDigits, nepaliClock, nepaliDateShort } from './nepali-date.js'

let state = { tab: 'nepali', category: 'general', loading: false }
let cache = { nepali: [], global: [], errors: [], hasApiKeys: false }

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const nested = (obj, key) => String(key || '').split('.').reduce(
  (v, k) => (v && typeof v === 'object') ? v[k] : undefined,
  obj
)
const newsText = (key, vars = {}) => {
  const v = nested(CONFIG.admin, `news.${key}`)
  let out = (typeof v === 'string' || typeof v === 'number') ? String(v) : ''
  for (const [k, val] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(val))
  return out
}
const newsColor = key => {
  const v = nested(CONFIG.admin, `colors.${key}`)
  return (typeof v === 'string' && v) ? v : 'currentColor'
}
const siteText = key => {
  const v = nested(CONFIG.site, key)
  return (typeof v === 'string' || typeof v === 'number') ? String(v) : ''
}

const fmtTime = iso => {
  const d = new Date(iso)
  const diff = Date.now() - d.getTime()
  if (isNaN(diff)) return ''
  const m = Math.floor(diff / 60000)
  if (m < 1) return newsText('time.now')
  if (m < 60) return newsText('time.minutes', { n: nepaliDigits(m) })
  const h = Math.floor(m / 60)
  if (h < 24) return newsText('time.hours', { n: nepaliDigits(h) })
  const days = Math.floor(h / 24)
  if (days < 7) return newsText('time.days', { n: nepaliDigits(days) })
  return nepaliDateShort(d)
}

export function createNewsPanel() {
  const panel = document.createElement('div')
  panel.className = 'news-panel'
  panel.innerHTML = `
    <div class="news-header">
      <div class="news-tabs">
        <button class="news-tab active" data-tab="nepali">${esc(newsText('tabs.nepali'))}</button>
        <button class="news-tab" data-tab="global">${esc(newsText('tabs.global'))}</button>
        <button class="news-tab" data-tab="mixed">${esc(newsText('tabs.mixed'))}</button>
      </div>
      <div class="news-filters">
        <select class="news-select" data-role="category">
          ${CATEGORIES.map(c => `<option value="${c.id}">${esc(c.label)}</option>`).join('')}
        </select>
        <button class="news-btn" data-role="refresh" title="${esc(newsText('refreshTitle'))}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M23 4v6h-6"/><path d="M1 20v-6h6"/>
            <path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15"/>
          </svg>
        </button>
        <label class="switch" title="${esc(newsText('autoTitle'))}">
          <input type="checkbox" data-role="auto">
          <span class="track"><span class="knob"></span></span>
          <span class="switch-lbl">${esc(newsText('autoLabel'))}</span>
        </label>
        <span class="news-count" data-role="count">—</span>
      </div>
    </div>
    <div class="news-content" data-role="content">
      <div class="news-loading">${esc(newsText('loading'))}</div>
    </div>
    <div class="news-footer">
      <span data-role="updated">${esc(newsText('updatedPending'))}</span>
      <span class="api-status" data-role="status"></span>
    </div>
  `
  return panel
}

export function mountNewsPanel(container) {
  container.innerHTML = ''
  const panel = createNewsPanel()
  container.appendChild(panel)

  panel.querySelectorAll('.news-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      panel.querySelectorAll('.news-tab').forEach(b => b.classList.remove('active'))
      btn.classList.add('active')
      state.tab = btn.dataset.tab

      const needLoad =
        (state.tab === 'global' && cache.global.length === 0) ||
        (state.tab === 'mixed' && cache.nepali.length === 0 && cache.global.length === 0)

      if (needLoad) load(panel)
      else { render(panel); updateStatus(panel) }
    })
  })

  panel.querySelector('[data-role="category"]').addEventListener('change', e => {
    state.category = e.target.value
    load(panel)
  })

  panel.querySelector('[data-role="refresh"]').addEventListener('click', () => load(panel, true))

  // स्वतः आइडिया इन्जेस्ट (state Supabase app_state बाट)
  const autoBox = panel.querySelector('[data-role="auto"]')
  autoBox.checked = autoIngest
  void prefsReady.then(() => {
    autoBox.checked = autoIngest
    if (autoIngest && !autoTimer && currentArticles().length) {
      ingestTop(panel, 5)
      startAuto(panel)
    }
  })
  autoBox.addEventListener('change', () => {
    setAutoIngest(autoBox.checked)
    if (!autoBox.checked) return stopAuto()

    if (currentArticles().length) {
      ingestTop(panel, 5)
      startAuto(panel)
    } else {
      load(panel) // लोड सकिएपछि finally ले इन्जेस्ट सुरु गर्छ
    }
  })

  // क्यास भए तुरुन्तै देखाउने
  if (currentArticles().length) {
    render(panel)
    updateStatus(panel)
  }

  load(panel)
  return panel
}

/* ---------- स्वतः आइडिया ---------- */
const AUTO_KEY = 'news.autoIngest'
const SEEN_KEY = 'news.seen'
let autoTimer = null
let autoIngest = false
let seen = new Set()

async function initNewsPrefs() {
  const [auto, seenList] = await Promise.all([
    getAppState(AUTO_KEY, false),
    getAppState(SEEN_KEY, [])
  ])
  autoIngest = auto === true || auto === '1'
  seen = new Set(Array.isArray(seenList) ? seenList : [])
}
const prefsReady = initNewsPrefs()

function setAutoIngest(value) {
  autoIngest = !!value
  void setAppState(AUTO_KEY, autoIngest)
}
function saveSeen() {
  void setAppState(SEEN_KEY, [...seen].slice(-400))
}

function ingestTop(panel, n = 3) {
  const articles = currentArticles()
  if (!articles.length) return 0

  let added = 0

  for (const a of articles) {
    if (added >= n) break
    if (!a.url || seen.has(a.url)) continue

    const story = createStory({
      title: a.title,
      description: a.description,
      sourceName: a.source?.name || newsText('sourceFallback'),
      url: a.url
    })

    seen.add(a.url)
    if (story) {
      added++
      // अंग्रेजी शीर्षक भए नेपालीमा अनुवाद गर्ने
      translateStoryTitle(story).then(() => {
        bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'updated', story } }))
      })
    }
  }

  saveSeen()

  if (added > 0) {
    if (window.toast) {
      window.toast(
        newsText('toastAdded'),
        `<div style="margin-top:4px">${esc(newsText('toastAddedBody', { n: nepaliDigits(added) }))}</div>`,
        newsColor('gold')
      )
    }
    const badge = panel.querySelector('[data-role="ingest-count"]')
    if (badge) badge.textContent = `+${added}`
  }
  return added
}

function startAuto(panel) {
  stopAuto()
  autoTimer = setInterval(() => {
    if (document.hidden) return
    if (!document.querySelector('.news-panel')) { stopAuto(); return }
    ingestTop(panel, 2)
  }, 60_000)
}

function stopAuto() {
  if (autoTimer) clearInterval(autoTimer)
  autoTimer = null
}

async function load(panel, force = false) {
  if (state.loading && !force) return
  state.loading = true

  const content = panel.querySelector('[data-role="content"]')
  const hasCache = currentArticles().length > 0
  if (!hasCache) content.innerHTML = `<div class="news-loading">${esc(newsText('loading'))}</div>`

  try {
    if (state.tab === 'nepali') {
      const { articles, errors } = await fetchNepaliRSS(10)
      cache.nepali = articles
      cache.errors = errors
      cache.hasApiKeys = apiKeyStatus().any
    } else if (state.tab === 'global') {
      const { articles, errors, hasKeys } = await fetchGlobalNews({ category: state.category })
      cache.global = articles
      cache.errors = errors
      cache.hasApiKeys = hasKeys
    } else {
      const { nepali, global, errors, hasApiKeys } = await fetchAllNews({ category: state.category })
      cache.nepali = nepali
      cache.global = global
      cache.errors = errors
      cache.hasApiKeys = hasApiKeys
    }
    render(panel)
  } catch (e) {
    content.innerHTML = `<div class="news-error">${esc(newsText('loadFailed'))}<br><small>${esc(e.message)}</small></div>`
  } finally {
    state.loading = false
    panel.querySelector('[data-role="updated"]').textContent =
      `${newsText('updated')} ${nepaliClock().split(':').slice(0, 2).join(':')}`
    updateStatus(panel)

    // स्वतः आइडिया सक्रिय छ भने लोड सकिएपछि इन्जेस्ट
    if (autoIngest && !autoTimer) {
      ingestTop(panel, 5)
      startAuto(panel)
    }
  }
}

function updateStatus(panel) {
  const el = panel.querySelector('[data-role="status"]')
  const errs = cache.errors || []

  if (state.tab === 'global' && !cache.hasApiKeys) {
    el.textContent = newsText('status.noApiKeys')
    el.style.color = newsColor('gold')
    return
  }
  if (errs.length === 0) {
    el.textContent = newsText('status.allSources')
    el.style.color = newsColor('green')
  } else {
    el.textContent = newsText('status.sourceProblem', { n: nepaliDigits(errs.length) })
    el.style.color = newsColor('gold')
    console.warn(newsText('log.sourceError'), errs)
  }
}

function currentArticles() {
  if (state.tab === 'nepali') return cache.nepali
  if (state.tab === 'global') return cache.global
  return [...cache.nepali, ...cache.global]
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
}

function render(panel) {
  const content = panel.querySelector('[data-role="content"]')
  const articles = currentArticles()

  panel.querySelector('[data-role="count"]').textContent = `${nepaliDigits(articles.length)} ${newsText('countUnit')}`

  if (!articles.length) {
    if (state.tab === 'global' && !cache.hasApiKeys) {
      content.innerHTML = `
        <div class="news-empty">
          <div>
            <b style="color:${newsColor('gold')}">${esc(newsText('emptyApiTitle'))}</b><br>
            <span style="font-size:11.5px">${esc(newsText('emptyApiHint', { keys: newsText('apiKeyNames') }))}</span>
          </div>
        </div>`
    } else {
      content.innerHTML = `<div class="news-empty">${esc(newsText('empty'))}</div>`
    }
    return
  }

  content.innerHTML = articles.slice(0, 40).map(a => {
    const c = sourceColor(a.source.id)
    return `
      <article class="news-item" data-url="${esc(a.url)}" tabindex="0">
        ${a.image ? `<div class="news-img" style="background-image:url('${esc(a.image)}')"></div>` : `<div class="news-img news-img-empty">${esc(siteText('brand'))}</div>`}
        <div class="news-body">
          <div class="news-meta">
            <span class="news-source" style="background:${c}">${esc(a.source.name)}</span>
            <span class="news-time">${fmtTime(a.publishedAt)}</span>
            <span class="news-cat">${getCategoryLabel(a.category)}</span>
            ${a.language === 'en' ? `<span class="news-cat">${esc(newsText('englishBadge'))}</span>` : ''}
          </div>
          <h4 class="news-title">${esc(a.title)}</h4>
          ${a.description ? `<p class="news-desc">${esc(a.description)}</p>` : ''}
          <div class="news-actions">
            <button class="news-act" data-act="open">${esc(newsText('actions.open'))}</button>
            <button class="news-act" data-act="assign">${esc(newsText('actions.assign'))}</button>
            <button class="news-act" data-act="copy">${esc(newsText('actions.copy'))}</button>
          </div>
        </div>
      </article>`
  }).join('')

  bindItems(panel)
  updateStatus(panel)
}

function bindItems(panel) {
  panel.querySelectorAll('.news-item').forEach(item => {
    const url = item.dataset.url
    const open = () => url && window.open(url, '_blank', 'noopener')

    item.addEventListener('click', e => { if (!e.target.closest('.news-act')) open() })
    item.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() }
    })

    item.querySelector('[data-act="open"]').addEventListener('click', e => { e.stopPropagation(); open() })

    item.querySelector('[data-act="copy"]').addEventListener('click', async e => {
      e.stopPropagation()
      const btn = e.currentTarget
      try {
        await navigator.clipboard.writeText(url)
        flash(btn, newsText('copied'), newsColor('green'))
      } catch {
        flash(btn, newsText('copyFailed'), newsColor('accent'))
      }
    })

    item.querySelector('[data-act="assign"]').addEventListener('click', e => {
      e.stopPropagation()
      const btn = e.currentTarget
      const title = item.querySelector('.news-title').textContent
      const source = item.querySelector('.news-source').textContent
      const desc = item.querySelector('.news-desc')?.textContent || ''

      const story = createStory({ title, description: desc, sourceName: source, url })

      if (story) {
        // अंग्रेजी शीर्षक भए नेपालीमा अनुवाद गर्ने
        translateStoryTitle(story).then(() => {
          bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'updated', story } }))
        })
        flash(btn, newsText('added'), newsColor('green'))
        if (window.toast) {
          window.toast(
            newsText('toastIdea'),
            `<div style="margin-top:4px">${esc(title)}</div>
             <div style="margin-top:3px;font-size:10.5px;color:var(--dim-2)">${esc(story.b)} ${esc(newsText('deskLabel'))} · ${esc(source)}</div>`,
            newsColor('teal')
          )
        }
      } else {
        flash(btn, newsText('duplicate'), newsColor('gold'))
      }
    })
  })
}

function flash(btn, text, color) {
  const original = btn.textContent
  btn.textContent = text
  btn.style.color = color
  btn.style.borderColor = color + '55'
  setTimeout(() => {
    btn.textContent = original
    btn.style.color = ''
    btn.style.borderColor = ''
  }, 1800)
}

// हरेक १० मिनेटमा स्वतः ताजा
setInterval(() => {
  if (document.hidden) return
  const panel = document.querySelector('.news-panel')
  if (panel) load(panel, true)
}, 10 * 60 * 1000)