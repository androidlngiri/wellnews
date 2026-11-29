/** WellNews — सर्भर एन्डपोइन्ट authorization (cron secret वा लगइन गरेको एडमिन) */
export async function authorised(req, env = process.env) {
  const secret = env.CRON_SECRET
  const header = req.headers?.authorization || req.headers?.Authorization || ''
  const provided = String(header).replace(/^Bearer\s+/i, '').trim()
    || String(req.headers?.['x-cron-secret'] || '').trim()
  if (!secret) return true // local / unprotected dev
  if (provided === secret) return true

  // लगइन गरेको एडमिनले ड्यासबोर्डबाट म्यानुअल्ली चलाउन सक्छ
  if (provided.startsWith('eyJ')) {
    try {
      const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
      const anon = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
      if (!url || !anon) return false
      const r = await fetch(`${url}/auth/v1/user`, {
        headers: { apikey: anon, authorization: `Bearer ${provided}` },
        signal: AbortSignal.timeout(8000)
      })
      return r.ok
    } catch { return false }
  }
  return false
}
