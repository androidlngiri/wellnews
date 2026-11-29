import { defineConfig, loadEnv } from 'vite'
import { runPipeline, pipelineStatus } from './pipeline-core.js'
import { generateDigest, listDigests } from './digest-core.js'
import { processSocialQueue, socialStatus } from './social-core.js'
import { authorised } from './server-auth.js'
import { getConfigKey } from './server-config.js'
// Dev र Vercel मा एउटै कोड चल्छ — RSS/LLM/TTS कन्फिग यहाँ दोहोर्याइँदैन।
import rssHandler from './api/rss.js'
import llmHandler from './api/llm.js'
import ttsHandler from './api/tts.js'

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', c => {
      data += c
      if (data.length > 200_000) reject(new Error('body too large'))
    })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

/** Vercel handler लाई Vite/Node middleware मा चलाउने सानो adapter */
function apiProxy(name, handler, withQuery = false) {
  return {
    name: `wn-${name}-proxy`,
    configureServer(server) {
      server.middlewares.use(`/api/${name}`, async (req, res) => {
        const headers = {}
        let status = 200
        let payload = ''
        const out = {
          setHeader(k, v) { headers[k] = v },
          status(code) { status = code; return out },
          json(value) { headers['content-type'] ||= 'application/json'; payload = JSON.stringify(value); return out },
          send(value) { payload = value; return out },
          end(value) { payload = value ?? ''; return out }
        }
        try {
          if (withQuery) req.query = Object.fromEntries(new URL(req.url || '/', 'http://localhost').searchParams)
          req.body = await readBody(req)
          await handler(req, out)
        } catch (e) {
          status = 502
          headers['content-type'] = 'application/json'
          payload = JSON.stringify({ error: String(e.message || e).slice(0, 300) })
        }
        for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
        res.statusCode = status
        res.end(payload)
      })
    }
  }
}

/* ---------------- autonomous pipeline (dev mirror of /api/pipeline) ---------------- */
function pipelineProxy(env) {
  return {
    name: 'wn-pipeline-proxy',
    configureServer(server) {
      server.middlewares.use('/api/pipeline', async (req, res) => {
        res.setHeader('content-type', 'application/json; charset=utf-8')

        if (req.method === 'GET') {
          try { return res.end(JSON.stringify(await pipelineStatus(env))) }
          catch (e) { return res.end(JSON.stringify({ ok: false, serverPipeline: false, error: e.message })) }
        }
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end(JSON.stringify({ error: 'GET, POST only' }))
        }

        const allowed = await authorised(req, env)
        if (!allowed) {
          res.statusCode = 401
          return res.end(JSON.stringify({ error: 'unauthorized' }))
        }

        let body = {}
        try { body = JSON.parse(await readBody(req) || '{}') } catch { /* ignore */ }
        const limit = Math.max(1, Math.min(4, Number(body.limit) || 2))
        const logs = []
        const result = await runPipeline({
          env, limit,
          log: m => { logs.push(m); console.log('[pipeline]', m) }
        })
        res.statusCode = (result.ok || result.published > 0) ? 200 : 502
        return res.end(JSON.stringify({ ...result, logs: logs.slice(-20), at: new Date().toISOString() }))
      })
    }
  }
}

/* ---------------- अडियो बुलेटिन (dev mirror of /api/digest) ---------------- */
function digestProxy(env) {
  return {
    name: 'wn-digest-proxy',
    configureServer(server) {
      server.middlewares.use('/api/digest', async (req, res) => {
        res.setHeader('content-type', 'application/json; charset=utf-8')
        const u = new URL(req.url || '/', 'http://localhost')

        if (req.method === 'GET') {
          try {
            const kind = u.searchParams.get('kind') || null
            const digests = await listDigests({ env, kind, limit: u.searchParams.get('limit') || 12 })
            return res.end(JSON.stringify({ ok: true, digests, kind, at: new Date().toISOString() }))
          } catch (e) {
            return res.end(JSON.stringify({ ok: false, digests: [], error: e.message }))
          }
        }
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end(JSON.stringify({ error: 'GET, POST only' }))
        }
        if (!(await authorised(req, env))) {
          res.statusCode = 401
          return res.end(JSON.stringify({ error: 'unauthorized' }))
        }

        let body = {}
        try { body = JSON.parse(await readBody(req) || '{}') } catch { /* ignore */ }
        // बुलेटिन प्रकार app_config.digest.kinds बाट — dev मा पनि दोहोर्याइँदैन।
        let kind = body.kind
        try {
          const digestCfg = await getConfigKey(env, 'digest')
          if (!digestCfg.kinds?.includes(kind)) kind = digestCfg.kinds?.[0]
        } catch { /* generateDigest ले नै कन्फिग त्रुटि रिपोर्ट गर्छ */ }
        const logs = []
        try {
          const result = await generateDigest({
            env, kind, force: body.force === true,
            log: m => { logs.push(m); console.log('[digest]', m) }
          })
          return res.end(JSON.stringify({ ...result, logs: logs.slice(-12), at: new Date().toISOString() }))
        } catch (e) {
          res.statusCode = 502
          return res.end(JSON.stringify({ ok: false, kind, error: e.message, logs, at: new Date().toISOString() }))
        }
      })
    }
  }
}

/* ---------------- Facebook queue (dev mirror of /api/social) ---------------- */
function socialProxy(env) {
  return {
    name: 'wn-social-proxy',
    configureServer(server) {
      server.middlewares.use('/api/social', async (req, res) => {
        res.setHeader('content-type', 'application/json; charset=utf-8')
        if (!(await authorised(req, env))) {
          res.statusCode = 401
          return res.end(JSON.stringify({ error: 'unauthorized' }))
        }
        if (req.method === 'GET') {
          try {
            return res.end(JSON.stringify({ ok: true, ...(await socialStatus({ env })), at: new Date().toISOString() }))
          } catch (e) {
            return res.end(JSON.stringify({ ok: false, error: e.message }))
          }
        }
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end(JSON.stringify({ error: 'GET, POST only' }))
        }
        let body = {}
        try { body = JSON.parse(await readBody(req) || '{}') } catch { /* ignore */ }
        const logs = []
        try {
          const result = await processSocialQueue({
            env, limit: body.limit || 1, log: m => { logs.push(m); console.log('[social]', m) }
          })
          return res.end(JSON.stringify({ ...result, logs: logs.slice(-12), at: new Date().toISOString() }))
        } catch (e) {
          res.statusCode = 502
          return res.end(JSON.stringify({ ok: false, error: e.message, logs, at: new Date().toISOString() }))
        }
      })
    }
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [
      apiProxy('rss', rssHandler, true),
      apiProxy('llm', llmHandler),
      apiProxy('tts', ttsHandler),
      pipelineProxy(env), digestProxy(env), socialProxy(env)
    ],
    server: { port: 5173, strictPort: false },
    build: { outDir: 'dist', emptyOutDir: true }
  }
})
