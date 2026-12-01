/* Newsroom dashboard app — all UI copy and colors come from app_config */

import { DEPTS, AGENTS, STAGES, STORIES, FEED, DESKS, REVENUE, TREND, BOARD, BREAKING, EXPENSES, FRONT, CONFIG, byId, deptById, CHARTS, advanceStory, bus, loadData } from './data.js'
import { mountNewsPanel } from './newsPanel.js'
import { generateDraft } from './llm.js'
import { togglePilot, pilotTick, pilotState, clearPilotLog, initPilot } from './autopilot.js'
import { renderPublishView, mountPublishView } from './publish.js'
import { renderFacebookView, mountFacebookView } from './facebook.js'
import { renderAgentChatView, mountAgentChatView } from './agentChat.js'
import { getUser, hasSupabase, initAuthUI } from './auth.js'
import { supabase } from './supabase.js'
import { nepaliDigits, nepaliDateFull, nepaliDateShort, nepaliClock } from './nepali-date.js'

let currentView = 'overview'
let rosterFilter = 'all'
let rosterQuery = ''
let activityTimer = null
let feedCursor = 0
let adminStarted = false

/* ---------- config helpers ---------- */
const nested = (obj, key) => String(key || '').split('.').reduce(
  (v, k) => (v && typeof v === 'object') ? v[k] : undefined,
  obj
)
const asText = v => (typeof v === 'string' || typeof v === 'number') ? String(v) : ''
const adminText = key => asText(nested(CONFIG.admin, key))
const siteText = key => asText(nested(CONFIG.site, key))
const financeText = key => asText(nested(CONFIG.finance?.labels, key))
const chartText = key => asText(nested(CONFIG.charts?.labels, key))

function configText(key) {
  const cut = String(key || '').indexOf('.')
  if (cut < 0) return ''
  const root = key.slice(0, cut)
  const rest = key.slice(cut + 1)
  if (root === 'admin') return adminText(rest)
  if (root === 'site') return siteText(rest)
  if (root === 'finance') return asText(nested(CONFIG.finance, rest))
  if (root === 'charts') return asText(nested(CONFIG.charts, rest))
  return ''
}

function adminColor(key, cssVar) {
  return asText(nested(CONFIG.admin?.colors, key)) || `var(${cssVar})`
}

function applyConfigColors() {
  const map = {
    accent: 'crimson', gold: 'gold', teal: 'teal', blue: 'blue',
    violet: 'violet', slate: 'slate', rose: 'rose', green: 'green'
  }
  for (const [key, cssVar] of Object.entries(map)) {
    const value = asText(nested(CONFIG.admin?.colors, key))
    if (value) document.documentElement.style.setProperty(`--${cssVar}`, value)
  }
}

function setDocumentTitle() {
  const brand = siteText('brandLatin') || siteText('brand')
  const isAdmin = window.location.pathname.startsWith('/admin')
  const suffix = isAdmin ? adminText('documentTitle') : siteText('documentTitle')
  document.title = [brand, suffix].filter(Boolean).join(' — ')
}

function applyConfigText(root = document) {
  root.querySelectorAll('[data-config]').forEach(el => {
    el.textContent = configText(el.dataset.config)
  })
  root.querySelectorAll('[data-config-placeholder]').forEach(el => {
    el.placeholder = configText(el.dataset.configPlaceholder)
  })

  const brand = siteText('brandLatin') || siteText('brand')
  const eyebrow = document.getElementById('eyebrow')
  if (eyebrow) eyebrow.textContent = [brand, adminText('eyebrow')].filter(Boolean).join(' ')
  const mark = document.getElementById('brandMark')
  if (mark) mark.textContent = Array.from(brand)[0] || ''

  const credit = adminText('front.photoCredit')
  const creditValue = credit ? `${credit} : ${brand}` : ''
  document.documentElement.style.setProperty('--photo-credit', `"${creditValue.replace(/"/g, '\\"')}"`)
  setDocumentTitle()
}

/* Title is also set on the public route, where initApp() is not called. */
let titleChecks = 0
const titlePoll = setInterval(() => {
  titleChecks += 1
  if (CONFIG.site || CONFIG.admin || titleChecks >= 100) {
    setDocumentTitle()
    clearInterval(titlePoll)
  }
}, 100)

/* ---------- utils ---------- */
const fmtNum = n => nepaliDigits(Number(n || 0).toLocaleString('en-US'))
const currency = () => asText(CONFIG.finance?.currency)
const money = n => [currency(), fmtNum(n)].filter(Boolean).join(' ')

function toast(title, msg, accent = adminColor('accent', '--crimson')) {
  const toasts = document.getElementById('toasts')
  const el = document.createElement('div')
  el.className = 'toast'
  el.style.borderLeftColor = accent
  el.innerHTML = `<b>${esc(title)}</b>${msg}`
  toasts.appendChild(el)
  setTimeout(() => el.remove(), 5000)
}

function openDrawer(html) {
  const drBody = document.getElementById('drBody')
  const scrim = document.getElementById('scrim')
  const drawer = document.getElementById('drawer')
  drBody.innerHTML = html
  scrim.classList.add('on')
  drawer.classList.add('open')
}
function closeDrawer() {
  const scrim = document.getElementById('scrim')
  const drawer = document.getElementById('drawer')
  scrim.classList.remove('on')
  drawer.classList.remove('open')
}

function agentAvatar(a) {
  const initials = a.name.split(' ').map(w => w[0]).slice(0, 2).join('')
  return `<div class="av" style="--c:${deptById[a.dept]?.color || adminColor('slate', '--slate')};width:28px;height:28px;border-radius:8px;font-size:10px">${initials}</div>`
}

function statusDot(st) {
  const map = { work: 'st-work', field: 'st-field', edit: 'st-edit', meet: 'st-meet', rest: 'st-rest' }
  return `<span class="st ${map[st] || ''}"></span>`
}

function agentCard(a, mode = 'grid') {
  const c = deptById[a.dept]?.color || adminColor('slate', '--slate')
  const av = `<div class="av" style="--c:${c}">${a.name.split(' ').map(w => w[0]).slice(0, 2).join('')}</div>`
  const task = a.task || adminText('agent.noTask')
  const auto = [1, 2, 3].map(i => `<i${a.auto >= i ? ' class="on"' : ''} style="--c:${c}"></i>`).join('')
  const salaryLabel = adminText('agent.salary')
  const salary = [salaryLabel, money(a.salary)].filter(Boolean).join(': ')
  if (mode === 'list') {
    return `<div class="agent" data-id="${a.id}" style="--c:${c}">
      <div class="agent-top">
        ${av}
        <div class="who"><h3>${esc(a.name)}</h3><p>${esc(a.role)}</p></div>
        ${statusDot(a.st)}
      </div>
      <div class="agent-task">${esc(task)}</div>
      <div class="agent-foot">
        <span class="mono">${esc(salary)}</span>
        <div class="auto">${auto}</div>
      </div>
    </div>`
  }
  return `<div class="agent" data-id="${a.id}" style="--c:${c}">
    <div class="agent-top">
      ${av}
      <div class="who"><h3>${esc(a.name)}</h3><p>${esc(a.role)}</p></div>
      ${statusDot(a.st)}
    </div>
    <div class="agent-task">${esc(task)}</div>
    <div class="agent-foot">
      <span class="mono">${esc(salary)}</span>
      <div class="auto">${auto}</div>
    </div>
  </div>`
}

function renderAgentDrawer(a) {
  const d = deptById[a.dept]
  const c = d?.color || adminColor('slate', '--slate')
  const av = `<div class="av" style="--c:${c};width:52px;height:52px;border-radius:14px;font-size:17px">${a.name.split(' ').map(w => w[0]).slice(0, 2).join('')}</div>`
  const sub = a.to ? (byId[a.to]?.name || '') : adminText('agent.noManager')
  const tools = (a.tools || []).map(t => `<span class="chip" style="color:${c};border-color:currentColor;background:transparent">${esc(t)}</span>`).join(' ')
  const auto = [1, 2, 3].map(i => `<i${a.auto >= i ? ' class="on"' : ''} style="--c:${c}"></i>`).join('')
  const levels = nested(CONFIG.admin, 'agent.levels')
  const level = Array.isArray(levels) ? asText(levels[a.auto - 1]) : ''
  return `
    <div class="dr-top">
      ${av}
      <div>
        <h2>${esc(a.name)}</h2>
        <p>${esc(a.role)} · ${esc(d?.name || '')}</p>
      </div>
    </div>
    <div class="dr-sec">
      <h4>${adminText('agent.charter')}</h4>
      <p>${esc(a.charter)}</p>
    </div>
    <div class="dr-sec">
      <h4>${adminText('agent.currentTask')}</h4>
      <p>${esc(a.task)}</p>
    </div>
    <div class="dr-sec">
      <h4>${adminText('agent.reportsTo')}</h4>
      <p>${esc(sub)}</p>
    </div>
    <div class="dr-sec">
      <h4>${adminText('agent.tools')}</h4>
      <div class="chips">${tools}</div>
    </div>
    <div class="dr-sec">
      <h4>${adminText('agent.kpi')}</h4>
      <div class="kv"><span>${esc(a.kpi?.l || adminText('agent.kpi'))}</span><b>${esc(a.kpi?.v || '')}</b></div>
    </div>
    <div class="dr-sec">
      <h4>${adminText('agent.autonomy')}</h4>
      <div class="auto" style="gap:4px">${auto}</div>
      <p style="font-size:10px;color:var(--dim-2);margin-top:4px">${esc(level)}</p>
    </div>
    <div class="dr-sec">
      <h4>${adminText('agent.salary')}</h4>
      <p>${esc(money(a.salary))} ${esc(adminText('agent.perMonth'))}</p>
    </div>
    <div class="dr-sec">
      <h4>${adminText('agent.model')}</h4>
      <p>${esc(a.model)}</p>
    </div>
  `
}

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function openStoryDrawer(s) {
  const a = byId[s.a]
  const d = deptById[a?.dept]
  const c = d?.color || adminColor('slate', '--slate')
  const initials = (a?.name ? Array.from(a.name).slice(0, 2).join('') : '')

  openDrawer(`
    <div class="dr-top">
      <div class="av" style="--c:${c};width:44px;height:44px;border-radius:12px;font-size:14px">${esc(initials)}</div>
      <div><h2 style="font-size:16px">${esc(s.t)}</h2><p>${esc(s.b)} · ${esc(a?.name || '')}</p></div>
    </div>
    <div class="dr-sec">
      <div class="kv"><span>${adminText('agent.stage')}</span><b id="kvStage">${esc(STAGES[s.st] || '')}</b></div>
      <div class="kv"><span>${adminText('agent.words')}</span><b id="kvWords">${s.w ? fmtNum(s.w) : ''}</b></div>
      ${s.src ? `<div class="kv"><span>${adminText('agent.source')}</span><b>${esc(s.src)}</b></div>` : ''}
    </div>
    <div class="dr-sec">
      <h4>${adminText('agent.draft')}</h4>
      <div class="draft-box" id="draftBox">${s.body ? esc(s.body) : `<span class="draft-empty">${adminText('agent.noDraft')}</span>`}</div>
    </div>
    <div class="dr-actions">
      <button class="btn primary" id="btnWrite">${s.body ? adminText('agent.rewrite') : adminText('agent.write')}</button>
      <button class="btn" id="btnAdvance" ${s.st >= 5 ? 'disabled' : ''}>${adminText('agent.nextStage')}</button>
      ${s.url ? `<a class="btn" href="${esc(s.url)}" target="_blank" rel="noopener">${adminText('agent.source')}</a>` : ''}
    </div>
    <div class="dr-note" id="draftNote"></div>
  `)

  const box = document.getElementById('draftBox')
  const note = document.getElementById('draftNote')
  const writeBtn = document.getElementById('btnWrite')

  writeBtn.addEventListener('click', async () => {
    writeBtn.disabled = true
    writeBtn.textContent = adminText('agent.writing')
    note.textContent = ''
    note.className = 'dr-note'

    try {
      const defaultAgent = asText(nested(CONFIG, 'prompts.write.defaultAgent'))
      const { text, demo, provider, model, error } = await generateDraft(s, a?.name || defaultAgent)
      const words = text.split(/\s+/).filter(Boolean).length

      s.body = text
      s.w = words
      if (s.st < 3) s.st = 3

      box.textContent = text
      document.getElementById('kvStage').textContent = STAGES[s.st] || ''
      document.getElementById('kvWords').textContent = fmtNum(words)
      note.textContent = demo
        ? `${adminText('agent.demoDraft')}${error ? ` (${error})` : ''}`
        : `${adminText('agent.writtenPrefix')}${provider}${model ? ' · ' + model : ''} ${adminText('agent.writtenBy')}`
      note.className = 'dr-note ' + (demo ? 'warn' : 'ok')

      writeBtn.textContent = adminText('agent.rewrite')
      writeBtn.disabled = false

      if (currentView === 'pipeline') fillPipelineBoard()
      bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'drafted', story: s } }))
    } catch (e) {
      note.textContent = `${adminText('agent.error')} ${e.message}`
      note.className = 'dr-note bad'
      writeBtn.disabled = false
      writeBtn.textContent = adminText('agent.retry')
    }
  })

  document.getElementById('btnAdvance').addEventListener('click', () => {
    const next = advanceStory(s.id)
    if (next) {
      openStoryDrawer(next)
      if (currentView === 'pipeline') fillPipelineBoard()
    }
  })
}

/* ---------- views ---------- */
function renderOverview() {
  const totalAgents = AGENTS.length
  const onField = AGENTS.filter(a => a.st === 'field').length
  const editing = AGENTS.filter(a => a.st === 'edit').length
  const inMeet = AGENTS.filter(a => a.st === 'meet').length
  const published = STORIES.filter(s => s.st === 5).length
  const inPipeline = STORIES.filter(s => s.st > 0 && s.st < 5).length
  const viewsTarget = Number(CONFIG.charts?.target || 0)
  const viewsDelta = viewsTarget
    ? [chartText('target'), fmtNum(viewsTarget)].filter(Boolean).join(' ')
    : chartText('realtime')

  return `
    <div class="kpis">
      <div class="kpi" style="--k:${adminColor('kpi.active', '--crimson')}"><div class="lbl">${adminText('kpi.activeAgents')}</div><div class="val">${nepaliDigits(totalAgents)}<small>${adminText('kpi.total')}</small></div><div class="delta">${adminText('kpi.realtime')}</div></div>
      <div class="kpi" style="--k:${adminColor('kpi.field', '--gold')}"><div class="lbl">${adminText('kpi.onField')}</div><div class="val">${nepaliDigits(onField)}<small>${adminText('kpi.reporting')}</small></div><div class="delta">${adminText('kpi.liveUpdate')}</div></div>
      <div class="kpi" style="--k:${adminColor('kpi.editing', '--teal')}"><div class="lbl">${adminText('kpi.editing')}</div><div class="val">${nepaliDigits(editing)}<small>${adminText('kpi.draft')}</small></div><div class="delta">${nepaliDigits(published)} ${adminText('kpi.published')}</div></div>
      <div class="kpi" style="--k:${adminColor('kpi.meeting', '--blue')}"><div class="lbl">${adminText('kpi.inMeeting')}</div><div class="val">${nepaliDigits(inMeet)}<small>${adminText('kpi.coordination')}</small></div><div class="delta">${nepaliDigits(inPipeline)} ${adminText('kpi.inPipeline')}</div></div>
      <div class="kpi" style="--k:${adminColor('kpi.views', '--violet')}"><div class="lbl">${adminText('kpi.todayViews')}</div><div class="val">${fmtNum(CHARTS.views)}<small>${adminText('kpi.unique')} ${fmtNum(CHARTS.unique)}</small></div><div class="delta">${viewsDelta}</div></div>
    </div>
    <div class="server-status" id="serverStatus">
      <span class="ss-dot"></span>
      <b>${adminText('server.title')}</b>
      <span class="ss-msg">${adminText('server.checking')}</span>
      <button class="ss-run" id="ssRun" title="${esc(adminText('server.runTitle'))}">${adminText('server.runOnce')}</button>
    </div>
    <div class="grid2">
      <div class="card front" id="frontPage"></div>
      <div>
        <div class="card brief" style="flex:1;min-height:340px">
          <div class="card-h"><h2>${adminText('cards.boardBriefing')}</h2></div>
          <div class="brief" id="boardFeed"></div>
        </div>
      </div>
    </div>
    <div class="grid3" style="margin-top:13px">
      <div class="card">
        <div class="card-h"><h2>${adminText('cards.breaking')}</h2></div>
        <div class="feed" id="breakingFeed"></div>
      </div>
      <div class="card">
        <div class="card-h"><h2>${adminText('cards.liveFeed')}</h2></div>
        <div class="feed" id="liveFeed"></div>
      </div>
      <div class="card">
        <div class="card-h"><h2>${adminText('cards.deskProgress')}</h2></div>
        <div id="deskMini"></div>
      </div>
    </div>
  `
}

function renderOrg() {
  const exec = AGENTS.filter(a => a.dept === 'exec')
  const ceo = exec.find(a => a.tier === 0)
  if (!ceo) return ''
  const otherExec = exec.filter(a => a.tier > 0)
  let html = `
    <div class="ceo-wrap">
      <div class="lvl-label">${adminText('org.executiveLeadership')}</div>
      <div class="ceo-card" data-id="${ceo.id}" style="--c:${adminColor('accent', '--crimson')}">
        <div class="av" style="--c:${adminColor('accent', '--crimson')}">${esc(Array.from(ceo.name).slice(0, 2).join(''))}</div>
        <div><b>${esc(ceo.name)}</b><small>${esc(ceo.role)}</small></div>
      </div>
    </div>
    <div class="depts">
  `
  DEPTS.filter(d => d.id !== 'exec').forEach(d => {
    const head = AGENTS.find(a => a.dept === d.id && a.tier === 1)
    const members = AGENTS.filter(a => a.dept === d.id && a.tier > 1)
    html += `
      <div class="dept" style="--c:${d.color}">
        <div class="dept-h"><b>${esc(d.name)}</b><span class="n">${nepaliDigits(members.length + 1)} ${adminText('org.members')}</span></div>
        ${head ? `<div class="person head" data-id="${head.id}" style="--c:${d.color}">${agentAvatar(head)}<div class="who"><div class="nm">${esc(head.name)}</div><div class="rl">${esc(head.role)}</div></div></div>` : ''}
        ${members.map(m => `<div class="person" data-id="${m.id}" style="--c:${d.color}">${agentAvatar(m)}<div class="who"><div class="nm">${esc(m.name)}</div><div class="rl">${esc(m.role)}</div></div></div>`).join('')}
      </div>
    `
  })
  html += '</div>'
  return html
}

function renderRoster() {
  const filtered = AGENTS.filter(a => {
    if (rosterFilter !== 'all' && a.dept !== rosterFilter) return false
    if (rosterQuery && !a.name.toLowerCase().includes(rosterQuery.toLowerCase()) && !a.role.toLowerCase().includes(rosterQuery.toLowerCase())) return false
    return true
  })
  return `
    <div class="toolbar">
      <button class="fbtn${rosterFilter === 'all' ? ' on' : ''}" data-f="all">${adminText('roster.all')}</button>
      ${DEPTS.map(d => `<button class="fbtn${rosterFilter === d.id ? ' on' : ''}" data-f="${d.id}">${esc(d.name)}</button>`).join('')}
      <input class="search" id="rosterSearch" placeholder="${esc(adminText('roster.search'))}" value="${esc(rosterQuery)}">
    </div>
    <div class="roster" id="rosterGrid">${filtered.map(agentCard).join('')}</div>
  `
}

function pilotStatusText(p) {
  const remaining = `${nepaliDigits(p.remaining)}${adminText('pilot.storiesLeft')}`
  if (!p.running) return `${adminText('pilot.stopped')}${remaining}`
  if (p.busy) return adminText('pilot.busy')
  return `${adminText('pilot.active')}${remaining}`
}

function renderPipeline() {
  const p = pilotState()
  return `
    <div class="pilot-bar">
      <div class="pilot-left">
        <button class="btn ${p.running ? 'primary' : ''}" id="pilotToggle">${p.running ? adminText('pilot.stop') : adminText('pilot.start')}</button>
        <button class="btn" id="pilotOnce" ${p.busy ? 'disabled' : ''}>${adminText('pilot.once')}</button>
        <button class="btn" id="pilotClear">${adminText('pilot.clear')}</button>
        <span class="pilot-status" id="pilotStatus">${pilotStatusText(p)}</span>
      </div>
      <div class="pilot-log" id="pilotLog">
        ${p.log.length ? p.log.map(e => `<div class="pilot-log-row"><span class="t">${esc(e.time)}</span><b>${esc(e.title).slice(0, 46)}</b><span class="a">${esc(e.action)}</span></div>`).join('') : `<div class="pilot-log-empty">${adminText('pilot.emptyLog')}</div>`}
      </div>
    </div>
    <div class="board-wrap">
      <div class="board" id="board"></div>
    </div>
  `
}

function deskCard(d) {
  const pct = d.target ? Math.round((d.done / d.target) * 100) : 0
  return `<div class="desk" style="--c:${d.color || adminColor('slate', '--slate')}">
    <div class="desk-top"><span class="d"></span><b>${esc(d.name)}</b><span class="pct">${nepaliDigits(d.done)}/${nepaliDigits(d.target)}</span></div>
    <div class="prog"><i style="width:${pct}%"></i></div>
    <div class="sub"><span>${adminText('desks.head')}: ${esc(d.head)}</span><span>${nepaliDigits(pct)}%</span></div>
    <div class="top-st">${esc(d.top)}</div>
  </div>`
}

function renderDesks() {
  return `
    <div class="grid3" id="desksGrid">
      ${DESKS.map(deskCard).join('')}
    </div>
  `
}

function renderFinance() {
  const finance = CONFIG.finance || {}
  const monthly = Number(finance.monthly) || 0
  const target = Number(finance.target) || 0
  const expense = EXPENSES.reduce((s, e) => s + Number(e.amount || 0), 0)
  const payroll = AGENTS.reduce((s, a) => s + Number(a.salary || 0), 0)
  const targetLine = target
    ? [financeText('target'), money(target), `${nepaliDigits(Math.round(monthly / target * 100))}%`].filter(Boolean).join(' · ')
    : financeText('dataUnavailable')
  return `
    <div class="grid2">
      <div class="card">
        <div class="card-h"><h2>${financeText('monthlyRevenue')}</h2></div>
        <div class="big-kpi"><div class="l">${financeText('actualRevenue')}</div><div class="v">${esc(money(monthly))}</div><div class="s">${esc(targetLine)}</div></div>
        <div style="margin-top:14px">
          ${REVENUE.map(r => `
            <div class="bar-row">
              <span class="nm">${esc(r.name)}</span>
              <div class="bar"><i style="width:${r.pct}%"></i></div>
              <span class="v">${nepaliDigits(r.pct)}%</span>
            </div>
          `).join('')}
        </div>
      </div>
      <div class="card">
        <div class="card-h"><h2>${financeText('expenseDetails')}</h2></div>
        <div class="big-kpi"><div class="l">${financeText('totalExpense')}</div><div class="v">${esc(money(expense))}</div><div class="s">${financeText('payroll')}: ${esc(money(payroll))} · ${financeText('operations')}: ${esc(money(expense - payroll))}</div></div>
        <div class="tl" style="margin-top:14px">
          ${EXPENSES.map(x => `<div class="tl-item"><div class="tm">${nepaliDateShort(x.at)}</div><p>${esc(x.label)}${x.by ? ' — ' + esc(x.by) : ''}${x.amount ? ' · ' + esc(money(x.amount)) : ''}</p></div>`).join('') || `<div class="empty">${financeText('expensesEmpty')}</div>`}
        </div>
      </div>
    </div>
    <div class="card" style="margin-top:13px">
      <div class="card-h"><h2>${financeText('trendMonths')}</h2></div>
      <div style="display:flex;align-items:flex-end;gap:8px;height:120px;padding:0 4px 4px">
        ${TREND.map(v => `
          <div style="flex:1;display:flex;flex-direction:column;align-items:center">
            <div style="width:100%;background:linear-gradient(180deg,${esc(REVENUE[0]?.c || adminColor('accent', '--crimson'))},${esc(REVENUE[1]?.c || adminColor('accent', '--crimson'))});border-radius:4px 4px 0 0;height:${v.value}%;min-height:8px"></div>
            <span style="font-size:9px;color:var(--dim-2);margin-top:4px">${esc(v.label)}</span>
          </div>
        `).join('') || `<div class="empty">${financeText('trendEmpty')}</div>`}
      </div>
    </div>
  `
}

function renderBoard() {
  return `
    <div class="card" style="max-width:720px">
      <div class="card-h"><h2>${adminText('cards.boardRoom')}</h2></div>
      <div class="tl">
        ${BOARD.map(b => `<div class="tl-item"><div class="tm">${esc(b.t)}</div><p>${esc(b.p)}</p></div>`).join('')}
      </div>
    </div>
  `
}

/* ---------- server pipeline status ---------- */
async function fillServerStatus() {
  const el = document.getElementById('serverStatus')
  if (!el) return
  const msg = el.querySelector('.ss-msg')
  const dot = el.querySelector('.ss-dot')
  const btn = document.getElementById('ssRun')
  if (btn && !btn.dataset.wired) {
    btn.dataset.wired = '1'
    btn.addEventListener('click', async () => {
      btn.disabled = true
      const original = btn.textContent
      btn.textContent = adminText('server.running')
      try {
        const headers = { 'content-type': 'application/json' }
        if (supabase) {
          const { data } = await supabase.auth.getSession()
          if (data?.session?.access_token) headers.authorization = `Bearer ${data.session.access_token}`
        }
        const res = await fetch('/api/pipeline', {
          method: 'POST', headers, body: JSON.stringify({ limit: 2 })
        })
        const d = await res.json().catch(() => ({}))
        if (res.ok) {
          toast(adminText('server.ran'), `<div style="margin-top:4px">${nepaliDigits(d.published || 0)} ${adminText('server.newStories')}</div>`, adminColor('teal', '--teal'))
          if (d.published > 0) {
            try { await loadData(); applyConfigText(); switchView('overview') } catch { /* ignore */ }
          }
        } else {
          toast(adminText('server.problem'), `<div style="margin-top:4px">${esc(d.error || '')}</div>`, adminColor('accent', '--crimson'))
        }
        await fillServerStatus()
      } catch (e) {
        toast(adminText('server.problem'), `<div style="margin-top:4px">${esc(e.message)}</div>`, adminColor('accent', '--crimson'))
      } finally {
        btn.disabled = false
        btn.textContent = original
      }
    })
  }

  try {
    const res = await fetch('/api/pipeline')
    const d = await res.json()
    if (!d.ok || !d.serverPipeline) {
      dot.className = 'ss-dot bad'
      msg.textContent = adminText('server.setupIncomplete')
      return
    }
    const last = d.lastRun
    dot.className = 'ss-dot' + (last && last.status !== 'ok' ? ' warn' : '')
    msg.textContent = last
      ? `${adminText('server.lastRun')} ${nepaliClock(last.ran_at)} · ${nepaliDigits(last.published)} ${adminText('server.published')} · ${nepaliDigits(d.publishedStories)} ${adminText('server.totalStories')}`
      : `${adminText('server.active')} · ${nepaliDigits(d.feeds)} ${adminText('server.sources')} · ${adminText('server.neverRun')}`
  } catch {
    dot.className = 'ss-dot bad'
    msg.textContent = adminText('server.statusUnavailable')
  }
}

/* ---------- render helpers ---------- */
function fillFrontPage() {
  const el = document.getElementById('frontPage')
  if (!el) return
  const brand = siteText('brand')

  const published = STORIES.filter(s => s.st === 5)
    .sort((a, b) => Date.parse(b.pub || 0) - Date.parse(a.pub || 0))
  if (!FRONT && !published.length) {
    el.innerHTML = `<div class="mast">${esc(brand)}</div><div class="dateline"><span>${adminText('front.noStories')}</span></div><div class="kick">${adminText('front.waiting')}</div><h3>${adminText('front.pipelineStarting')}</h3><p class="deck">${adminText('front.emptyDeck')}</p>`
    return
  }

  const lead = published[0]
  const date = FRONT?.date || (lead ? nepaliDateShort(lead.pub) : nepaliDateShort())
  const kicker = FRONT?.kicker || lead?.b || adminText('front.mainStory')
  const head = FRONT?.head || lead?.t || ''
  const deck = FRONT?.deck || (lead?.desc || lead?.body || '').slice(0, 200)
  const teasers = FRONT?.teasers || published.slice(1, 5).map(s => `${s.b}: ${s.t}`)

  el.innerHTML = `
    <div class="mast">${esc(brand)}</div>
    <div class="dateline"><span>${esc(date)}</span><span>${esc(kicker)}</span></div>
    <div class="kick">${esc(kicker)}</div>
    <h3>${esc(head)}</h3>
    <p class="deck">${esc(deck)}</p>
    <div class="photo"></div>
    <div class="teasers">
      ${teasers.map(t => `<div class="teaser"><span>▸</span>${esc(t)}</div>`).join('')}
    </div>
  `
}

function fillBoardFeed() {
  const el = document.getElementById('boardFeed')
  if (!el) return
  el.innerHTML = BOARD.slice(0, 5).map(b => `
    <div class="brief-item">
      <span class="dot"></span>
      <div><div class="tm" style="font-size:9.5px;color:var(--dim-2)">${esc(b.t)}</div>${esc(b.p)}</div>
    </div>
  `).join('')
}

function fillBreaking() {
  const el = document.getElementById('breakingFeed')
  if (!el) return
  el.innerHTML = BREAKING.map(b => `<div class="fi"><div class="av" style="--c:${adminColor('accent', '--crimson')};font-size:8px">!</div><div class="body"><p style="color:var(--rose);font-weight:600;font-size:12px">${esc(b)}</p></div></div>`).join('')
}

function fillLiveFeed() {
  const el = document.getElementById('liveFeed')
  if (!el) return
  el.innerHTML = FEED.slice(0, 12).map(f => {
    const a = byId[f.a]
    const c = deptById[a?.dept]?.color || adminColor('slate', '--slate')
    const initials = a?.name ? a.name.split(' ').map(w => w[0]).slice(0, 2).join('') : ''
    return `<div class="fi"><div class="av" style="--c:${c}">${esc(initials)}</div><div class="body"><p>${esc(f.t)} <span class="tag" style="--c:${c}">${esc(f.tag)}</span></p><div class="meta">${esc(a?.role || '')}</div></div></div>`
  }).join('')
}

function fillDeskMini() {
  const el = document.getElementById('deskMini')
  if (!el) return
  el.innerHTML = DESKS.map(deskCard).join('')
}

function fillPipelineBoard() {
  const el = document.getElementById('board')
  if (!el) return

  el.innerHTML = STAGES.map((stage, i) => {
    const items = STORIES.filter(s => s.st === i).slice(0, 30)
    return `<div class="col"><h4>${esc(stage)}<span class="n">${items.length}</span></h4>${items.map(s => {
      const a = byId[s.a]
      const d = deptById[a?.dept]
      const c = d?.color || adminColor('slate', '--slate')
      const initials = a?.name ? a.name.split(' ').map(w => w[0]).slice(0, 2).join('') : ''
      return `<div class="story" data-id="${s.id}" style="--p:${c}">
        <h5>${esc(s.t)}</h5>
        <div class="story-meta">
          <div class="av" style="--c:${c}">${esc(initials)}</div>
          <span>${esc(a?.name || '')}</span>
          <span class="tag" style="--c:${c}">${esc(s.b)}</span>
          ${s.src ? `<span class="tag src-tag" title="${esc(s.src)}">${adminText('agent.rssBadge')}</span>` : ''}
          ${s.w ? `<span class="mono">${fmtNum(s.w)}</span>` : ''}
        </div>
      </div>`
    }).join('')}</div>`
  }).join('')

  el.querySelectorAll('.story').forEach(node => {
    node.addEventListener('click', () => {
      const s = STORIES.find(x => x.id === node.dataset.id)
      if (s) openStoryDrawer(s)
    })
  })
}

function refreshPilotBar() {
  const toggle = document.getElementById('pilotToggle')
  const status = document.getElementById('pilotStatus')
  const logEl = document.getElementById('pilotLog')
  const p = pilotState()
  if (toggle) {
    toggle.textContent = p.running ? adminText('pilot.stop') : adminText('pilot.start')
    toggle.classList.toggle('primary', p.running)
  }
  if (status) status.textContent = pilotStatusText(p)
  if (logEl) {
    logEl.innerHTML = p.log.length
      ? p.log.map(e => `<div class="pilot-log-row"><span class="t">${esc(e.time)}</span><b>${esc(e.title).slice(0, 46)}</b><span class="a">${esc(e.action)}</span></div>`).join('')
      : `<div class="pilot-log-empty">${adminText('pilot.emptyLog')}</div>`
  }
}

function fillDesksGrid() {
  const el = document.getElementById('desksGrid')
  if (!el) return
  el.innerHTML = DESKS.map(deskCard).join('')
}

function renderNewsView() {
  return `<div id="newsMount" style="height:calc(100vh - 178px);min-height:420px"></div>`
}

/* ---------- view switching ---------- */
const renderers = {
  overview: renderOverview,
  org: renderOrg,
  roster: renderRoster,
  pipeline: renderPipeline,
  desks: renderDesks,
  finance: renderFinance,
  board: renderBoard,
  news: renderNewsView,
  publish: renderPublishView,
  facebook: renderFacebookView,
  agentchat: renderAgentChatView
}

const afterRender = {
  overview: () => { fillServerStatus(); fillFrontPage(); fillBoardFeed(); fillBreaking(); fillLiveFeed(); fillDeskMini(); startLiveFeed(); },
  org: () => { document.querySelectorAll('.ceo-card,.person').forEach(el => el.addEventListener('click', e => { const id = e.currentTarget.dataset.id; if (id) openDrawer(renderAgentDrawer(byId[id])) })); },
  roster: () => {
    document.getElementById('rosterSearch').addEventListener('input', e => { rosterQuery = e.target.value; switchView('roster') })
    document.querySelectorAll('.toolbar .fbtn[data-f]').forEach(b => b.addEventListener('click', e => { rosterFilter = e.currentTarget.dataset.f; switchView('roster') }))
    document.querySelectorAll('.roster .agent').forEach(el => el.addEventListener('click', e => { const id = e.currentTarget.dataset.id; if (id) openDrawer(renderAgentDrawer(byId[id])) }))
  },
  pipeline: () => {
    fillPipelineBoard()
    const toggle = document.getElementById('pilotToggle')
    const once = document.getElementById('pilotOnce')
    const clear = document.getElementById('pilotClear')
    if (toggle) toggle.addEventListener('click', () => {
      togglePilot()
      refreshPilotBar()
    })
    if (once) once.addEventListener('click', () => { pilotTick(true) })
    if (clear) clear.addEventListener('click', () => { clearPilotLog(); refreshPilotBar() })

    if (!window.__pilotWired) {
      window.__pilotWired = true
      bus.addEventListener('pilot', () => {
        if (currentView === 'pipeline') {
          fillPipelineBoard()
          refreshPilotBar()
        }
      })
      bus.addEventListener('stories', () => {
        if (currentView === 'pipeline') fillPipelineBoard()
      })
    }
  },
  desks: () => { fillDesksGrid() },
  finance: () => {},
  board: () => {},
  news: () => {
    const mount = document.getElementById('newsMount')
    if (mount) mountNewsPanel(mount)
  },
  publish: () => { mountPublishView() },
  facebook: () => { mountFacebookView() },
  agentchat: () => { mountAgentChatView() }
}

function switchView(v) {
  currentView = v
  const navItems = document.querySelectorAll('.nav-item')
  navItems.forEach(n => n.classList.toggle('on', n.dataset.view === v))
  applyConfigText()
  const title = document.getElementById('viewTitle')
  if (title) title.textContent = adminText(`viewTitles.${v}`)
  const viewEl = document.getElementById('view')
  if (!viewEl) return
  viewEl.innerHTML = renderers[v]()
  if (afterRender[v]) afterRender[v]()
}

/* ---------- live feed animation (cycles real feed data, no mock/random) ---------- */
function startLiveFeed() {
  if (activityTimer) clearInterval(activityTimer)
  activityTimer = setInterval(() => {
    const feedEl = document.getElementById('liveFeed')
    if (!feedEl) return
    if (!FEED.length) return
    const f = FEED[feedCursor++ % FEED.length]
    const a = byId[f.a]
    const c = deptById[a?.dept]?.color || adminColor('slate', '--slate')
    const initials = a?.name ? a.name.split(' ').map(w => w[0]).slice(0, 2).join('') : ''
    const item = document.createElement('div')
    item.className = 'fi'
    item.innerHTML = `<div class="av" style="--c:${c}">${esc(initials)}</div><div class="body"><p>${esc(f.t)} <span class="tag" style="--c:${c}">${esc(f.tag)}</span></p><div class="meta">${esc(a?.role || '')}</div></div>`
    feedEl.prepend(item)
    if (feedEl.children.length > 20) feedEl.lastChild.remove()
  }, 7000)
}

/* ---------- clock & Nepali date ---------- */
let lastNepaliDate = ''
function updateClock() {
  const clock = document.getElementById('clock')
  if (clock) clock.textContent = nepaliClock()
  const dateEl = document.getElementById('nepaliDate')
  if (dateEl) {
    const today = nepaliDateFull()
    if (today !== lastNepaliDate) { lastNepaliDate = today; dateEl.textContent = today }
  }
}
setInterval(updateClock, 1000)
updateClock()

/* ---------- auth-aware init ---------- */
function updateAuthLabel() {
  const btn = document.getElementById('authBtn')
  if (!btn) return
  const user = getUser()
  const prefix = adminText(user ? 'auth.accountPrefix' : 'auth.loginPrefix')
  const label = user ? (user.email || adminText('auth.account')) : adminText('auth.login')
  btn.textContent = `${prefix}${label}`
}

function startAdminShell() {
  if (adminStarted) return
  adminStarted = true

  document.querySelectorAll('.nav-item').forEach(n => n.addEventListener('click', () => switchView(n.dataset.view)))

  const scrim = document.getElementById('scrim')
  const drawer = document.getElementById('drawer')
  const drClose = document.getElementById('drClose')
  scrim.addEventListener('click', closeDrawer)
  drClose.addEventListener('click', closeDrawer)

  const navAgents = document.getElementById('nav-agents')
  if (navAgents) navAgents.textContent = nepaliDigits(AGENTS.length)

  const ceo = AGENTS.find(a => a.tier === 0) || AGENTS[0]
  if (ceo) {
    const whoEl = document.querySelector('.rail-foot .who')
    if (whoEl) {
      const initials = ceo.name.split(' ').map(w => w[0]).slice(0, 2).join('')
      const avEl = whoEl.querySelector('.av')
      const nameEl = whoEl.querySelector('b')
      const roleEl = whoEl.querySelector('small')
      if (avEl) avEl.textContent = initials
      if (nameEl) nameEl.textContent = ceo.name
      if (roleEl) roleEl.textContent = ceo.role
    }
  }

  bus.addEventListener('stories', () => {
    if (currentView === 'pipeline') fillPipelineBoard()
  })

  initPilot()
  switchView('overview')

  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return
    const map = { '1': 'overview', '2': 'org', '3': 'roster', '4': 'pipeline', '5': 'desks', '6': 'finance', '7': 'board', '8': 'news', '9': 'publish', '0': 'facebook' }
    if (map[e.key]) switchView(map[e.key])
    if (e.key.toLowerCase() === 'a' && e.altKey) switchView('agentchat')
    if (e.key === 'Escape') closeDrawer()
  })
}

function initApp() {
  applyConfigColors()
  applyConfigText()
  initAuthUI()
  updateAuthLabel()

  window.addEventListener('wn:auth', () => {
    applyConfigText()
    updateAuthLabel()
    if (!adminStarted && (!hasSupabase || getUser())) startAdminShell()
  })
  document.getElementById('loginBtn')?.addEventListener('click', () => setTimeout(updateAuthLabel, 0))
  document.getElementById('authBtn')?.addEventListener('click', () => setTimeout(updateAuthLabel, 0))

  if (!hasSupabase || getUser()) {
    startAdminShell()
    return
  }

  // Unauthenticated /admin: keep the login modal visible and render no dashboard data.
  const viewEl = document.getElementById('view')
  if (viewEl) viewEl.innerHTML = ''
  const title = document.getElementById('viewTitle')
  if (title) title.textContent = ''
}

// Export for main.js
export { initApp, switchView, toast }

// Make globally available for news panel
window.switchView = switchView
window.toast = toast
