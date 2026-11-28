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
          <div class="pubsite-date">${new Date().toLocaleDateString('ne-NP', { weekday:'long', year:'numeric', month:'long', day:'numeric' })}</div>
        </div>
        <nav class="pubsite-nav">
          <a href="#" data-beat="all" class="on">सबै</a>
          ${beats.map(b => `<a href="#" data-beat="${esc(b)}">${esc(b)}</a>`).join('')}
        </nav>
      </header>

      <!-- Main content -->
      <main class="pubsite-main">
        ${stories.length === 0 ? `
          <div class="pubsite-empty">
            <h2>अहिलेसम्म कुनै समाचार प्रकाशित भएको छैन</h2>
            <p>अटो-पाइलट चलाएर समाचार उत्पन्न गर्नुहोस्।</p>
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
          © ${new Date().getFullYear()} WellNews · सबै अधिकार सुरक्षित
        </div>
      </footer>
    </div>
  `
}

export function mountPublicSite() {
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