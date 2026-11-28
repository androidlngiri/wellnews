/**
 * WellNews — Main Entry
 */

import { WN, loadData } from './data.js'
import { initApp } from './app.js'
import { initAuth } from './auth.js'

window.WN = WN

async function boot() {
  await initAuth()
  try {
    await loadData()
  } catch (e) {
    console.warn('WellNews: loadData failed', e)
  }
  initApp()
}

boot()