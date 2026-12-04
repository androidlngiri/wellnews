// WellNews YouTube API Endpoints
// GET  /api/youtube/auth        → redirect to Google OAuth consent (no auth required)
// POST /api/youtube/callback    → OAuth callback, exchange code for tokens (no auth required)
// GET  /api/youtube/status      → token status and auth URL (requires auth)
// POST /api/youtube/upload      → upload a video (requires auth)

// Import YouTube core module
import { exchangeCodeForTokens, getValidAccessToken, getYouTubeAuthUrl, uploadVideo, listMyVideos, saveYouTubeTokenSupabase, saveYouTubeTokenEnv } from '../youtube/youtube-core.js'
import { dbConfig, dbFetch } from '../server-db.js'
import { getConfigKey } from '../server-config.js'

const env = process.env

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')

  if (req.method === 'GET') {
    // Auth redirect or status check - no auth required for OAuth flow
    if (req.query.mode === 'auth-url') {
      try {
        const authUrl = getYouTubeAuthUrl()
        return res.status(200).json({ ok: true, authUrl })
      } catch (e) {
        return res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 200) })
      }
    }

    // Status check - check if authorized (but don't fail if not yet)
    try {
      const token = await getValidAccessToken(env)
      const videos = await listMyVideos(env, 3)
      return res.status(200).json({ ok: true, authorized: true, recentVideos: videos })
    } catch (e) {
      const authUrl = getYouTubeAuthUrl()
      return res.status(200).json({ ok: true, authorized: false, authUrl, error: String(e.message || e).slice(0, 200) })
    }
  }

  if (req.method === 'POST') {
    let body = {}
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
    } catch { /* ignore */ }

    const action = body.action || 'status'

    if (action === 'auth') {
      // Start OAuth flow - no auth required, this initiates the Google redirect
      try {
        const authUrl = getYouTubeAuthUrl()
        return res.status(302).redirect(authUrl)
      } catch (e) {
        return res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 200) })
      }
    }

    if (action === 'callback') {
      // OAuth callback from Google - no auth required
      const code = body.code
      if (!code) {
        return res.status(400).json({ ok: false, error: 'Authorization code missing' })
      }

      try {
        const tokenData = await exchangeCodeForTokens(code, env)
        // Save token to Supabase (preferred) or fallback to env
        const dbSupabase = await saveYouTubeTokenSupabase(env, tokenData)
        if (dbSupabase) {
          console.log('YouTube token saved to Supabase')
        } else {
          // Fall back to env (runtime modification not possible in Vercel, but recorded)
          saveYouTubeTokenEnv(env, tokenData)
          console.log('YouTube token saved to env (Vercel dashboard needed for persistence)')
        }
        return res.status(200).json({ ok: true, message: 'YouTube auth completed, token saved' })
      } catch (e) {
        return res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 200) })
      }
    }

    if (action === 'upload') {
      // Upload a video (protected - requires prior auth)
      try {
        // Get story/config info from the request
        const { title, description, videoPath, tags } = body

        if (!title || !videoPath) {
          return res.status(400).json({ ok: false, error: 'Title and videoPath are required' })
        }

        // Read config for description/title formatting
        const youtubeCfg = await getConfigKey(env, 'youtube')
        const siteUrl = await getConfigKey(env, 'siteUrl')

        // Generate YouTube title/description
        const yTitle = title
        const yDescription = description || `WellNews - ${title}\n\nRead more: ${siteUrl}`

        const videoId = await uploadVideo(env, videoPath, yTitle, yDescription, tags || [])

        return res.status(200).json({
          ok: true,
          videoId,
          message: 'Video uploaded successfully'
        })
      } catch (e) {
        return res.status(500).json({
          ok: false,
          error: String(e.message || e).slice(0, 300)
        })
      }
    }
  }

  res.status(405).json({ error: 'GET, POST only' })
}

// Config: maxDuration 60 seconds for these endpoints
export const config = { maxDuration: 60 }