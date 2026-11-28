/**
 * WellNews — Live News Panel
 * वास्तविक RSS + API समाचार देखाउने प्यानल
 */

import {
  fetchNepaliRSS, fetchGlobalNews, fetchAllNews,
  CATEGORIES, getCategoryLabel, sourceColor, apiKeyStatus
} from './news.js'
import { createStory } from './data.js'
import { translateStoryTitle } from './llm.js'

let state = { tab: 'nepali', category: 'general', loading: false }
let cache = { nepali: [], global: [], errors: [], hasApiKeys: false }

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const fmtTime = iso => {
  const d = new Date(iso)
  const diff = Date.now() - d.getTime()
  if (isNaN(diff)) return ''
  const m = Math.floor(diff / 60000)
  if (m < 1) return 'अहिले'
  if (m < 60) return `${m} मिनेट अघि`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} घण्टा अघि`
  const days = Math.floor(h / 24)
  if (days < 7) return `${days} दिन अघि`
  return d.toLocaleDateString('ne-NP', { day: 'numeric', month: 'short' })
}

export function createNewsPanel() {
  const panel = document.createElement('div')
  panel.className = 'news-panel'
  panel.innerHTML = `
    <div class="news-header">
      <div class="news-tabs">
        <button class="news-tab active" data-tab="nepali">नेपाली स्रोत</button>
        <button class="news-tab" data-tab="global">वैश्विक</button>
        <button class="news-tab" data-tab="mixed">मिश्रित</button>
      </div>
      <div class="news-filters">
        <select class="news-select" data-role="category">
          ${CATEGORIES.map(c => `<option value="${c.id}">${c.label}</option>`).join('')}
        </select>
        <button class="news-btn" data-role="refresh" title="ताजा समाचार">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M23 4v6h-6"/><path d="M1 20v-6h6"/>
            <path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15"/>
          </svg>
        </button>
        <label class="switch" title="नयाँ समाचार स्वतः पाइपलाइनमा आइडिया बनाउने">
          <input type="checkbox" data-role="auto">
          <span class="track"><span class="knob"></span></span>
          <span class="switch-lbl">स्वतः आइडिया</span>
        </label>
        <span class="news-count" data-role="count">—</span>
      </div>
    </div>
    <div class="news-content" data-role="content">
      <div class="news-loading">समाचार लोड हुँदै...</div>
    </div>
    <div class="news-footer">
      <span data-role="updated">अपडेट हुँदै...</span>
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

  // स्वतः आइडिया इन्जेस्ट
  const autoBox = panel.querySelector('[data-role="auto"]')
  autoBox.checked = localStorage.getItem(AUTO_KEY) === '1'
  autoBox.addEventListener('change', () => {
    localStorage.setItem(AUTO_KEY, autoBox.checked ? '1' : '0')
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
const AUTO_KEY = 'wn:autoIngest'
const SEEN_KEY = 'wn:ingested'
let autoTimer = null

function seenSet() {
  try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')) } catch { return new Set() }
}
function saveSeen(set) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...set].slice(-400))) } catch { /* ignore */ }
}

function ingestTop(panel, n = 3) {
  const articles = currentArticles()
  if (!articles.length) return 0

  const seen = seenSet()
  let added = 0

  for (const a of articles) {
    if (added >= n) break
    if (!a.url || seen.has(a.url)) continue

    const story = createStory({
      title: a.title,
      description: a.description,
      sourceName: a.source?.name || 'RSS',
      url: a.url
    })

    seen.add(a.url)
    if (story) {
      added++
      // अंग्रेजी शीर्षक भए नेपालीमा अनुवाद गर्ने
      translateStoryTitle(story).then(() => {
        if (window.bus) window.bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'updated', story } }))
      })
    }
  }

  saveSeen(seen)

  if (added > 0) {
    if (window.toast) {
      window.toast('पाइपलाइनमा थपियो', `<div style="margin-top:4px">${added} नयाँ आइडिया कार्ड सम्पादकीय पाइपलाइनमा गए</div>`, '#e2b04a')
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
  if (!hasCache) content.innerHTML = '<div class="news-loading">समाचार लोड हुँदै...</div>'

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
    content.innerHTML = `<div class="news-error">समाचार लोड गर्न सकिएन<br><small>${esc(e.message)}</small></div>`
  } finally {
    state.loading = false
    panel.querySelector('[data-role="updated"]').textContent =
      `अपडेट: ${new Date().toLocaleTimeString('ne-NP', { hour: '2-digit', minute: '2-digit' })}`
    updateStatus(panel)

    // स्वतः आइडिया सक्रिय छ भने लोड सकिएपछि इन्जेस्ट
    if (localStorage.getItem(AUTO_KEY) === '1' && !autoTimer) {
      ingestTop(panel, 5)
      startAuto(panel)
    }
  }
}

function updateStatus(panel) {
  const el = panel.querySelector('[data-role="status"]')
  const errs = cache.errors || []

  if (state.tab === 'global' && !cache.hasApiKeys) {
    el.textContent = '⚠ API key सेट गरिएको छैन'
    el.style.color = '#e2b04a'
    return
  }
  if (errs.length === 0) {
    el.textContent = '✓ सबै स्रोत सक्रिय'
    el.style.color = '#4fbf7b'
  } else {
    el.textContent = `⚠ ${errs.length} स्रोतमा समस्या`
    el.style.color = '#e2b04a'
    console.warn('WellNews स्रोत त्रुटि:', errs)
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

  panel.querySelector('[data-role="count"]').textContent = `${articles.length} लेख`

  if (!articles.length) {
    if (state.tab === 'global' && !cache.hasApiKeys) {
      content.innerHTML = `
        <div class="news-empty">
          <div>
            <b style="color:#e2b04a">वैश्विक API key सेट गरिएको छैन</b><br>
            <span style="font-size:11.5px">परियोजनाको <code>.env</code> फाइलमा
            <code>VITE_NEWSAPI_KEY</code> (वा GNews/NewsData) हाल्नुहोस् र सर्भर पुनः सुरु गर्नुहोस्।</span>
          </div>
        </div>`
    } else {
      content.innerHTML = '<div class="news-empty">कुनै समाचार फेला परेन। ताजा गर्नुहोस्।</div>'
    }
    return
  }

  content.innerHTML = articles.slice(0, 40).map(a => {
    const c = sourceColor(a.source.id)
    return `
      <article class="news-item" data-url="${esc(a.url)}" tabindex="0">
        ${a.image ? `<div class="news-img" style="background-image:url('${esc(a.image)}')"></div>` : '<div class="news-img news-img-empty">वेलन्युज</div>'}
        <div class="news-body">
          <div class="news-meta">
            <span class="news-source" style="background:${c}">${esc(a.source.name)}</span>
            <span class="news-time">${fmtTime(a.publishedAt)}</span>
            <span class="news-cat">${getCategoryLabel(a.category)}</span>
            ${a.language === 'en' ? '<span class="news-cat">EN</span>' : ''}
          </div>
          <h4 class="news-title">${esc(a.title)}</h4>
          ${a.description ? `<p class="news-desc">${esc(a.description)}</p>` : ''}
          <div class="news-actions">
            <button class="news-act" data-act="open">खोल्नुहोस्</button>
            <button class="news-act" data-act="assign">असाइनमेन्ट</button>
            <button class="news-act" data-act="copy">लिङ्क</button>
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
        flash(btn, '✓ कपी भयो', '#4fbf7b')
      } catch {
        flash(btn, '✗ असफल', '#e0384a')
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
          if (window.bus) window.bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'updated', story } }))
        })
        flash(btn, '✓ पाइपलाइनमा', '#4fbf7b')
        if (window.toast) {
          window.toast('आइडिया कार्ड बनाइयो', `<div style="margin-top:4px">${title}</div>
            <div style="margin-top:3px;font-size:10.5px;color:var(--dim-2)">${story.b} डेस्क · ${source}</div>`, '#37a894')
        }
      } else {
        flash(btn, '• पहिले नै छ', '#e2b04a')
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