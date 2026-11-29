/** WellNews — Supabase REST helper (service role, server-side only) */

export function dbConfig(env) {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || ''
  if (!url || !key) throw new Error('SUPABASE_SERVICE_ROLE_key सेट गरिएको छैन')
  return { url, key }
}

export async function dbFetch(db, table, { method = 'GET', query = '', body, prefer } = {}) {
  const r = await fetch(`${db.url}/rest/v1/${table}${query}`, {
    method,
    headers: {
      apikey: db.key,
      authorization: `Bearer ${db.key}`,
      'content-type': 'application/json',
      ...(prefer ? { prefer } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000)
  })
  const txt = await r.text()
  if (!r.ok) throw new Error(`db ${table}: ${r.status} ${txt.slice(0, 180)}`)
  return txt ? JSON.parse(txt) : null
}
