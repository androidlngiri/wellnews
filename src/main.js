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
    // Hide admin layout
    const sidebar = document.querySelector('.rail')
    const topbar = document.querySelector('.top')
    const main = document.querySelector('main') || document.getElementById('view')
    if (sidebar) sidebar.style.display = 'none'
    if (topbar) topbar.style.display = 'none'
    // Fix body grid: remove sidebar column
    document.body.style.gridTemplateColumns = '1fr'
    document.body.style.height = 'auto'
    document.body.style.overflow = 'visible'
    if (main) {
      main.style.width = '100%'
      main.style.marginLeft = '0'
      main.style.height = 'auto'
      main.style.overflow = 'visible'
      main.innerHTML = renderPublicSite()
      mountPublicSite()
    } else {
      document.body.innerHTML = renderPublicSite()
      mountPublicSite()
    }
  }
}

boot()