/**
 * WellNews — Main Entry
 * Route: /admin → admin dashboard, / → public site
 */

import { WN, loadData } from './data.js'
import { initApp } from './app.js'
import { initAuth } from './auth.js'
import { renderPublicSite, mountPublicSite } from './publicSite.js'

window.WN = WN

async function boot() {
  await initAuth()
  try {
    await loadData()
  } catch (e) {
    console.warn('WellNews: loadData failed', e)
  }

  const path = window.location.pathname
  const isAdminRoute = path.startsWith('/admin')
  const isLegalRoute = path === '/privacy' || path === '/data-deletion'

  if (isLegalRoute) {
    const { renderLegalPage, mountLegalPage } = await import('./legal.js')
    document.body.innerHTML = renderLegalPage(path)
    mountLegalPage(path)
    return
  }

  if (isAdminRoute) {
    // Admin dashboard — requires auth
    const user = (await import('./auth.js')).getUser()
    if (!user && (await import('./auth.js')).hasSupabase) {
      // Show login
      const modal = document.getElementById('loginModal')
      if (modal) modal.hidden = false
    }
    initApp()
  } else {
    // Public site — replace entire body content
    const root = document.getElementById('app') || document.body
    const main = document.querySelector('main') || document.getElementById('view')
    if (main) {
      main.innerHTML = renderPublicSite()
      mountPublicSite()
    } else {
      document.body.innerHTML = renderPublicSite()
      mountPublicSite()
    }
  }
}

boot()