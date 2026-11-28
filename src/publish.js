/**
 * WellNews — प्रकाशित सामग्री वितरण
 * वेबसाइट पूर्वावलोकन, न्यूजलेटर, RSS निर्यात, सामाजिक साझेदारी
 */

import { STAGES, STORIES, FEED, byId, bus } from './data.js'

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function publishedStories() {
  return STORIES.filter(s => s.st === 5)
}

function storyAgent(s) {
  const a = byId[s.a]
  return a ? a.name : '—'
}

function storyExcerpt(s, n = 220) {
  const body = s.body || ''
  const clean = body.replace(/\s+/g, ' ').trim()
  if (clean) return clean.length > n ? clean.slice(0, n) + '…' : clean
  return `${s.t} — ${s.b} डेस्कबाट प्रकाशित समाचार।`
}

/* ---------- वेबसाइट पूर्वावलोकन ---------- */
function renderWebsite() {
  const stories = publishedStories()
  if (!stories.length) {
    return `<div class="pub-empty">अहिलेसम्म कुनै समाचार प्रकाशित भएको छैन। अटो-पाइलट सुरु गर्नुहोस्।</div>`
  }
  return `
    <div class="pub-website">
      <div class="pub-masthead">
        <h1>WellNews</h1>
        <p>नेपाली समाचार एजेन्सी · ${new Date().toLocaleDateString('ne-NP', { year:'numeric', month:'long', day:'numeric' })}</p>
      </div>
      <div class="pub-grid">
        ${stories.map((s, i) => `
          <article class="pub-card ${i === 0 ? 'lead' : ''}" data-id="${esc(s.id)}" style="cursor:pointer">
            <div class="pub-beat">${esc(s.b)}</div>
            <h2>${esc(s.t)}</h2>
            <div class="pub-meta">
              <span>${esc(storyAgent(s))}</span>
              <span>·</span>
              <span>${esc(s.src || 'WellNews')}</span>
              ${s.w ? `<span>·</span><span>${s.w} शब्द</span>` : ''}
            </div>
            <p class="pub-excerpt">${esc(storyExcerpt(s))}</p>
            <div class="pub-full" hidden>${esc(s.body || 'पूरा मस्यौदा उपलब्ध छैन। अटो-पाइलट चलाएर उत्पन्न गर्नुहोस्।')}</div>
            ${s.url ? `<a class="pub-link" href="${esc(s.url)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">स्रोत →</a>` : ''}
          </article>
        `).join('')}
      </div>
    </div>
  `
}

/* ---------- न्यूजलेटर ---------- */
function buildNewsletterHTML() {
  const stories = publishedStories().slice(0, 8)
  const date = new Date().toLocaleDateString('ne-NP', { year:'numeric', month:'long', day:'numeric' })
  const items = stories.map(s => `
    <tr><td style="padding:14px 0;border-bottom:1px solid #e5e7eb;">
      <div style="font-size:11px;color:#b91c1c;font-weight:700;letter-spacing:.5px;text-transform:uppercase;margin-bottom:4px;">${esc(s.b)}</div>
      <h3 style="margin:0 0 6px;font-size:17px;line-height:1.35;color:#111827;">${esc(s.t)}</h3>
      <p style="margin:0 0 6px;font-size:13.5px;line-height:1.6;color:#374151;">${esc(storyExcerpt(s, 180))}</p>
      <div style="font-size:11px;color:#6b7280;">${esc(storyAgent(s))}${s.w ? ' · ' + s.w + ' शब्द' : ''}</div>
    </td></tr>
  `).join('')

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>WellNews न्यूजलेटर</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:'Noto Sans Devanagari',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 0;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 18px rgba(0,0,0,.06);">
        <tr><td style="background:linear-gradient(135deg,#e0384a,#a51f2f);padding:22px 28px;color:#fff;">
          <h1 style="margin:0;font-size:26px;font-weight:800;">WellNews</h1>
          <p style="margin:4px 0 0;font-size:12px;opacity:.85;">नेपाली समाचार एजेन्सी · ${date}</p>
        </td></tr>
        <tr><td style="padding:8px 28px 4px;">
          <p style="margin:0;font-size:13px;color:#6b7280;">आजका प्रमुख समाचारहरू</p>
        </td></tr>
        <tr><td style="padding:0 28px 20px;">
          <table width="100%" cellpadding="0" cellspacing="0">${items || '<tr><td style="padding:20px 0;color:#9ca3af;">प्रकाशित समाचार छैन।</td></tr>'}</table>
        </td></tr>
        <tr><td style="background:#f9fafb;padding:16px 28px;font-size:11px;color:#9ca3af;text-align:center;">
          WellNews · स्वतः उत्पन्न · ${stories.length} समाचार
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`
}

function renderNewsletter() {
  const html = buildNewsletterHTML()
  return `
    <div class="pub-newsletter">
      <div class="pub-toolbar">
        <button class="btn primary" id="nlCopy">📋 HTML कपी गर्नुहोस्</button>
        <button class="btn" id="nlDownload">⬇ .html डाउनलोड</button>
        <span class="pub-hint">इमेल क्लाइन्ट (Mailchimp, SendGrid, Gmail) मा पेस्ट गर्नुहोस्।</span>
      </div>
      <div class="pub-preview" id="nlPreview"><iframe id="nlFrame" title="न्यूजलेटर पूर्वावलोकन"></iframe></div>
    </div>
  `
}

/* ---------- RSS निर्यात ---------- */
function buildRSS() {
  const stories = publishedStories()
  const items = stories.map(s => `
    <item>
      <title>${esc(s.t)}</title>
      <link>${esc(s.url || 'https://wellnews.example.com/' + s.id)}</link>
      <description>${esc(storyExcerpt(s, 400))}</description>
      <category>${esc(s.b)}</category>
      <author>${esc(storyAgent(s))}</author>
      <guid isPermaLink="false">${esc(s.id)}</guid>
    </item>`).join('')

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>WellNews — प्रकाशित समाचार</title>
    <link>https://wellnews.example.com</link>
    <description>WellNews एजेन्सीका प्रकाशित समाचारहरू</description>
    <language>ne</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <atom:link href="https://wellnews.example.com/feed.xml" rel="self" type="application/rss+xml"/>
    ${items}
  </channel>
</rss>`
}

function renderRSS() {
  const xml = buildRSS()
  return `
    <div class="pub-rss">
      <div class="pub-toolbar">
        <button class="btn primary" id="rssCopy">📋 XML कपी</button>
        <button class="btn" id="rssDownload">⬇ feed.xml डाउनलोड</button>
        <span class="pub-hint">RSS रिडर, एग्रिगेटर, वा वेबसाइटमा थप्नुहोस्।</span>
      </div>
      <pre class="pub-code">${esc(xml)}</pre>
    </div>
  `
}

/* ---------- सामाजिक साझेदारी ---------- */
function renderSocial() {
  const stories = publishedStories().slice(0, 6)
  if (!stories.length) {
    return `<div class="pub-empty">प्रकाशित समाचार छैन।</div>`
  }
  return `
    <div class="pub-social">
      ${stories.map(s => {
        const text = `${s.t}\n\n${storyExcerpt(s, 120)}\n\n— WellNews`
        const encoded = encodeURIComponent(text)
        const url = encodeURIComponent(s.url || 'https://wellnews.example.com/' + s.id)
        return `
          <div class="pub-social-card">
            <div class="pub-social-title">${esc(s.t)}</div>
            <div class="pub-social-meta">${esc(s.b)} · ${esc(storyAgent(s))}</div>
            <div class="pub-social-actions">
              <button class="btn" data-copy="${esc(text)}">📋 टेक्स्ट कपी</button>
              <a class="btn" href="https://twitter.com/intent/tweet?text=${encoded}&url=${url}" target="_blank" rel="noopener">𝕏 Twitter</a>
              <a class="btn" href="https://www.facebook.com/sharer/sharer.php?u=${url}" target="_blank" rel="noopener">f Facebook</a>
              <a class="btn" href="https://wa.me/?text=${encoded}%20${url}" target="_blank" rel="noopener">WhatsApp</a>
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
        <button class="news-tab active" data-pubtab="website">🌐 वेबसाइट</button>
        <button class="news-tab" data-pubtab="newsletter">📧 न्यूजलेटर</button>
        <button class="news-tab" data-pubtab="rss">📡 RSS फिड</button>
        <button class="news-tab" data-pubtab="social">🔗 सामाजिक</button>
      </div>
      <div class="publish-content" id="publishContent"></div>
    </div>
  `
}

let currentPubTab = 'website'

export function mountPublishView() {
  const content = document.getElementById('publishContent')
  if (!content) return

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
    }
    else if (tab === 'newsletter') { content.innerHTML = renderNewsletter(); const f = document.getElementById('nlFrame'); if (f) f.srcdoc = buildNewsletterHTML() }
    else if (tab === 'rss') content.innerHTML = renderRSS()
    else if (tab === 'social') content.innerHTML = renderSocial()

    // wire newsletter buttons
    const nlCopy = document.getElementById('nlCopy')
    if (nlCopy) nlCopy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(buildNewsletterHTML())
        nlCopy.textContent = '✓ कपी भयो'
        setTimeout(() => nlCopy.textContent = '📋 HTML कपी गर्नुहोस्', 1600)
      } catch (e) { alert('कपी गर्न सकिएन: ' + e.message) }
    })
    const nlDl = document.getElementById('nlDownload')
    if (nlDl) nlDl.addEventListener('click', () => downloadFile('wellnews-newsletter.html', buildNewsletterHTML(), 'text/html'))

    // wire rss buttons
    const rssCopy = document.getElementById('rssCopy')
    if (rssCopy) rssCopy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(buildRSS())
        rssCopy.textContent = '✓ कपी भयो'
        setTimeout(() => rssCopy.textContent = '📋 XML कपी', 1600)
      } catch (e) { alert('कपी गर्न सकिएन: ' + e.message) }
    })
    const rssDl = document.getElementById('rssDownload')
    if (rssDl) rssDl.addEventListener('click', () => downloadFile('wellnews-feed.xml', buildRSS(), 'application/rss+xml'))

    // wire social copy buttons
    content.querySelectorAll('[data-copy]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(btn.dataset.copy)
          const orig = btn.textContent
          btn.textContent = '✓ कपी भयो'
          setTimeout(() => btn.textContent = orig, 1600)
        } catch (e) { alert('कपी गर्न सकिएन') }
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