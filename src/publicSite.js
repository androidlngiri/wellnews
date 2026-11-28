/**
 * WellNews — Public Site (सार्वजनिक साइट)
 * केवल प्रकाशित समाचारहरू मात्र देखिन्छन्।
 */

import { STAGES, STORIES, byId } from './data.js'

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function publishedStories() {
  return STORIES.filter(s => s.st === 5)
}

function agentName(s) {
  const a = byId[s.a]
  return a ? a.name : 'WellNews संवाददाता'
}

function excerpt(s, n = 200) {
  const body = (s.body || '').replace(/\s+/g, ' ').trim()
  if (body) return body.length > n ? body.slice(0, n) + '…' : body
  return `${s.t} — ${s.b} डेस्कबाट प्रकाशित समाचार।`
}

const NEPALI_DIGITS = '०१२३४५६७८९'
function toNepaliDigits(n) {
  return String(n).split('').map(d => NEPALI_DIGITS[+d] || d).join('')
}

const NEPALI_WEEKDAYS = ['आइतबार', 'सोमबार', 'मङ्गलबार', 'बुधबार', 'बिहिबार', 'शुक्रबार', 'शनिबार']
const NEPALI_MONTHS = ['जनवरी', 'फेब्रुअरी', 'मार्च', 'अप्रिल', 'मे', 'जुन', 'जुलाई', 'अगस्ट', 'सेप्टेम्बर', 'अक्टोबर', 'नोभेम्बर', 'डिसेम्बर']

function nepaliDateStr(date) {
  const d = date || new Date()
  const wd = NEPALI_WEEKDAYS[d.getDay()]
  const day = toNepaliDigits(d.getDate())
  const month = NEPALI_MONTHS[d.getMonth()]
  const year = toNepaliDigits(d.getFullYear())
  return `${wd}, ${day} ${month} ${year}`
}

export function renderPublicSite() {
  const stories = publishedStories()
  const beats = [...new Set(stories.map(s => s.b))]

  return `
    <div class="pubsite">
      <!-- Masthead -->
      <header class="pubsite-mast">
        <div class="pubsite-mast-inner">
          <div class="pubsite-logo">WellNews</div>
          <div class="pubsite-tagline">नेपाली समाचार एजेन्सी · काठमाडौं</div>
          <div class="pubsite-date">${nepaliDateStr()}</div>
        </div>
        <nav class="pubsite-nav">
          <a href="#" data-beat="all" class="on">सबै</a>
          ${beats.map(b => `<a href="#" data-beat="${esc(b)}">${esc(b)}</a>`).join('')}
        </nav>
      </header>

      <!-- Main content -->
      <main class="pubsite-main">
        ${stories.length === 0 ? `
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
              <a href="https://twitter.com" target="_blank">𝕏 Twitter</a>
              <a href="https://facebook.com" target="_blank">f Facebook</a>
            </div>
          </div>
        ` : `
          <!-- Lead story -->
          <article class="pubsite-lead" data-beat="${esc(stories[0].b)}">
            <div class="pubsite-beat">${esc(stories[0].b)}</div>
            <h1>${esc(stories[0].t)}</h1>
            <div class="pubsite-meta">
              <span>${esc(agentName(stories[0]))}</span>
              <span>·</span>
              <span>${stories[0].w ? stories[0].w + ' शब्द' : ''}</span>
            </div>
            <p>${esc(excerpt(stories[0], 400))}</p>
          </article>

          <!-- Story grid -->
          <div class="pubsite-grid">
            ${stories.slice(1).map(s => `
              <article class="pubsite-card" data-beat="${esc(s.b)}">
                <div class="pubsite-beat">${esc(s.b)}</div>
                <h2>${esc(s.t)}</h2>
                <p>${esc(excerpt(s, 160))}</p>
                <div class="pubsite-meta">
                  <span>${esc(agentName(s))}</span>
                  ${s.w ? `<span>· ${s.w} शब्द</span>` : ''}
                </div>
              </article>
            `).join('')}
          </div>
        `}
      </main>

      <!-- Footer -->
      <footer class="pubsite-footer">
        <div class="pubsite-footer-inner">
          <div>
            <h3>WellNews</h3>
            <p>नेपाली समाचार एजेन्सी · काठमाडौं</p>
          </div>
          <div>
            <h4>RSS फिड</h4>
            <a href="/api/rss?url=https://onlinekhabar.com/rss" target="_blank">RSS सब्स्क्राइब गर्नुहोस्</a>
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

  // Beat filter
  document.querySelectorAll('.pubsite-nav a').forEach(a => {
    a.addEventListener('click', (e) => {
      e.preventDefault()
      const beat = a.dataset.beat
      document.querySelectorAll('.pubsite-nav a').forEach(x => x.classList.remove('on'))
      a.classList.add('on')

      document.querySelectorAll('.pubsite-lead, .pubsite-card').forEach(card => {
        if (beat === 'all' || card.dataset.beat === beat) {
          card.style.display = ''
        } else {
          card.style.display = 'none'
        }
      })
    })
  })
}

// Auto-refresh when stories change
if (!window.__pubsiteWired) {
  window.__pubsiteWired = true
  // Refresh on stories event if on public site
}