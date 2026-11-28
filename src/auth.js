/**
 * WellNews — Authentication (Supabase Auth)
 * Admin login for control room access.
 */

import { supabase, hasSupabase, signIn, signOut, signUp, getCurrentUser, getUserRole } from './supabase.js'

let currentUser = null
let currentRole = null

export async function initAuth() {
  if (!hasSupabase) {
    currentUser = null
    currentRole = 'admin' // dev mode: treat as admin
    return
  }
  currentUser = await getCurrentUser()
  currentRole = await getUserRole()
  supabase.auth.onAuthStateChange(async (_event, session) => {
    currentUser = session?.user || null
    currentRole = await getUserRole()
    window.dispatchEvent(new CustomEvent('wn:auth', { detail: { user: currentUser, role: currentRole } }))
  })
}

export function getUser() { return currentUser }
export function getRole() { return currentRole }
export function isLoggedIn() { return !!currentUser }
export function isAdmin() { return currentRole === 'admin' }

export async function login(email, password) {
  const data = await signIn(email, password)
  currentUser = data.user
  currentRole = await getUserRole()
  return { user: currentUser, role: currentRole }
}

export async function logout() {
  await signOut()
  currentUser = null
  currentRole = null
}

export async function register(email, password) {
  return await signUp(email, password)
}

export function initAuthUI() {
  const authBtn = document.getElementById('authBtn')
  if (!authBtn) return

  const updateAuthBtn = () => {
    const u = getUser()
    if (u) authBtn.textContent = '👤 ' + (u.email || 'Admin')
    else authBtn.textContent = '🔐 लगिन'
  }
  updateAuthBtn()

  authBtn.addEventListener('click', async () => {
    if (getUser()) {
      await logout()
      updateAuthBtn()
      return
    }
    if (!hasSupabase) {
      alert('Dev mode: Supabase सेट गरिएको छैन — admin access स्वतः छ')
      return
    }
    const modal = document.getElementById('loginModal')
    if (modal) modal.hidden = false
  })

  const loginBtn = document.getElementById('loginBtn')
  const loginClose = document.getElementById('loginClose')
  if (loginBtn) {
    loginBtn.addEventListener('click', async () => {
      const email = document.getElementById('loginEmail').value.trim()
      const pass = document.getElementById('loginPass').value
      const err = document.getElementById('loginErr')
      if (err) err.textContent = ''
      try {
        await login(email, pass)
        const modal = document.getElementById('loginModal')
        if (modal) modal.hidden = true
        updateAuthBtn()
      } catch (e) {
        if (err) err.textContent = e.message || 'लगिन असफल'
      }
    })
  }
  if (loginClose) {
    loginClose.addEventListener('click', () => {
      const modal = document.getElementById('loginModal')
      if (modal) modal.hidden = true
    })
  }

  window.addEventListener('wn:auth', updateAuthBtn)
}

export { hasSupabase }