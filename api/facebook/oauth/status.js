// WellNews — सर्भर-मात्र Facebook OAuth जडान स्थिति (टोकन कहिल्यै फिर्ता गर्दैन)
import { authorised } from '../../../server-auth.js'
import { oauthSettings, readTokenRecord, graphRequest } from '../../../server-facebook-oauth.js'

export default async function handler(req, res) {
  res.setHeader('content-type', 'application/json; charset=utf-8')
  const env = process.env
  if (!(await authorised(req, env))) return res.status(401).json({ ok: false, error: 'unauthorised' })
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'GET मात्र' })
  try {
    const settings = await oauthSettings(env)
    const record = await readTokenRecord(env)
    const granted = Array.isArray(record?.grantedScopes) ? record.grantedScopes : []
    const required = settings.scopes

    // ?details=1 → पेजको सार्वजनिक देखिने स्थिति (search/visibility निदानका लागि)
    let pageDetails = null
    if (req.query?.details === '1' && record?.pageToken) {
      try {
        pageDetails = await graphRequest(
          `${record.pageId}?fields=id,name,username,link,is_published,verification_status,followers_count,fan_count,category,country_code,about,description,website,emails,phone`,
          record.pageToken
        )
      } catch (e) {
        pageDetails = { error: String(e.message || e).slice(0, 200) }
      }
    }

    return res.status(200).json({
      ok: true,
      connected: Boolean(record?.pageToken),
      page: record ? {
        id: record.pageId || null,
        name: record.pageName || null,
        category: record.pageCategory || null
      } : null,
      account: record ? { id: record.userId || null, name: record.userName || null } : null,
      requiredScopes: required,
      grantedScopes: granted,
      missingScopes: required.filter(s => !granted.includes(s)),
      expiresAt: record?.expiresAt || null,
      source: record?.source || null,
      updatedAt: record?.updatedAt || null,
      pageDetails
    })
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e.message || e).slice(0, 240) })
  }
}
