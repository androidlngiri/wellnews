/** Admin → एजेन्टसँग सोध्नुहोस् — सबै देखिने पाठ app_config.agentChat.ui बाट। */
import { AGENTS, CONFIG } from './data.js'
import { supabase, hasSupabase } from './supabase.js'

const state = { agentId: '', messages: [] }

const nested = (obj, key) => String(key || '').split('.').reduce(
  (v, k) => (v && typeof v === 'object') ? v[k] : undefined, obj
)
const ui = key => {
  const v = nested(CONFIG.agentChat?.ui, key)
  return typeof v === 'string' || typeof v === 'number' ? String(v) : ''
}
const list = key => {
  const v = nested(CONFIG.agentChat?.ui, key)
  return Array.isArray(v) ? v.map(String).filter(Boolean) : []
}
const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

async function authHeaders() {
  if (!hasSupabase) return { 'content-type': 'application/json' }
  const { data } = await supabase.auth.getSession()
  const token = data?.session?.access_token || ''
  return {
    'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {})
  }
}

function agentById(id) {
  return AGENTS.find(a => String(a.id) === String(id)) || null
}

function selectedAgent() {
  return agentById(state.agentId) || AGENTS[0] || null
}

function messagesHtml() {
  if (!state.messages.length) return `<div class="agent-chat-empty">${esc(ui('empty'))}</div>`
  return state.messages.map(m => {
    const isUser = m.role === 'user'
    const who = isUser ? ui('you') : (m.name || ui('agent'))
    const meta = !isUser && m.model ? `<div class="agent-chat-meta">${esc(ui('model'))}: ${esc(m.model)}</div>` : ''
    return `<div class="agent-chat-msg ${isUser ? 'user' : 'agent'}">
      <div class="agent-chat-role">${esc(who)}</div>
      <div class="agent-chat-text">${esc(m.text)}</div>
      ${meta}
    </div>`
  }).join('')
}

function renderMessages() {
  const log = document.getElementById('agentChatLog')
  if (log) log.innerHTML = messagesHtml()
  const logCard = document.getElementById('agentChatAnswerCard')
  if (logCard) logCard.scrollTop = logCard.scrollHeight
}

export function renderAgentChatView() {
  if (!AGENTS.length) {
    return `<div class="card"><div class="card-h"><h2>${esc(ui('title'))}</h2></div>
      <p class="agent-chat-note">${esc(ui('noAgents'))}</p></div>`
  }

  if (!agentById(state.agentId)) state.agentId = String(AGENTS[0].id)
  const agent = selectedAgent()
  const options = AGENTS.map(a =>
    `<option value="${esc(a.id)}"${String(a.id) === String(agent?.id) ? ' selected' : ''}>${esc(a.name)} — ${esc(a.role)}</option>`
  ).join('')
  const suggestions = list('suggestions').map(text =>
    `<button type="button" class="btn agent-chat-suggestion" data-question="${esc(text)}">${esc(text)}</button>`
  ).join('')

  return `<div class="stack agent-chat">
    <div class="card">
      <div class="card-h"><h2>${esc(ui('title'))}</h2></div>
      <p class="agent-chat-note">${esc(ui('subtitle'))}</p>
      <label class="agent-chat-label" for="agentChatAgent">${esc(ui('agentLabel'))}</label>
      <select id="agentChatAgent" class="agent-chat-select">${options}</select>
      <label class="agent-chat-label" for="agentChatQuestion">${esc(ui('questionLabel'))}</label>
      <textarea id="agentChatQuestion" class="agent-chat-input" maxlength="1200" placeholder="${esc(ui('placeholder'))}"></textarea>
      ${suggestions ? `<div class="chips agent-chat-suggestions">${suggestions}</div>` : ''}
      <div class="agent-chat-actions">
        <button class="btn primary" id="agentChatSend">${esc(ui('send'))}</button>
        <span class="agent-chat-hint">${esc(ui('contextNote'))}</span>
      </div>
    </div>
    <div class="card" id="agentChatAnswerCard">
      <div class="card-h"><h2>${esc(ui('answerLabel'))}</h2></div>
      <div class="agent-chat-log" id="agentChatLog">${messagesHtml()}</div>
    </div>
  </div>`
}

export function mountAgentChatView() {
  const select = document.getElementById('agentChatAgent')
  const input = document.getElementById('agentChatQuestion')
  const send = document.getElementById('agentChatSend')
  if (!select || !input || !send) return

  select.addEventListener('change', () => {
    state.agentId = select.value
    state.messages = []
    renderMessages()
  })

  document.querySelectorAll('.agent-chat-suggestion').forEach(btn => {
    btn.addEventListener('click', () => {
      input.value = btn.dataset.question || ''
      input.focus()
    })
  })

  async function ask() {
    const question = input.value.trim()
    const agent = selectedAgent()
    if (!question || !agent || send.disabled) return
    state.messages.push({ role: 'user', text: question })
    input.value = ''
    renderMessages()
    send.disabled = true
    send.textContent = ui('sending')
    try {
      const r = await fetch('/api/agents-chat', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({ agentId: agent.id, question })
      })
      const data = await r.json().catch(() => ({}))
      if (!r.ok || !data.ok || typeof data.answer !== 'string' || !data.answer.trim()) {
        throw new Error(data.error || String(r.status))
      }
      state.messages.push({
        role: 'agent',
        text: data.answer,
        name: agent.name,
        model: data.model || ''
      })
    } catch {
      state.messages.push({ role: 'agent', text: ui('error'), name: agent.name })
    } finally {
      send.disabled = false
      send.textContent = ui('send')
      renderMessages()
      input.focus()
    }
  }

  send.addEventListener('click', ask)
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      ask()
    }
  })
}
