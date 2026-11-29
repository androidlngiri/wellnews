/**
 * Published-content distribution — website preview, newsletter, RSS export, social sharing.
 * All brand, domain and UI copy comes from app_config.
 */

import { STORIES, byId, bus, CONFIG } from './data.js'
import { nepaliDigits, nepaliDateShort } from './nepali-date.js'

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const nested = (obj, key) => String(key || '').split('.').reduce(
  (v, k) => (v && typeof v === 'object') ? v[k] : undefined,
  obj
)
const asText = v => (typeof v === 'string' || typeof v === 'number') ? String(v) : ''
const adminText = key => asText(nested(CONFIG.admin, key))
const siteText = key => asText(nested(CONFIG.site, key))

const brand = () => siteText('brandLatin') || siteText('brand')
const displayDate = () => nepaliDateShort(new Date())
const siteBase = () => siteText('siteUrl').replace(/\/+$/, '')
const storyLink = s => s.url || (siteBase() ? `${siteBase()}/${s.id}` : '')

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
const fileSlug = () => adminText('publish.fileSlug') || slugify(brand())

function publishedStories() {
  return STORIES.filter(s => s.st === 5)
}

function storyAgent(s) {
  const a = byId[s.a]
  return a ? a.name : ''
}

function storyExcerpt(s, n = 220) {
  const body = s.body || ''
  const clean = body.replace(/\s+/g, ' ').trim()
  if (clean) return clean.length > n ? clean.slice(0, n) + '…' : clean
  return `${s.t} — ${s.b} ${adminText('publish.publishedFrom')}`.trim()
}

function wordLabel(s) {
  if (!s.w) return ''
  return [nepaliDigits(s.w), adminText('publish.words')].filter(Boolean).join(' ')
}

/* ---------- website preview ---------- */
function renderWebsite() {
  const stories = publishedStories()
  if (!stories.length) {
    return `<div class="pub-empty">${adminText('publish.noStories')}</div>`
  }
  const mast = brand()
  const mastMeta = [siteText('tagline'), displayDate()].filter(Boolean).join(' · ')
  return `
    <div class="pub-website">
      <div class="pub-masthead">
        <h1>${esc(mast)}</h1>
        <p>${esc(mastMeta)}</p>
      </div>
      <div class="pub-grid">
        ${stories.map((s, i) => `
          <article class="pub-card ${i === 0 ? 'lead' : ''}" data-id="${esc(s.id)}" style="cursor:pointer">
            <div class="pub-beat">${esc(s.b)}</div>
            <h2>${esc(s.t)}</h2>
            <div class="pub-meta">
              <span>${esc(storyAgent(s))}</span>
              <span>·</span>
              <span>${esc(s.src || mast)}</span>
              ${wordLabel(s) ? `<span>·</span><span>${wordLabel(s)}</span>` : ''}
            </div>
            <p class="pub-excerpt">${esc(storyExcerpt(s))}</p>
            <div class="pub-full" hidden>${esc(s.body || adminText('publish.noBody'))}</div>
            ${s.url ? `<a class="pub-link" href="${esc(s.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${adminText('publish.sourceLink')}</a>` : ''}
          </article>
        `).join('')}
      </div>
    </div>
  `
}

/* ---------- newsletter ---------- */
function buildNewsletterHTML() {
  const stories = publishedStories().slice(0, 8)
  const date = displayDate()
  const brandLatin = brand()
  const accent = asText(nested(CONFIG.admin, 'colors.accent')) || 'currentColor'
  const mastMeta = [siteText('tagline'), date].filter(Boolean).join(' · ')
  const title = [brandLatin, adminText('publish.newsletterTitle')].filter(Boolean).join(' ')
  const footer = [
    siteText('brand'), siteText('email'), adminText('publish.generated'),
    [nepaliDigits(stories.length), adminText('publish.newsletterStories')].filter(Boolean).join(' ')
  ].filter(Boolean).join(' · ')
  const items = stories.map(s => `
    <tr><td style="padding:14px 0;border-bottom:1px solid #e5e7eb;">
      <div style="font-size:11px;color:${accent};font-weight:700;letter-spacing:.5px;text-transform:uppercase;margin-bottom:4px;">${esc(s.b)}</div>
      <h3 style="margin:0 0 6px;font-size:17px;line-height:1.35;color:#111827;">${esc(s.t)}</h3>
      <p style="margin:0 0 6px;font-size:13.5px;line-height:1.6;color:#374151;">${esc(storyExcerpt(s, 180))}</p>
      <div style="font-size:11px;color:#6b7280;">${esc(storyAgent(s))}${wordLabel(s) ? ' · ' + esc(wordLabel(s)) : ''}</div>
    </td></tr>
  `).join('')

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:'Noto Sans Devanagari',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 0;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 18px rgba(0,0,0,.06);">
        <tr><td style="background:${accent};padding:22px 28px;color:#fff;">
          <h1 style="margin:0;font-size:26px;font-weight:800;">${esc(brandLatin)}</h1>
          <p style="margin:4px 0 0;font-size:12px;opacity:.85;">${esc(mastMeta)}</p>
        </td></tr>
        <tr><td style="padding:8px 28px 4px;">
          <p style="margin:0;font-size:13px;color:#6b7280;">${adminText('publish.newsletterIntro')}</p>
        </td></tr>
        <tr><td style="padding:0 28px 20px;">
          <table width="100%" cellpadding="0" cellspacing="0">${items || `<tr><td style="padding:20px 0;color:#9ca3af;">${adminText('publish.noNewsletterStories')}</td></tr>`}</table>
        </td></tr>
        <tr><td style="background:#f9fafb;padding:16px 28px;font-size:11px;color:#9ca3af;text-align:center;">
          ${esc(footer)}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`
}

function renderNewsletter() {
  return `
    <div class="pub-newsletter">
      <div class="pub-toolbar">
        <button class="btn primary" id="nlCopy">${adminText('publish.copyHtml')}</button>
        <button class="btn" id="nlDownload">${adminText('publish.downloadHtml')}</button>
        <span class="pub-hint">${adminText('publish.copyHint')}</span>
      </div>
      <div class="pub-preview" id="nlPreview"><iframe id="nlFrame" title="${esc(adminText('publish.newsletterPreview'))}"></iframe></div>
    </div>
  `
}

/* ---------- RSS export ---------- */
function buildRSS() {
  const stories = publishedStories()
  const base = siteBase()
  const items = stories.map(s => `
    <item>
      <title>${esc(s.t)}</title>
      <link>${esc(storyLink(s))}</link>
      <description>${esc(storyExcerpt(s, 400))}</description>
      <category>${esc(s.b)}</category>
      <author>${esc(storyAgent(s))}</author>
      <guid isPermaLink="false">${esc(s.id)}</guid>
    </item>`).join('')
  const channelTitle = [brand(), adminText('publish.feedTitle')].filter(Boolean).join(' — ')
  const channelDescription = [siteText('brand'), adminText('publish.feedDescription')].filter(Boolean).join(' ')
  const language = adminText('publish.language')
  const atom = base ? `<atom:link href="${esc(base + '/feed.xml')}" rel="self" type="application/rss+xml"/>` : ''

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${esc(channelTitle)}</title>
    <link>${esc(base)}</link>
    <description>${esc(channelDescription)}</description>
    ${language ? `<language>${esc(language)}</language>` : ''}
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    ${atom}
    ${items}
  </channel>
</rss>`
}

function renderRSS() {
  const xml = buildRSS()
  return `
    <div class="pub-rss">
      <div class="pub-toolbar">
        <button class="btn primary" id="rssCopy">${adminText('publish.copyXml')}</button>
        <button class="btn" id="rssDownload">${adminText('publish.downloadXml')}</button>
        <span class="pub-hint">${adminText('publish.rssHint')}</span>
      </div>
      <pre class="pub-code">${esc(xml)}</pre>
    </div>
  `
}

/* ---------- social sharing ---------- */
function renderSocial() {
  const stories = publishedStories().slice(0, 6)
  if (!stories.length) {
    return `<div class="pub-empty">${adminText('publish.noSocialStories')}</div>`
  }
  const signature = [adminText('publish.signature'), brand()].filter(Boolean).join(' ')
  const tweetBase = siteText('shareUrl')
  const facebookBase = adminText('publish.share.facebookUrl')
  const whatsappBase = adminText('publish.share.whatsappUrl')
  return `
    <div class="pub-social">
      ${stories.map(s => {
        const text = `${s.t}\n\n${storyExcerpt(s, 120)}\n\n${signature}`
        const encoded = encodeURIComponent(text)
        const url = encodeURIComponent(storyLink(s))
        return `
          <div class="pub-social-card">
            <div class="pub-social-title">${esc(s.t)}</div>
            <div class="pub-social-meta">${esc(s.b)} · ${esc(storyAgent(s))}</div>
            <div class="pub-social-actions">
              <button class="btn" data-copy="${esc(text)}">${adminText('publish.copyText')}</button>
              ${tweetBase ? `<a class="btn" href="${esc(tweetBase + encoded + '&url=' + url)}" target="_blank" rel="noopener">${adminText('publish.share.twitter')}</a>` : ''}
              ${facebookBase ? `<a class="btn" href="${esc(facebookBase + url)}" target="_blank" rel="noopener">${adminText('publish.share.facebook')}</a>` : ''}
              ${whatsappBase ? `<a class="btn" href="${esc(whatsappBase + encoded + '%20' + url)}" target="_blank" rel="noopener">${adminText('publish.share.whatsapp')}</a>` : ''}
            </div>
          </div>
        `
      }).join('')}
    </div>
  `
}

/* ---------- main ---------- */
export function renderPublishView() {
  return `
    <div class="publish-wrap">
      <div class="publish-tabs">
        <button class="news-tab active" data-pubtab="website">${adminText('publish.tabs.website')}</button>
        <button class="news-tab" data-pubtab="newsletter">${adminText('publish.tabs.newsletter')}</button>
        <button class="news-tab" data-pubtab="rss">${adminText('publish.tabs.rss')}</button>
        <button class="news-tab" data-pubtab="social">${adminText('publish.tabs.social')}</button>
      </div>
      <div class="publish-content" id="publishContent"></div>
    </div>
  `
}

let currentPubTab = 'website'

export function mountPublishView() {
  const content = document.getElementById('publishContent')
  if (!content) return

  const copied = adminText('publish.copied')
  const copyHtml = adminText('publish.copyHtml')
  const copyXml = adminText('publish.copyXml')
  const copyFailed = adminText('publish.copyFailed')

  function renderTab(tab) {
    currentPubTab = tab
    document.querySelectorAll('[data-pubtab]').forEach(b => b.classList.toggle('active', b.dataset.pubtab === tab))
    if (tab === 'website') {
      content.innerHTML = renderWebsite()
      content.querySelectorAll('.pub-card').forEach(card => {
        card.addEventListener('click', () => {
          const full = card.querySelector('.pub-full')
          const excerpt = card.querySelector('.pub-excerpt')
          if (!full) return
          const open = full.hasAttribute('hidden')
          if (open) { full.removeAttribute('hidden'); if (excerpt) excerpt.setAttribute('hidden', '') }
          else { full.setAttribute('hidden', ''); if (excerpt) excerpt.removeAttribute('hidden') }
        })
      })
    } else if (tab === 'newsletter') {
      content.innerHTML = renderNewsletter()
      const f = document.getElementById('nlFrame')
      if (f) f.srcdoc = buildNewsletterHTML()
    } else if (tab === 'rss') content.innerHTML = renderRSS()
    else if (tab === 'social') content.innerHTML = renderSocial()

    const nlCopy = document.getElementById('nlCopy')
    if (nlCopy) nlCopy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(buildNewsletterHTML())
        nlCopy.textContent = copied
        setTimeout(() => { nlCopy.textContent = copyHtml }, 1600)
      } catch (e) { alert([copyFailed, e.message].filter(Boolean).join(': ')) }
    })
    const nlDl = document.getElementById('nlDownload')
    if (nlDl) nlDl.addEventListener('click', () => downloadFile(`${fileSlug()}-${adminText('publish.newsletterFile')}.html`, buildNewsletterHTML(), 'text/html'))

    const rssCopy = document.getElementById('rssCopy')
    if (rssCopy) rssCopy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(buildRSS())
        rssCopy.textContent = copied
        setTimeout(() => { rssCopy.textContent = copyXml }, 1600)
      } catch (e) { alert([copyFailed, e.message].filter(Boolean).join(': ')) }
    })
    const rssDl = document.getElementById('rssDownload')
    if (rssDl) rssDl.addEventListener('click', () => downloadFile(`${fileSlug()}-${adminText('publish.feedFile')}.xml`, buildRSS(), 'application/rss+xml'))

    content.querySelectorAll('[data-copy]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.copy)
          btn.textContent = copied
          setTimeout(() => { btn.textContent = adminText('publish.copyText') }, 1600)
        } catch { alert(copyFailed) }
      })
    })
  }

  document.querySelectorAll('[data-pubtab]').forEach(b => {
    b.addEventListener('click', () => renderTab(b.dataset.pubtab))
  })

  renderTab(currentPubTab)
}

function downloadFile(name, content, mime) {
  const blob = new Blob([content], { type: mime + ';charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

// refresh when stories change
if (!window.__publishWired) {
  window.__publishWired = true
  bus.addEventListener('stories', () => {
    const content = document.getElementById('publishContent')
    if (content) mountPublishView()
  })
}
