/**
 * WellNews — Facebook Login/OAuth helper (server-side only)
 * App ID/scopes/copy come from app_config.facebookOauth; secrets stay in env.
 * Page/user tokens are AES-GCM encrypted before being stored in app_config.
 */
import {
  createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual
} from 'node:crypto'
import { dbConfig, dbFetch } from './server-db.js'
import { getConfigKey, required } from './server-config.js'

export const GRAPH = 'https://graph.facebook.com/v27.0'
export const DIALOG = 'https://www.facebook.com/v27.0/dialog/oauth'
const TOKEN_KEY = 'facebookOauthTokens'
const STATE_TTL_MS = 10 * 60_000

const deriveKey = (secret, label) => createHash('sha256').update(`${label}:${secret}`).digest()

/** Config + env for the OAuth flow. App secret is never returned to the browser. */
export async function oauthSettings(env = process.env) {
  const [fb, site] = await Promise.all([
    getConfigKey(env, 'facebookOauth'),
    getConfigKey(env, 'site')
  ])
  const appId = String(env.FB_APP_ID || required(fb, 'appId')).trim()
  const appSecret = String(env.FB_APP_SECRET || '').trim()
  const siteUrl = String(required(site, 'siteUrl')).replace(/\/$/, '')
  const callbackPath = String(required(fb, 'callbackPath'))
  const redirectUri = String(env.FB_OAUTH_REDIRECT_URI || `${siteUrl}${callbackPath}`).trim()
  const scopes = Array.isArray(fb.scopes) ? fb.scopes.map(String).filter(Boolean) : []
  const pageId = String(env.FB_PAGE_ID || fb.pageId || '').trim()
  const configId = String(fb.configId || '').trim()
  if (!appId || !appSecret) throw new Error('FB_APP_ID / FB_APP_SECRET सेट गरिएको छैन')
  if (!redirectUri) throw new Error('Facebook OAuth redirect URL सेट गरिएको छैन')
  if (!configId && !scopes.length) throw new Error('app_config.facebookOauth.configId / scopes खाली छ')
  return {
    appId, appSecret, redirectUri, scopes, pageId, configId,
    ui: fb.ui || {}, callback: fb.callback || {},
    authType: String(fb.authType || ''),
    sendScope: fb.sendScope === true
  }
}

/** Signed, short-lived state — no DB state table needed. */
export function createState(secret, redirectUri) {
  const payload = Buffer.from(JSON.stringify({
    n: randomBytes(16).toString('base64url'),
    t: Date.now(),
    r: redirectUri
  })).toString('base64url')
  const sig = createHmac('sha256', deriveKey(secret, 'wellnews-fb-state')).update(payload).digest('base64url')
  return `${payload}.${sig}`
}

export function verifyState(secret, state, redirectUri) {
  try {
    const [payload, sig] = String(state || '').split('.')
    if (!payload || !sig) return false
    const expected = createHmac('sha256', deriveKey(secret, 'wellnews-fb-state')).update(payload).digest('base64url')
    const a = Buffer.from(sig)
    const b = Buffer.from(expected)
    if (a.length !== b.length || !timingSafeEqual(a, b)) return false
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (data.r !== redirectUri) return false
    if (!Number.isFinite(data.t) || Date.now() - data.t > STATE_TTL_MS) return false
    return true
  } catch { return false }
}

function encryptTokens(value, secret) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', deriveKey(secret, 'wellnews-fb-tokens'), iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  return {
    v: 1,
    iv: iv.toString('base64url'),
    tag: cipher.getAuthTag().toString('base64url'),
    data: data.toString('base64url')
  }
}

function decryptTokens(record, secret) {
  if (!record || record.v !== 1 || !record.iv || !record.tag || !record.data) return null
  const decipher = createDecipheriv('aes-256-gcm', deriveKey(secret, 'wellnews-fb-tokens'), Buffer.from(record.iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(record.tag, 'base64url'))
  const text = Buffer.concat([
    decipher.update(Buffer.from(record.data, 'base64url')), decipher.final()
  ]).toString('utf8')
  return JSON.parse(text)
}

/** Decrypted token record — server-side only. Returns null when not connected. */
export async function readTokenRecord(env = process.env) {
  const secret = String(env.FB_APP_SECRET || '').trim()
  if (!secret) return null
  try {
    const db = dbConfig(env)
    const rows = await dbFetch(db, 'app_config', {
      query: `?select=value&key=eq.${encodeURIComponent(TOKEN_KEY)}&limit=1`
    })
    return rows?.length ? decryptTokens(rows[0].value, secret) : null
  } catch { return null }
}

export async function writeTokenRecord(env, record) {
  const secret = String(env.FB_APP_SECRET || '').trim()
  if (!secret) throw new Error('FB_APP_SECRET सेट गरिएको छैन')
  const db = dbConfig(env)
  await dbFetch(db, 'app_config', {
    method: 'POST',
    body: {
      key: TOKEN_KEY,
      value: encryptTokens({ ...record, version: 1, updatedAt: new Date().toISOString() }, secret),
      updated_at: new Date().toISOString()
    },
    prefer: 'resolution=merge-duplicates,return=minimal'
  })
}

export async function graphRequest(path, token, init = {}) {
  const url = `${GRAPH}/${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(35_000) })
  const text = await r.text()
  let json
  try { json = JSON.parse(text) } catch { json = { raw: text.slice(0, 200) } }
  if (!r.ok || json?.error) throw new Error(json?.error?.message || `graph ${r.status}`)
  return json
}

/** Short code → long-lived user token. Short token is kept if exchange is unavailable. */
export async function exchangeCode(settings, code) {
  const params = new URLSearchParams({
    client_id: settings.appId,
    client_secret: settings.appSecret,
    redirect_uri: settings.redirectUri,
    code: String(code || '')
  })
  const r = await fetch(`${GRAPH}/oauth/access_token`, {
    method: 'POST', body: params, signal: AbortSignal.timeout(35_000)
  })
  const text = await r.text()
  let short
  try { short = JSON.parse(text) } catch { short = { raw: text.slice(0, 200) } }
  if (!r.ok || !short?.access_token) throw new Error(short?.error?.message || `oauth token ${r.status}`)

  const exchange = new URLSearchParams({
    grant_type: 'fb_exchange_token',
    client_id: settings.appId,
    client_secret: settings.appSecret,
    fb_exchange_token: short.access_token
  })
  try {
    const r2 = await fetch(`${GRAPH}/oauth/access_token`, {
      method: 'POST', body: exchange, signal: AbortSignal.timeout(35_000)
    })
    const long = await r2.json()
    if (r2.ok && long?.access_token) return long
  } catch { /* short-lived token remains usable for this session */ }
  return short
}

export async function fetchPages(userToken) {
  const j = await graphRequest('me/accounts?fields=id,name,category,access_token&limit=100', userToken)
  return Array.isArray(j?.data) ? j.data : []
}

/** Scopes actually granted by Meta (debug_token needs the app access token). */
export async function fetchGrantedScopes(settings, userToken) {
  try {
    const appToken = `${settings.appId}|${settings.appSecret}`
    const path = `debug_token?input_token=${encodeURIComponent(userToken)}`
    const j = await graphRequest(path, appToken)
    const scopes = j?.data?.scopes
    return Array.isArray(scopes) ? scopes.map(String) : []
  } catch { return [] }
}

export function choosePage(pages, preferredId) {
  if (!pages.length) return null
  return pages.find(p => String(p.id) === String(preferredId)) || pages[0]
}

export function tokenExpiresAt(tokenResponse) {
  const seconds = Number(tokenResponse?.expires_in)
  if (!Number.isFinite(seconds) || seconds <= 0) return null
  return new Date(Date.now() + seconds * 1000).toISOString()
}

export function authorizeUrl(settings, state) {
  const params = new URLSearchParams({
    client_id: settings.appId,
    redirect_uri: settings.redirectUri,
    state,
    response_type: 'code'
  })
  // Facebook Login for Business मा config_id ले scope लाई प्रतिस्थापन गर्छ;
  // scope केवल पुरानो consumer Login फलोका लागि config-driven रूपमा पठाइन्छ।
  if (settings.configId) params.set('config_id', settings.configId)
  else if (settings.sendScope) params.set('scope', settings.scopes.join(','))
  if (settings.authType) params.set('auth_type', settings.authType)
  return `${DIALOG}?${params.toString()}`
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}
