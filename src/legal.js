/**
 * WellNews — कानूनी पृष्ठहरू (गोपनीयता नीति / प्रयोगकर्ता डेटा मेटाउने)
 * सबै देखिने कपी Supabase app_config.legal बाट मात्र; कोडमा कुनै कपी छैन।
 */

import { CONFIG, SITE } from './data.js'

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const lookup = (obj, path) => String(path).split('.').reduce((v, k) => (v && typeof v === 'object') ? v[k] : undefined, obj)
const cfg = path => {
  const v = lookup(CONFIG, `legal.${path}`)
  return typeof v === 'string' || typeof v === 'number' ? String(v) : ''
}
const site = key => {
  const v = SITE?.[key]
  return typeof v === 'string' || typeof v === 'number' ? String(v) : ''
}
const fill = (template, vars = {}) => {
  let out = String(template || '')
  for (const [key, value] of Object.entries(vars)) out = out.split(`{${key}}`).join(String(value))
  return out
}
const vars = () => ({
  brand: site('brand'),
  email: site('email'),
  address: site('address'),
  siteUrl: site('siteUrl')
})
const paragraphs = value => (Array.isArray(value) ? value : []).map(x => String(x || '')).filter(Boolean)
const sections = value => (Array.isArray(value) ? value : []).filter(x => x && typeof x === 'object')

function legalKey(path) {
  return path === '/privacy' ? 'privacy' : 'deletion'
}

export function renderLegalPage(path) {
  const key = legalKey(path)
  const data = lookup(CONFIG, `legal.${key}`) || {}
  const common = lookup(CONFIG, 'legal.common') || {}
  const title = typeof data.title === 'string' ? data.title : ''
  const updated = typeof data.updated === 'string' ? data.updated : ''
  const updatedLabel = typeof common.updatedLabel === 'string' ? common.updatedLabel : ''
  const intro = paragraphs(data.intro)
  const blocks = sections(data.sections).map(section => {
    const heading = typeof section.heading === 'string' ? section.heading : ''
    const body = paragraphs(section.body)
    return `<section class="legal-section">
      ${heading ? `<h2>${esc(fill(heading, vars()))}</h2>` : ''}
      ${body.map(p => `<p>${esc(fill(p, vars()))}</p>`).join('')}
    </section>`
  }).join('')
  const empty = typeof common.empty === 'string' ? common.empty : ''
  const back = typeof common.back === 'string' ? common.back : ''
  const contactLabel = typeof common.contactLabel === 'string' ? common.contactLabel : ''
  const contactLink = typeof common.contactLink === 'string' ? common.contactLink : ''

  return `<main class="legal-page">
    <article class="legal-card">
      <div class="legal-top">
        ${back ? `<a class="legal-back" href="/">← ${esc(back)}</a>` : ''}
        ${updated && updatedLabel ? `<span class="legal-updated">${esc(updatedLabel)}: ${esc(updated)}</span>` : ''}
      </div>
      <h1>${esc(title)}</h1>
      ${intro.map(p => `<p class="legal-intro">${esc(fill(p, vars()))}</p>`).join('')}
      ${blocks || (empty ? `<p class="legal-empty">${esc(empty)}</p>` : '')}
      ${contactLabel && contactLink && site('email') ? `<p class="legal-contact">${esc(contactLabel)}: <a href="mailto:${esc(site('email'))}">${esc(contactLink)}</a></p>` : ''}
    </article>
  </main>`
}

export function mountLegalPage(path) {
  const key = legalKey(path)
  const title = typeof lookup(CONFIG, `legal.${key}.title`) === 'string'
    ? lookup(CONFIG, `legal.${key}.title`)
    : ''
  const brand = site('brand')
  document.title = [brand, title].filter(Boolean).join(' — ')
}
