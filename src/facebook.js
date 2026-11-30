/** Facebook OAuth status panel — labels and copy come from app_config.facebookOauth.ui */

import { CONFIG } from './data.js'
import { supabase, hasSupabase } from './supabase.js'
import { nepaliDateShort } from './nepali-date.js'

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const nested = (obj, key) => String(key || '').split('.').reduce(
  (v, k) => (v && typeof v === 'object') ? v[k] : undefined, obj
)
const uiText = key => {
  const v = nested(CONFIG.facebookOauth?.ui, key)
  return typeof v === 'string' || typeof v === 'number' ? String(v) : ''
}

async function authHeaders() {
  if (!hasSupabase) return {}
  const { data } = await supabase.auth.getSession()
  const token = data?.session?.access_token || ''
  return token ? { authorization: `Bearer ${token}`, 'content-type': 'application/json' } : {}
}

function renderStatus(status) {
  const connected = Boolean(status?.connected)
  const label = connected ? uiText('connected') : uiText('notConnected')
  const badge = `<span class="chip${connected ? ' live' : ''}">${esc(label)}</span>`
  const page = status?.page?.name || '—'
  const scopes = Array.isArray(status?.grantedScopes) ? status.grantedScopes : []
  const missing = Array.isArray(status?.missingScopes) ? status.missingScopes : []
  const expiry = status?.expiresAt ? nepaliDateShort(new Date(status.expiresAt)) : '—'
  const chips = scopes.length
    ? scopes.map(s => `<span class="chip">${esc(s)}</span>`).join('')
    : `<span class="chip">—</span>`
  const missingRow = missing.length
    ? `<div class="dr-sec"><h4>${esc(uiText('permissions'))}</h4><div class="chips">${missing.map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div></div>`
    : ''
  return `
    <div class="card-h"><h2>${esc(uiText('connected'))}</h2>${badge}</div>
    <div class="dr-sec"><h4>${esc(uiText('page'))}</h4><p>${esc(page)}</p></div>
    <div class="dr-sec"><h4>${esc(uiText('permissions'))}</h4><div class="chips">${chips}</div></div>
    ${missingRow}
    <div class="dr-sec"><h4>${esc(uiText('expires'))}</h4><p>${esc(expiry)}</p></div>
    <div class="dr-sec"><h4>${esc(uiText('source'))}</h4><p>${esc(status?.source || '—')}</p></div>
  `
}

export function renderFacebookView() {
  return `
    <div class="card" id="fbConnectCard">
      <div class="card-h"><h2>${esc(uiText('title'))}</h2></div>
      <p style="font-size:13px;line-height:1.7;color:#c3d1df;margin:0 0 16px">${esc(uiText('subtitle'))}</p>
      <div id="fbStatus">${esc(uiText('loading'))}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:18px">
        <button class="btn primary" id="fbConnect">${esc(uiText('connect'))}</button>
        <button class="btn" id="fbRefresh">${esc(uiText('refresh'))}</button>
      </div>
      <p style="font-size:11.5px;color:var(--dim-2);margin:14px 0 0">${esc(uiText('note'))}</p>
    </div>
  `
}

export async function mountFacebookView() {
  const box = document.getElementById('fbStatus')
  const connect = document.getElementById('fbConnect')
  const refresh = document.getElementById('fbRefresh')
  if (!box || !connect || !refresh) return

  const load = async () => {
    box.textContent = uiText('loading')
    try {
      const r = await fetch('/api/facebook/oauth/status', { headers: await authHeaders() })
      if (!r.ok) throw new Error(String(r.status))
      const data = await r.json()
      box.innerHTML = renderStatus(data)
    } catch {
      box.textContent = uiText('error')
    }
  }

  connect.addEventListener('click', async () => {
    connect.disabled = true
    try {
      const r = await fetch('/api/facebook/oauth/start', {
        method: 'POST', headers: await authHeaders()
      })
      const data = await r.json()
      if (!r.ok || !data.url) throw new Error(data.error || String(r.status))
      window.location.assign(data.url)
    } catch {
      connect.disabled = false
      await load()
    }
  })
  refresh.addEventListener('click', load)
  await load()
}
