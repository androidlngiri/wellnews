/**
 * WellNews — Public Site (सार्वजनिक साइट)
 * केवल प्रकाशित समाचारहरू मात्र देखिन्छन्।
 */

import { STAGES, STORIES, byId, bus } from './data.js'

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const NEPALI_DIGITS = '०१२३४५६७८९'
function toNepaliDigits(n) { return String(n).split('').map(d => NEPALI_DIGITS[+d] || d).join('') }
const NEPALI_WEEKDAYS = ['आइतबार', 'सोमबार', 'मङ्गलबार', 'बुधबार', 'बिहिबार', 'शुक्रबार', 'शनिबार']
const NEPALI_MONTHS = ['जनवरी', 'फेब्रुअरी', 'मार्च', 'अप्रिल', 'मे', 'जुन', 'जुलाई', 'अगस्ट', 'सेप्टेम्बर', 'अक्टोबर', 'नोभेम्बर', 'डिसेम्बर']
function nepaliDateStr(date) {
  const d = date || new Date()
  return `${NEPALI_WEEKDAYS[d.getDay()]}, ${toNepaliDigits(d.getDate())} ${NEPALI_MONTHS[d.getMonth()]} ${toNepaliDigits(d.getFullYear())}`
}

function publishedStories() { return STORIES.filter(s => s.st === 5) }
function agentName(s) { const a = byId[s.a]; return a ? a.name : 'WellNews संवाददाता' }
function excerpt(s, n = 200) {
  const body = (s.body || '').replace(/\s+/g, ' ').trim()
  if (body) return body.length > n ? body.slice(0, n) + '…' : body
  return `${s.t} — ${s.b} डेस्कबाट प्रकाशित समाचार।`
}

// ---------- Full article reader (modal) ----------
function openReader(story) {
  const overlay = document.createElement('div')
  overlay.className = 'pubsite-reader-overlay'
  overlay.innerHTML = `
    <div class="pubsite-reader">
      <button class="pubsite-reader-close" aria-label="बन्द गर्नुहोस्">×</button>
      <div class="pubsite-reader-beat">${esc(story.b)}</div>
      <h1 class="pubsite-reader-title">${esc(story.t)}</h1>
      <div class="pubsite-reader-meta">
        <span>${esc(agentName(story))}</span>
        <span>·</span>
        <span>${story.w ? story.w + ' शब्द' : ''}</span>
        ${story.src ? `<span>·</span><span>${esc(story.src)}</span>` : ''}
      </div>
      <div class="pubsite-reader-body">${esc(story.body || excerpt(story, 10000)).replace(/\n/g, '<br>')}</div>
      <div class="pubsite-reader-actions">
        <button class="pubsite-action-btn" data-copy="${esc(story.body || story.t)}">📋 टेक्स्ट कपी</button>
        <a class="pubsite-action-btn" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(story.t)}" target="_blank" rel="noopener">𝕏 साझेदारी</a>
        <a class="pubsite-action-btn" href="https://wa.me/?text=${encodeURIComponent(story.t)}" target="_blank" rel="noopener">WhatsApp</a>
        ${story.url ? `<a class="pubsite-action-btn" href="${esc(story.url)}" target="_blank" rel="noopener">स्रोत →</a>` : ''}
      </div>
    </div>
  `
  document.body.appendChild(overlay)
  document.body.style.overflow = 'hidden'

  const close = () => {
    overlay.remove()
    document.body.style.overflow = ''
  }
  overlay.querySelector('.pubsite-reader-close').addEventListener('click', close)
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close() })
  document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc) } })

  // Wire copy button
  overlay.querySelector('[data-copy]')?.addEventListener('click', async (e) => {
    try {
      await navigator.clipboard.writeText(e.currentTarget.dataset.copy)
      e.currentTarget.textContent = '✓ कपी भयो'
      setTimeout(() => e.currentTarget.textContent = '📋 टेक्स्ट कपी', 1600)
    } catch { /* ignore */ }
  })
}

export function renderPublicSite() {
  const stories = publishedStories()
  const beats = [...new Set(stories.map(s => s.b))]

  if (stories.length === 0) {
    return renderWelcome()
  }

  return `
    <div class="pubsite">
      <header class="pubsite-mast">
        <div class="pubsite-mast-inner">
          <a href="/" class="pubsite-logo">WellNews</a>
          <div class="pubsite-tagline">नेपाली समाचार एजेन्सी · काठमाडौं</div>
          <div class="pubsite-date">${nepaliDateStr()}</div>
        </div>
        <nav class="pubsite-nav">
          <a href="#" data-beat="all" class="on">सबै</a>
          ${beats.map(b => `<a href="#" data-beat="${esc(b)}">${esc(b)}</a>`).join('')}
        </nav>
        <div class="pubsite-search">
          <input type="search" id="pubSearch" placeholder="समाचार खोज्नुहोस्..." />
        </div>
      </header>

      <main class="pubsite-main">
        <!-- Lead story -->
        <article class="pubsite-lead" data-id="${esc(stories[0].id)}" data-beat="${esc(stories[0].b)}">
          <div class="pubsite-beat">${esc(stories[0].b)}</div>
          <h1>${esc(stories[0].t)}</h1>
          <div class="pubsite-meta">
            <span>${esc(agentName(stories[0]))}</span>
            <span>·</span>
            <span>${stories[0].w ? stories[0].w + ' शब्द' : ''}</span>
            ${stories[0].src ? `<span>·</span><span>${esc(stories[0].src)}</span>` : ''}
          </div>
          <p>${esc(excerpt(stories[0], 400))}</p>
          <button class="pubsite-readmore" data-id="${esc(stories[0].id)}">पूरा पढ्नुहोस् →</button>
        </article>

        <!-- Story grid -->
        <div class="pubsite-grid">
          ${stories.slice(1).map(s => `
            <article class="pubsite-card" data-id="${esc(s.id)}" data-beat="${esc(s.b)}">
              <div class="pubsite-beat">${esc(s.b)}</div>
              <h2>${esc(s.t)}</h2>
              <p>${esc(excerpt(s, 160))}</p>
              <div class="pubsite-meta">
                <span>${esc(agentName(s))}</span>
                ${s.w ? `<span>· ${s.w} शब्द</span>` : ''}
              </div>
              <button class="pubsite-readmore" data-id="${esc(s.id)}">पूरा पढ्नुहोस् →</button>
            </article>
          `).join('')}
        </div>
      </main>

      <footer class="pubsite-footer">
        <div class="pubsite-footer-inner">
          <div>
            <h3>WellNews</h3>
            <p>नेपाली समाचार एजेन्सी · काठमाडौं</p>
            <p style="margin-top:8px;font-size:11px;color:var(--dim-2)">तथ्यमा आधारित, स्वतन्त्र र निष्पक्ष समाचार</p>
          </div>
          <div>
            <h4>RSS फिड</h4>
            <a href="/api/rss?url=https://onlinekhabar.com/rss" target="_blank">📡 RSS सब्स्क्राइब गर्नुहोस्</a>
          </div>
          <div>
            <h4>सम्पर्क</h4>
            <p>info@wellnews.com.np</p>
          </div>
          <div>
            <h4>सामाजिक</h4>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <a href="https://twitter.com" target="_blank" rel="noopener">𝕏</a>
              <a href="https://facebook.com" target="_blank" rel="noopener">f</a>
              <a href="https://instagram.com" target="_blank" rel="noopener">📷</a>
            </div>
          </div>
        </div>
        <div class="pubsite-copyright">
          © ${toNepaliDigits(new Date().getFullYear())} WellNews · सबै अधिकार सुरक्षित
        </div>
      </footer>
    </div>
  `
}

function renderWelcome() {
  return `
    <div class="pubsite">
      <header class="pubsite-mast">
        <div class="pubsite-mast-inner">
          <a href="/" class="pubsite-logo">WellNews</a>
          <div class="pubsite-tagline">नेपाली समाचार एजेन्सी · काठमाडौं</div>
          <div class="pubsite-date">${nepaliDateStr()}</div>
        </div>
      </header>
      <main class="pubsite-main">
        <div class="pubsite-welcome">
          <div class="pubsite-welcome-hero">
            <h1>स्वागत छ WellNews मा</h1>
            <p class="pubsite-welcome-sub">नेपालको नयाँ पुस्ताको समाचार एजेन्सी — तथ्यमा आधारित, स्वतन्त्र र निष्पक्ष</p>
          </div>
          <div class="pubsite-welcome-grid">
            <div class="pubsite-welcome-card">
              <div class="pubsite-welcome-icon">📰</div>
              <h3>समाचार</h3>
              <p>राजनीति, अर्थतन्त्र, खेलकुद, प्रविधि, समाज — सबै बिटका ताजा समाचारहरू</p>
            </div>
            <div class="pubsite-welcome-card">
              <div class="pubsite-welcome-icon">🔍</div>
              <h3>फ्याक्ट-चेक</h3>
              <p>प्रत्येक दाबी स्वतन्त्र रूपमा प्रमाणित गरिन्छ</p>
            </div>
            <div class="pubsite-welcome-card">
              <div class="pubsite-welcome-icon">📧</div>
              <h3>न्यूजलेटर</h3>
              <p>दैनिक ब्रिफिङ इमेलमा पाउनुहोस्</p>
            </div>
          </div>
          <div class="pubsite-welcome-cta">
            <h2>पहिलो समाचार आउँदैछ...</h2>
            <p>हाम्रो टोलीले समाचार तयार गर्दैछ। अपडेटका लागि सब्स्क्राइब गर्नुहोस्।</p>
            <div class="pubsite-subscribe">
              <input type="email" placeholder="तपाईंको इमेल" id="pubEmail" />
              <button class="pubsite-sub-btn" id="pubSubBtn">सब्स्क्राइब</button>
            </div>
            <div class="pubsite-sub-msg" id="pubSubMsg"></div>
          </div>
          <div class="pubsite-welcome-links">
            <a href="/api/rss?url=https://onlinekhabar.com/rss" target="_blank">📡 RSS फिड</a>
            <a href="https://twitter.com" target="_blank" rel="noopener">𝕏 Twitter</a>
            <a href="https://facebook.com" target="_blank" rel="noopener">f Facebook</a>
          </div>
        </div>
      </main>
      <footer class="pubsite-footer">
        <div class="pubsite-footer-inner">
          <div>
            <h3>WellNews</h3>
            <p>नेपाली समाचार एजेन्सी · काठमाडौं</p>
          </div>
          <div>
            <h4>RSS फिड</h4>
            <a href="/api/rss?url=https://onlinekhabar.com/rss" target="_blank">📡 RSS सब्स्क्राइब गर्नुहोस्</a>
          </div>
          <div>
            <h4>सम्पर्क</h4>
            <p>info@wellnews.com.np</p>
          </div>
        </div>
        <div class="pubsite-copyright">
          © ${toNepaliDigits(new Date().getFullYear())} WellNews · सबै अधिकार सुरक्षित
        </div>
      </footer>
    </div>
  `
}

export function mountPublicSite() {
  // Subscribe button
  const subBtn = document.getElementById('pubSubBtn')
  if (subBtn) {
    subBtn.addEventListener('click', () => {
      const email = document.getElementById('pubEmail')?.value?.trim()
      const msg = document.getElementById('pubSubMsg')
      if (!email || !email.includes('@')) {
        if (msg) { msg.textContent = 'कृपया मान्य इमेल हाल्नुहोस्'; msg.style.color = '#e0384a' }
        return
      }
      if (msg) { msg.textContent = '✓ सब्स्क्राइब भयो! धन्यवाद।'; msg.style.color = '#4fbf7b' }
      localStorage.setItem('wn:subscriber', email)
    })
  }

  // Search
  const searchInput = document.getElementById('pubSearch')
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase()
      document.querySelectorAll('.pubsite-lead, .pubsite-card').forEach(card => {
        const text = card.textContent.toLowerCase()
        card.style.display = text.includes(q) ? '' : 'none'
      })
    })
  }

  // Beat filter
  document.querySelectorAll('.pubsite-nav a').forEach(a => {
    a.addEventListener('click', (e) => {
      e.preventDefault()
      const beat = a.dataset.beat
      document.querySelectorAll('.pubsite-nav a').forEach(x => x.classList.remove('on'))
      a.classList.add('on')
      const q = document.getElementById('pubSearch')?.value?.toLowerCase() || ''
      document.querySelectorAll('.pubsite-lead, .pubsite-card').forEach(card => {
        const matchBeat = beat === 'all' || card.dataset.beat === beat
        const matchSearch = !q || card.textContent.toLowerCase().includes(q)
        card.style.display = (matchBeat && matchSearch) ? '' : 'none'
      })
    })
  })

  // Read more buttons
  document.querySelectorAll('.pubsite-readmore').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      const id = btn.dataset.id
      const story = STORIES.find(s => s.id === id)
      if (story) openReader(story)
    })
  })

  // Card click also opens reader
  document.querySelectorAll('.pubsite-lead, .pubsite-card').forEach(card => {
    card.style.cursor = 'pointer'
    card.addEventListener('click', (e) => {
      if (e.target.closest('a, button')) return
      const id = card.dataset.id
      const story = STORIES.find(s => s.id === id)
      if (story) openReader(story)
    })
  })
}

// Auto-refresh when stories change
if (!window.__pubsiteWired) {
  window.__pubsiteWired = true
  bus.addEventListener('stories', () => {
    const main = document.querySelector('main')
    if (main && document.querySelector('.pubsite')) {
      const scrollY = window.scrollY
      main.innerHTML = renderPublicSite()
      mountPublicSite()
      window.scrollTo(0, scrollY)
    }
  })
}