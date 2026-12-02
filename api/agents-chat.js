// WellNews — एडमिनले कुनै एजेन्टलाई तिनको कामबारे सोध्ने protected endpoint
// सन्दर्भ वास्तविक agents/stories/activity_feed डेटाबाट बन्छ; prompt app_config.agentChat बाट आउँछ।
import { authorised } from '../server-auth.js'
import { dbConfig, dbFetch } from '../server-db.js'
import { getConfigKey, required, withNepaliStyle } from '../server-config.js'
import { callLlm } from '../llm-core.js'

const MAX_QUESTION = 1200

function json(res, status, body) {
  res.status(status).setHeader('content-type', 'application/json; charset=utf-8')
  return res.end(JSON.stringify(body))
}

function stageLabel(stages, stage) {
  const list = Array.isArray(stages) ? stages : []
  return list[Number(stage)] || String(stage ?? '')
}

/** app_config.agentChat.fallback का नमुनाबाट वास्तविक डेटाको उत्तर */
function dataAnswer(cfg, context) {
  const t = cfg.fallback || {}
  const fill = (tpl, vars) => String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '')
  const { agent, assigned_stories: stories, recent_activity: activity } = context
  const lines = []

  if (t.intro) lines.push(fill(t.intro, { name: agent.name, role: agent.role }))
  if (t.department && agent.department) lines.push(fill(t.department, { department: agent.department }))

  if (agent.current_task && t.task) lines.push(fill(t.task, { task: agent.current_task }))
  else if (t.noTask) lines.push(t.noTask)

  if (stories?.length) {
    const titles = stories.slice(0, 5).map(s => s.title).join('; ')
    lines.push(fill(t.stories, { count: String(stories.length), titles }))
  } else if (t.noStories) {
    lines.push(t.noStories)
  }

  if (activity?.length) {
    lines.push(fill(t.activity, { text: activity[0].text }))
  } else if (t.noActivity) {
    lines.push(t.noActivity)
  }

  return lines.filter(Boolean).join(' ')
}

export default async function handler(req, res) {
  const env = process.env
  if (req.method !== 'POST') return json(res, 405, { ok: false, error: 'POST only' })
  if (!(await authorised(req, env))) return json(res, 401, { ok: false, error: 'unauthorised' })

  let body = {}
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})
  } catch {
    return json(res, 400, { ok: false, error: 'bad json' })
  }

  const agentId = String(body.agentId || '').trim()
  const question = String(body.question || '').trim()
  if (!agentId) return json(res, 400, { ok: false, error: 'agentId required' })
  if (!question || question.length > MAX_QUESTION) {
    return json(res, 400, { ok: false, error: 'question required' })
  }

  try {
    const cfg = await getConfigKey(env, 'agentChat')
    const style = await getConfigKey(env, 'nepaliNewsStyle').catch(() => '')
    const system = withNepaliStyle({ nepaliNewsStyle: style }, String(required(cfg, 'system')))
    const template = String(required(cfg, 'prompt'))
    const db = dbConfig(env)
    const stages = await getConfigKey(env, 'stages').catch(() => [])

    const [agents, departments, stories, activity] = await Promise.all([
      dbFetch(db, 'agents', {
        query: '?select=id,name,role,dept,tier,model,auto_level,status,task,charter,tools,kpi_label,kpi_value&limit=200'
      }),
      dbFetch(db, 'departments', { query: '?select=id,name,mission&limit=100' }),
      dbFetch(db, 'stories', {
        query: `?select=id,title,beat,stage,priority,words,source,url,published_at,created_at&agent_id=eq.${encodeURIComponent(agentId)}&order=created_at.desc&limit=12`
      }),
      dbFetch(db, 'activity_feed', {
        query: `?select=text,tag,created_at&agent_id=eq.${encodeURIComponent(agentId)}&order=created_at.desc&limit=12`
      })
    ])

    const agent = (agents || []).find(a => String(a.id) === agentId)
    if (!agent) return json(res, 404, { ok: false, error: 'agent not found' })

    const dept = (departments || []).find(d => String(d.id) === String(agent.dept))
    const team = (agents || []).map(a => {
      const d = (departments || []).find(x => String(x.id) === String(a.dept))
      return {
        name: a.name,
        role: a.role,
        department: d?.name || '',
        current_task: a.task || '',
        status: a.status || ''
      }
    })

    const context = {
      now: new Date().toISOString(),
      agent: {
        name: agent.name,
        role: agent.role,
        department: dept?.name || '',
        department_mission: dept?.mission || '',
        status: agent.status || '',
        current_task: agent.task || '',
        charter: agent.charter || '',
        tools: Array.isArray(agent.tools) ? agent.tools : [],
        kpi: { label: agent.kpi_label || '', value: agent.kpi_value || '' },
        model: agent.model || '',
        autonomy_level: agent.auto_level ?? null
      },
      team,
      assigned_stories: (stories || []).map(s => ({
        title: s.title,
        beat: s.beat,
        stage: stageLabel(stages, s.stage),
        priority: s.priority,
        words: s.words,
        source: s.source,
        published_at: s.published_at,
        created_at: s.created_at
      })),
      recent_activity: (activity || []).map(a => ({
        text: a.text,
        tag: a.tag,
        created_at: a.created_at
      }))
    }

    const prompt = template
      .replace(/\{context\}/g, JSON.stringify(context, null, 2))
      .replace(/\{question\}/g, question)

    const temperature = Number(cfg.temperature)
    const maxTokens = Number(cfg.maxTokens)
    let out
    try {
      out = await callLlm({
        system,
        prompt,
        ...(Number.isFinite(temperature) ? { temperature } : {}),
        ...(Number.isFinite(maxTokens) ? { maxTokens } : {})
      }, env)
    } catch {
      // LLM उपलब्ध नभए पनि वास्तविक डेटाबाट तथ्यपूर्ण उत्तर दिन्छ (कुनै जाली पाठ होइन)
      out = { text: dataAnswer(cfg, context), provider: 'data', model: null }
    }

    return json(res, 200, {
      ok: true,
      answer: out.text,
      provider: out.provider,
      model: out.model || '',
      at: new Date().toISOString()
    })
  } catch (e) {
    return json(res, 502, {
      ok: false,
      error: String(e.message || e).slice(0, 300)
    })
  }
}

export const config = { maxDuration: 60 }
