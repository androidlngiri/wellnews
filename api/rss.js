// Vercel serverless function: RSS proxy — allowlist DB feeds बाटै
import { getFeeds } from '../server-config.js'

function feedHosts(feeds) {
  const hosts = new Set()
  for (const feed of feeds || []) {
    try {
      const host = new URL(feed.url).hostname.replace(/^www\./, '').toLowerCase()
      if (host) hosts.add(host)
    } catch { /* अमान्य feed URL लाई केवल बेवास्ता गर्छौँ */ }
  }
  return [...hosts]
}

export default async function handler(req, res) {
  const target = req.query?.url
  if (!target) { res.status(400).send('missing ?url='); return }

  let parsed
  try { parsed = new URL(target) } catch { res.status(400).send('bad url'); return }
  if (!/^https?:$/.test(parsed.protocol)) { res.status(400).send('bad protocol'); return }

  let allowed
  try {
    allowed = feedHosts(await getFeeds(process.env))
  } catch (e) {
    res.status(503).send('rss config unavailable: ' + String(e.message || e).slice(0, 160))
    return
  }
  if (!allowed.length) { res.status(503).send('no rss feeds configured'); return }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase()
  if (!allowed.some(h => host === h || host.endsWith('.' + h))) {
    res.status(403).send('host not allowed'); return
  }

  try {
    const upstream = await fetch(target, {
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; WellNewsBot/1.0)',
        accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*'
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(9000)
    })
    const text = await upstream.text()
    res.setHeader('content-type', 'application/xml; charset=utf-8')
    res.setHeader('cache-control', 'public, max-age=300')
    res.status(upstream.ok ? 200 : 502).send(text)
  } catch (e) {
    res.status(502).send('rss fetch failed: ' + e.message)
  }
}

export const config = { maxDuration: 10 }
