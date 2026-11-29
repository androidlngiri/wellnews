/* WellNews — Live Newsroom Dashboard App (ES Module) */

import { DEPTS, AGENTS, STAGES, STORIES, FEED, DESKS, REVENUE, TREND, BOARD, BREAKING, FRONT, byId, deptById, CHARTS, advanceStory, bus, loadData } from './data.js'
import { mountNewsPanel } from './newsPanel.js'
import { generateDraft, refineDraft } from './llm.js'
import { startPilot, stopPilot, togglePilot, pilotTick, pilotState, clearPilotLog, initPilot } from './autopilot.js'
import { renderPublishView, mountPublishView } from './publish.js'
import { getUser, getRole, isAdmin, login, logout, hasSupabase, initAuthUI } from './auth.js'
import { supabase } from './supabase.js'

let currentView = 'overview'
let rosterFilter = 'all'
let rosterQuery = ''
let activityTimer = null

/* ---------- utils ---------- */
const fmtNum = n => n.toLocaleString('ne-NP')
const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a

function toast(title, msg, color = '#e0384a') {
  const toasts = document.getElementById('toasts')
  const el = document.createElement('div')
  el.className = 'toast'
  el.style.borderLeftColor = color
  el.innerHTML = `<b>${title}</b>${msg}`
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
  const initials = a.name.split(' ').map(w => w[0]).slice(0,2).join('')
  return `<div class="av" style="--c:${deptById[a.dept]?.color || '#7d8ea1'};width:28px;height:28px;border-radius:8px;font-size:10px">${initials}</div>`
}

function statusDot(st) {
  const map = { work:'st-work', field:'st-field', edit:'st-edit', meet:'st-meet', rest:'st-rest' }
  return `<span class="st ${map[st]||''}"></span>`
}

function agentCard(a, mode='grid') {
  const d = deptById[a.dept]
  const c = d?.color || '#7d8ea1'
  const av = `<div class="av" style="--c:${c}">${a.name.split(' ').map(w=>w[0]).slice(0,2).join('')}</div>`
  const task = a.task || 'कार्यको विवरण उपलब्ध छैन'
  const auto = [1,2,3].map(i => `<i${a.auto>=i?' class="on"':''} style="--c:${c}"></i>`).join('')
  if (mode === 'list') {
    return `<div class="agent" data-id="${a.id}" style="--c:${c}">
      <div class="agent-top">
        ${av}
        <div class="who"><h3>${a.name}</h3><p>${a.role}</p></div>
        ${statusDot(a.st)}
      </div>
      <div class="agent-task">${task}</div>
      <div class="agent-foot">
        <span class="mono">वेतन: रु ${fmtNum(a.salary)}</span>
        <div class="auto">${auto}</div>
      </div>
    </div>`
  }
  return `<div class="agent" data-id="${a.id}" style="--c:${c}">
    <div class="agent-top">
      ${av}
      <div class="who"><h3>${a.name}</h3><p>${a.role}</p></div>
      ${statusDot(a.st)}
    </div>
    <div class="agent-task">${task}</div>
    <div class="agent-foot">
      <span class="mono">रु ${fmtNum(a.salary)}</span>
      <div class="auto">${auto}</div>
    </div>
  </div>`
}

function renderAgentDrawer(a) {
  const d = deptById[a.dept]
  const c = d?.color || '#7d8ea1'
  const av = `<div class="av" style="--c:${c};width:52px;height:52px;border-radius:14px;font-size:17px">${a.name.split(' ').map(w=>w[0]).slice(0,2).join('')}</div>`
  const sub = a.to ? byId[a.to]?.name : 'कोईन'
  const tools = (a.tools||[]).map(t=>`<span class="chip" style="border-color:${c}40;color:${c};background:${c}15">${t}</span>`).join(' ')
  const auto = [1,2,3].map(i => `<i${a.auto>=i?' class="on"':''} style="--c:${c}"></i>`).join('')
  return `
    <div class="dr-top">
      ${av}
      <div>
        <h2>${a.name}</h2>
        <p>${a.role} · ${d?.name}</p>
      </div>
    </div>
    <div class="dr-sec">
      <h4>चार्टर</h4>
      <p>${a.charter}</p>
    </div>
    <div class="dr-sec">
      <h4>वर्तमान कार्य</h4>
      <p>${a.task}</p>
    </div>
    <div class="dr-sec">
      <h4>प्रतिवेदन गर्दै</h4>
      <p>${sub}</p>
    </div>
    <div class="dr-sec">
      <h4>उपकरणहरू</h4>
      <div class="chips">${tools}</div>
    </div>
    <div class="dr-sec">
      <h4>मुख्य सूचकांक</h4>
      <div class="kv"><span>${a.kpi?.l||'KPI'}</span><b>${a.kpi?.v||'—'}</b></div>
    </div>
    <div class="dr-sec">
      <h4>स्वायत्तता स्तर</h4>
      <div class="auto" style="gap:4px">${auto}</div>
      <p style="font-size:10px;color:var(--dim-2);margin-top:4px">${['न्यून','मध्यम','उच्च'][a.auto-1]}</p>
    </div>
    <div class="dr-sec">
      <h4>वेतन</h4>
      <p>रु ${fmtNum(a.salary)} / महिना</p>
    </div>
    <div class="dr-sec">
      <h4>मोडेल</h4>
      <p>${a.model}</p>
    </div>
  `
}

const esc = s => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function openStoryDrawer(s) {
  const a = byId[s.a]
  const d = deptById[a?.dept]
  const c = d?.color || '#7d8ea1'
  const initials = (a?.name || '?').split(' ').map(w => w[0]).slice(0, 2).join('')

  openDrawer(`
    <div class="dr-top">
      <div class="av" style="--c:${c};width:44px;height:44px;border-radius:12px;font-size:14px">${initials}</div>
      <div><h2 style="font-size:16px">${esc(s.t)}</h2><p>${s.b} · ${esc(a?.name || '—')}</p></div>
    </div>
    <div class="dr-sec">
      <div class="kv"><span>चरण</span><b id="kvStage">${STAGES[s.st]}</b></div>
      <div class="kv"><span>शब्द संख्या</span><b id="kvWords">${s.w ? fmtNum(s.w) : '—'}</b></div>
      ${s.src ? `<div class="kv"><span>स्रोत</span><b>${esc(s.src)}</b></div>` : ''}
    </div>
    <div class="dr-sec">
      <h4>मस्यौदा</h4>
      <div class="draft-box" id="draftBox">${s.body ? esc(s.body) : '<span class="draft-empty">अझै मस्यौदा छैन। एजेन्टलाई लेख्न लगाउनुहोस्।</span>'}</div>
    </div>
    <div class="dr-actions">
      <button class="btn primary" id="btnWrite">${s.body ? 'पुनः लेख्नुहोस्' : 'एजेन्टले लेखोस्'}</button>
      <button class="btn" id="btnAdvance" ${s.st >= 5 ? 'disabled' : ''}>अर्को चरण →</button>
      ${s.url ? `<a class="btn" href="${esc(s.url)}" target="_blank" rel="noopener">स्रोत</a>` : ''}
    </div>
    <div class="dr-note" id="draftNote"></div>
  `)

  const box = document.getElementById('draftBox')
  const note = document.getElementById('draftNote')
  const writeBtn = document.getElementById('btnWrite')

  writeBtn.addEventListener('click', async () => {
    writeBtn.disabled = true
    writeBtn.textContent = 'लेख्दै...'
    note.textContent = ''
    note.className = 'dr-note'

    try {
      const { text, demo, provider, model, error } = await generateDraft(s, a?.name || 'संवाददाता')
      const words = text.split(/\s+/).filter(Boolean).length

      s.body = text
      s.w = words
      if (s.st < 3) s.st = 3

      box.textContent = text
      document.getElementById('kvStage').textContent = STAGES[s.st]
      document.getElementById('kvWords').textContent = fmtNum(words)
      note.textContent = demo
        ? `डेमो मस्यौदा — LLM key सेट गरेपछि एजेन्ट आफैं लेख्नेछ${error ? ` (${error})` : ''}`
        : `✓ ${provider}${model ? ' · ' + model : ''} बाट लेखियो`
      note.className = 'dr-note ' + (demo ? 'warn' : 'ok')

      writeBtn.textContent = 'पुनः लेख्नुहोस्'
      writeBtn.disabled = false

      if (currentView === 'pipeline') fillPipelineBoard()
      bus.dispatchEvent(new CustomEvent('stories', { detail: { type: 'drafted', story: s } }))
    } catch (e) {
      note.textContent = 'त्रुटि: ' + e.message
      note.className = 'dr-note bad'
      writeBtn.disabled = false
      writeBtn.textContent = 'पुनः प्रयास'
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
  const onField = AGENTS.filter(a=>a.st==='field').length
  const editing = AGENTS.filter(a=>a.st==='edit').length
  const inMeet = AGENTS.filter(a=>a.st==='meet').length
  const published = STORIES.filter(s=>s.st===5).length
  const inPipeline = STORIES.filter(s=>s.st>0 && s.st<5).length

  return `
    <div class="kpis">
      <div class="kpi" style="--k:#e0384a"><div class="lbl">सक्रिय एजेन्ट</div><div class="val">${totalAgents}<small>कुल</small></div><div class="delta">रियल-टाइम</div></div>
      <div class="kpi" style="--k:#e2b04a"><div class="lbl">फिल्डमा</div><div class="val">${onField}<small>रिपोर्टिङ</small></div><div class="delta">लाइभ अपडेट</div></div>
      <div class="kpi" style="--k:#37a894"><div class="lbl">सम्पादनमा</div><div class="val">${editing}<small>मस्यौदा</small></div><div class="delta">${published} प्रकाशित</div></div>
      <div class="kpi" style="--k:#5b8def"><div class="lbl">बैठकमा</div><div class="val">${inMeet}<small>समन्वय</small></div><div class="delta">${inPipeline} पाइपलाइनमा</div></div>
      <div class="kpi" style="--k:#a37bf0"><div class="lbl">आजका भ्यु</div><div class="val">${fmtNum(CHARTS.views)}<small>युनिक ${fmtNum(CHARTS.unique)}</small></div><div class="delta">रियल-टाइम</div></div>
    </div>
    <div class="server-status" id="serverStatus">
      <span class="ss-dot"></span>
      <b>सर्भर अटो-पाइलट</b>
      <span class="ss-msg">स्थिति जाँच हुँदै…</span>
      <button class="ss-run" id="ssRun" title="अहिले एक पटक चलाउनुहोस्">अहिले चलाउनुहोस्</button>
    </div>
    <div class="grid2">
      <div class="card front" id="frontPage"></div>
      <div>
        <div class="card brief" style="flex:1;min-height:340px">
          <div class="card-h"><h2>बोर्ड ब्रिफिङ</h2></div>
          <div class="brief" id="boardFeed"></div>
        </div>
      </div>
    </div>
    <div class="grid3" style="margin-top:13px">
      <div class="card">
        <div class="card-h"><h2>ब्रेकिङ अलर्ट</h2></div>
        <div class="feed" id="breakingFeed"></div>
      </div>
      <div class="card">
        <div class="card-h"><h2>लाइभ गतिविधि फिड</h2></div>
        <div class="feed" id="liveFeed"></div>
      </div>
      <div class="card">
        <div class="card-h"><h2>डेस्क प्रगति</h2></div>
        <div id="deskMini"></div>
      </div>
    </div>
  `
}

function renderOrg() {
  const exec = AGENTS.filter(a=>a.dept==='exec')
  const ceo = exec.find(a=>a.tier===0)
  const otherExec = exec.filter(a=>a.tier>0)
  let html = `
    <div class="ceo-wrap">
      <div class="lvl-label">कार्यकारी नेतृत्व</div>
      <div class="ceo-card" data-id="${ceo.id}" style="--c:#e0384a">
        <div class="av" style="--c:#e0384a">${ceo.name.split(' ').map(w=>w[0]).slice(0,2).join('')}</div>
        <div><b>${ceo.name}</b><small>${ceo.role}</small></div>
      </div>
    </div>
    <div class="depts">
  `
  DEPTS.filter(d=>d.id!=='exec').forEach(d => {
    const head = AGENTS.find(a=>a.dept===d.id && a.tier===1)
    const members = AGENTS.filter(a=>a.dept===d.id && a.tier>1)
    html += `
      <div class="dept" style="--c:${d.color}">
        <div class="dept-h"><b>${d.name}</b><span class="n">${members.length+1} सदस्य</span></div>
        ${head ? `<div class="person head" data-id="${head.id}" style="--c:${d.color}">${agentAvatar(head)}<div class="who"><div class="nm">${head.name}</div><div class="rl">${head.role}</div></div></div>` : ''}
        ${members.map(m => `<div class="person" data-id="${m.id}" style="--c:${d.color}">${agentAvatar(m)}<div class="who"><div class="nm">${m.name}</div><div class="rl">${m.role}</div></div></div>`).join('')}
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
      <button class="fbtn${rosterFilter==='all'?' on':''}" data-f="all">सबै</button>
      ${DEPTS.map(d=>`<button class="fbtn${rosterFilter===d.id?' on':''}" data-f="${d.id}">${d.name}</button>`).join('')}
      <input class="search" id="rosterSearch" placeholder="खोज्नुहोस्..." value="${rosterQuery}">
    </div>
    <div class="roster" id="rosterGrid">${filtered.map(agentCard).join('')}</div>
  `
}

function renderPipeline() {
  const p = pilotState()
  return `
    <div class="pilot-bar">
      <div class="pilot-left">
        <button class="btn ${p.running ? 'primary' : ''}" id="pilotToggle">${p.running ? '⏸ रोक्नुहोस्' : '▶ अटो-पाइलट सुरु'}</button>
        <button class="btn" id="pilotOnce" ${p.busy ? 'disabled' : ''}>⏭ एक चरण चलाउनुहोस्</button>
        <button class="btn" id="pilotClear">🧹 लग खाली</button>
        <span class="pilot-status" id="pilotStatus">
          ${p.running ? (p.busy ? '⚙️ काम गर्दै...' : '🟢 सक्रिय — बाँकी ' + p.remaining + ' स्टोरी') : '⚪ बन्द — बाँकी ' + p.remaining + ' स्टोरी'}
        </span>
      </div>
      <div class="pilot-log" id="pilotLog">
        ${p.log.length ? p.log.map(e => `<div class="pilot-log-row"><span class="t">${e.time}</span><b>${esc(e.title).slice(0,46)}</b><span class="a">${esc(e.action)}</span></div>`).join('') : '<div class="pilot-log-empty">अटो-पाइलट लग यहाँ देखिन्छ।</div>'}
      </div>
    </div>
    <div class="board-wrap">
      <div class="board" id="board"></div>
    </div>
  `
}

function renderDesks() {
  return `
    <div class="grid3" id="desksGrid">
      ${DESKS.map(d => `
        <div class="desk" style="--c:${d.color}">
          <div class="desk-top"><span class="d"></span><b>${d.name}</b><span class="pct">${d.done}/${d.target}</span></div>
          <div class="prog"><i style="width:${Math.round(d.done/d.target*100)}%"></i></div>
          <div class="sub"><span>प्रमुख: ${d.head}</span><span>${Math.round(d.done/d.target*100)}%</span></div>
          <div class="top-st">${d.top}</div>
        </div>
      `).join('')}
    </div>
  `
}

function renderFinance() {
  const monthly = 0
  const target = 0
  const expense = 0
  const payroll = AGENTS.reduce((s,a)=>s+a.salary,0)
  return `
    <div class="grid2">
      <div class="card">
        <div class="card-h"><h2>मासिक राजस्व सारांश</h2></div>
        <div class="big-kpi"><div class="l">वास्तविक राजस्व</div><div class="v">रु ${fmtNum(monthly)}</div><div class="s">${target ? 'लक्ष्य रु ' + fmtNum(target) + ' · ' + Math.round(monthly/target*100) + '%' : 'डेटा उपलब्ध छैन'}</div></div>
        <div style="margin-top:14px">
          ${REVENUE.map(r=>`
            <div class="bar-row">
              <span class="nm">${r.name}</span>
              <div class="bar"><i style="width:${r.pct}%"></i></div>
              <span class="v">${r.pct}%</span>
            </div>
          `).join('')}
        </div>
      </div>
      <div class="card">
        <div class="card-h"><h2>खर्च विवरण</h2></div>
        <div class="big-kpi"><div class="l">कुल खर्च</div><div class="v">रु ${fmtNum(expense)}</div><div class="s">तलब: रु ${fmtNum(payroll)} · सञ्चालन: रु ${fmtNum(expense-payroll)}</div></div>
        <div class="tl" style="margin-top:14px">
          ${[
            {t:'आज ०८:००', p:'<b>दैनिक पेरोल प्रोसेस्ड</b> — रु ३.२ लाख, ३१ एजेन्ट', by:'युवराज पाण्डे'},
            {t:'हिजो १७:३०', p:'<b>सर्भर नवीकरण इनभोइस भुक्तानी</b> — रु ४८,०००', by:'सुमन ताम्राकार'},
            {t:'हिजो १२:००', p:'<b>विज्ञापन एजेन्सी कमिशन</b> — रु १.२ लाख', by:'स्नेहा प्रधान'},
            {t:'२ दिन अघि', p:'<b>कार्यालय भाडा भुक्तानी</b> — रु ३.५ लाख', by:'युवराज पाण्डे'}
          ].map(x=>`<div class="tl-item"><div class="tm">${x.t}</div><p>${x.p}</p></div>`).join('')}
        </div>
      </div>
    </div>
    <div class="card" style="margin-top:13px">
      <div class="card-h"><h2>प्रवृत्ति (६ महिना)</h2></div>
      <div style="display:flex;align-items:flex-end;gap:8px;height:120px;padding:0 4px 4px">
        ${TREND.map((v,i)=>`
          <div style="flex:1;display:flex;flex-direction:column;align-items:center">
            <div style="width:100%;background:linear-gradient(180deg,${REVENUE[0].c},${REVENUE[1].c});border-radius:4px 4px 0 0;height:${v}%;min-height:8px"></div>
            <span style="font-size:9px;color:var(--dim-2);margin-top:4px">${['चैत्र','बैशाख','जेठ','असार','श्रावण','भदौ'][i]}</span>
          </div>
        `).join('')}
      </div>
    </div>
  `
}

function renderBoard() {
  return `
    <div class="card" style="max-width:720px">
      <div class="card-h"><h2>बोर्ड कक्ष — हालका निर्णयहरू</h2></div>
      <div class="tl">
        ${BOARD.map(b=>`<div class="tl-item"><div class="tm">${b.t}</div><p>${b.p}</p></div>`).join('')}
      </div>
    </div>
  `
}

/* ---------- server pipeline status ---------- */
function nepaliDigits(n) { return String(n).replace(/\d/g, ch => '०१२३४५६७८९'[Number(ch)]) }
function nepaliClock(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return `${nepaliDigits(d.getHours())}:${nepaliDigits(String(d.getMinutes()).padStart(2, '0'))}`
}
const NP_MONTHS = ['जनवरी', 'फेब्रुअरी', 'मार्च', 'अप्रिल', 'मे', 'जुन', 'जुलाई', 'अगस्ट', 'सेप्टेम्बर', 'अक्टोबर', 'नोभेम्बर', 'डिसेम्बर']
function nepaliDate(iso) {
  const d = iso ? new Date(iso) : new Date()
  if (Number.isNaN(d.getTime())) return ''
  return `${nepaliDigits(d.getDate())} ${NP_MONTHS[d.getMonth()]} ${nepaliDigits(d.getFullYear())}`
}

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
      btn.textContent = 'चलिरहेकोछ…'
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
          toast('पाइपलाइन चल्यो', `<div style="margin-top:4px">${d.published || 0} नयाँ समाचार प्रकाशित</div>`, '#37a894')
          if (d.published > 0) {
            try { await loadData(); switchView('overview') } catch { /* ignore */ }
          }
        } else {
          toast('समस्या', `<div style="margin-top:4px">${d.error || 'HTTP ' + res.status}</div>`, '#e0384a')
        }
        await fillServerStatus()
      } catch (e) {
        toast('समस्या', `<div style="margin-top:4px">${e.message}</div>`, '#e0384a')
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
      msg.textContent = 'सर्भर सेटअप अपूरो — Supabase service_role key जाँच्नुहोस्'
      return
    }
    const last = d.lastRun
    dot.className = 'ss-dot' + (last && last.status !== 'ok' ? ' warn' : '')
    msg.textContent = last
      ? `अन्तिम रन ${nepaliClock(last.ran_at)} · ${last.published} प्रकाशित · ${d.publishedStories} कुल समाचार`
      : `सक्रिय · ${d.feeds} स्रोत · अहिलेसम्म रन भएको छैन`
  } catch {
    dot.className = 'ss-dot bad'
    msg.textContent = 'स्थिति जाँच गर्न सकिएन'
  }
}

/* ---------- render helpers ---------- */
function fillFrontPage() {
  const el = document.getElementById('frontPage')
  if (!el) return

  // FRONT पुरानो डेमो हो; वास्तविक प्रकाशित समाचारबाट पृष्ठ बनाउँछ
  const published = STORIES.filter(s => s.st === 5)
    .sort((a, b) => Date.parse(b.pub || 0) - Date.parse(a.pub || 0))
  if (!FRONT && !published.length) {
    el.innerHTML = `<div class="mast">वेलन्युज</div><div class="dateline"><span>प्रकाशित समाचार छैन</span></div><div class="kick">समाचार प्रतीक्षामा</div><h3>सर्भर पाइपलाइन सुरु हुँदैछ</h3><p class="deck">पहिलो समाचार प्रकाशित भएपछि यहाँ मुख्य समाचार देखिन्छ।</p>`
    return
  }

  const lead = published[0]
  const date = FRONT?.date || (lead ? nepaliDate(lead.pub) : nepaliDate())
  const kicker = FRONT?.kicker || lead?.b || 'मुख्य समाचार'
  const head = FRONT?.head || lead?.t || ''
  const deck = FRONT?.deck || (lead?.desc || lead?.body || '').slice(0, 200)
  const teasers = FRONT?.teasers || published.slice(1, 5).map(s => `${s.b}: ${s.t}`)

  el.innerHTML = `
    <div class="mast">वेलन्युज</div>
    <div class="dateline"><span>${date}</span><span>${kicker}</span></div>
    <div class="kick">${kicker}</div>
    <h3>${head}</h3>
    <p class="deck">${deck}</p>
    <div class="photo"></div>
    <div class="teasers">
      ${teasers.map(t => `<div class="teaser"><span>▸</span>${t}</div>`).join('')}
    </div>
  `
}

function fillBoardFeed() {
  const el = document.getElementById('boardFeed')
  if (!el) return
  el.innerHTML = BOARD.slice(0,5).map(b=>`
    <div class="brief-item">
      <span class="dot"></span>
      <div><div class="tm" style="font-size:9.5px;color:var(--dim-2)">${b.t}</div>${b.p}</div>
    </div>
  `).join('')
}

function fillBreaking() {
  const el = document.getElementById('breakingFeed')
  if (!el) return
  el.innerHTML = BREAKING.map((b,i)=>`<div class="fi"><div class="av" style="--c:#e0384a;font-size:8px">!</div><div class="body"><p style="color:#ffb3b8;font-weight:600;font-size:12px">${b}</p></div></div>`).join('')
}

function fillLiveFeed() {
  const el = document.getElementById('liveFeed')
  if (!el) return
  el.innerHTML = FEED.slice(0,12).map(f=>{
    const a = byId[f.a]
    const c = deptById[a?.dept]?.color || '#7d8ea1'
    return `<div class="fi"><div class="av" style="--c:${c}">${a?.name.split(' ').map(w=>w[0]).slice(0,2).join('')||'?'}</div><div class="body"><p>${f.t} <span class="tag" style="--c:${c}">${f.tag}</span></p><div class="meta">${a?.role||''}</div></div></div>`
  }).join('')
}

function fillDeskMini() {
  const el = document.getElementById('deskMini')
  if (!el) return
  el.innerHTML = DESKS.map(d=>`
    <div class="desk" style="--c:${d.color}">
      <div class="desk-top"><span class="d"></span><b>${d.name}</b><span class="pct">${d.done}/${d.target}</span></div>
      <div class="prog"><i style="width:${Math.round(d.done/d.target*100)}%"></i></div>
      <div class="sub"><span>प्रमुख: ${d.head}</span><span>${Math.round(d.done/d.target*100)}%</span></div>
      <div class="top-st">${d.top}</div>
    </div>
  `).join('')
}

function fillPipelineBoard() {
  const el = document.getElementById('board')
  if (!el) return

  el.innerHTML = STAGES.map((stage, i) => {
    const items = STORIES.filter(s => s.st === i).slice(0, 30)
    return `<div class="col"><h4>${stage}<span class="n">${items.length}</span></h4>${items.map(s => {
      const a = byId[s.a]
      const d = deptById[a?.dept]
      const c = d?.color || '#7d8ea1'
      return `<div class="story" data-id="${s.id}" style="--p:${c}">
        <h5>${esc(s.t)}</h5>
        <div class="story-meta">
          <div class="av" style="--c:${c}">${a?.name.split(' ').map(w => w[0]).slice(0, 2).join('') || '?'}</div>
          <span>${esc(a?.name || '')}</span>
          <span class="tag" style="--c:${c}">${s.b}</span>
          ${s.src ? `<span class="tag src-tag" title="${esc(s.src)}">RSS</span>` : ''}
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
    toggle.textContent = p.running ? '⏸ रोक्नुहोस्' : '▶ अटो-पाइलट सुरु'
    toggle.classList.toggle('primary', p.running)
  }
  if (status) {
    status.textContent = p.running
      ? (p.busy ? '⚙️ काम गर्दै...' : '🟢 सक्रिय — बाँकी ' + p.remaining + ' स्टोरी')
      : '⚪ बन्द — बाँकी ' + p.remaining + ' स्टोरी'
  }
  if (logEl) {
    logEl.innerHTML = p.log.length
      ? p.log.map(e => `<div class="pilot-log-row"><span class="t">${e.time}</span><b>${esc(e.title).slice(0,46)}</b><span class="a">${esc(e.action)}</span></div>`).join('')
      : '<div class="pilot-log-empty">अटो-पाइलट लग यहाँ देखिन्छ।</div>'
  }
}

function fillDesksGrid() {
  const el = document.getElementById('desksGrid')
  if (!el) return
  el.innerHTML = DESKS.map(d=>`
    <div class="desk" style="--c:${d.color}">
      <div class="desk-top"><span class="d"></span><b>${d.name}</b><span class="pct">${d.done}/${d.target}</span></div>
      <div class="prog"><i style="width:${Math.round(d.done/d.target*100)}%"></i></div>
      <div class="sub"><span>प्रमुख: ${d.head}</span><span>${Math.round(d.done/d.target*100)}%</span></div>
      <div class="top-st">${d.top}</div>
    </div>
  `).join('')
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
  publish: renderPublishView
}

const afterRender = {
  overview: () => { fillServerStatus(); fillFrontPage(); fillBoardFeed(); fillBreaking(); fillLiveFeed(); fillDeskMini(); startLiveFeed(); },
  org: () => { document.querySelectorAll('.ceo-card,.person').forEach(el=>el.addEventListener('click',e=>{const id=e.currentTarget.dataset.id; if(id) openDrawer(renderAgentDrawer(byId[id]));})); },
  roster: () => {
    document.getElementById('rosterSearch').addEventListener('input',e=>{rosterQuery=e.target.value; switchView('roster');})
    document.querySelectorAll('.toolbar .fbtn[data-f]').forEach(b=>b.addEventListener('click',e=>{rosterFilter=e.currentTarget.dataset.f; switchView('roster');}))
    document.querySelectorAll('.roster .agent').forEach(el=>el.addEventListener('click',e=>{const id=e.currentTarget.dataset.id; if(id) openDrawer(renderAgentDrawer(byId[id]));}))
  },
  pipeline: () => {
    fillPipelineBoard()
    const toggle = document.getElementById('pilotToggle')
    const once = document.getElementById('pilotOnce')
    const clear = document.getElementById('pilotClear')
    if (toggle) toggle.addEventListener('click', () => {
      togglePilot()
      // re-render the bar area without full board reset
      refreshPilotBar()
    })
    if (once) once.addEventListener('click', () => { pilotTick(true) })
    if (clear) clear.addEventListener('click', () => { clearPilotLog(); refreshPilotBar() })

    // listen for pilot events to refresh board + bar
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
  desks: () => { fillDesksGrid(); },
  finance: () => {},
  board: () => {},
  news: () => {
    const mount = document.getElementById('newsMount')
    if (mount) mountNewsPanel(mount)
  },
  publish: () => { mountPublishView() }
}

function switchView(v) {
  currentView = v
  const navItems = document.querySelectorAll('.nav-item')
  navItems.forEach(n=>n.classList.toggle('on', n.dataset.view===v))
  const titles = {overview:'समाचार कक्ष अवलोकन',org:'संगठन संरचना',roster:'एजेन्ट रोस्टर',pipeline:'सम्पादकीय पाइपलाइन',desks:'डेस्क प्रगति',finance:'वित्त तथा राजस्व',board:'बोर्ड कक्ष',news:'लाइभ समाचार',publish:'प्रकाशित सामग्री'}
  document.getElementById('viewTitle').textContent = titles[v]
  const viewEl = document.getElementById('view')
  viewEl.innerHTML = renderers[v]()
  if (afterRender[v]) afterRender[v]()
}

/* ---------- live feed animation ---------- */
function startLiveFeed() {
  if (activityTimer) clearInterval(activityTimer)
  activityTimer = setInterval(() => {
    const feedEl = document.getElementById('liveFeed')
    if (!feedEl) return
    if (!FEED.length) return
    const f = FEED[rand(0,FEED.length-1)]
    const a = byId[f.a]
    const c = deptById[a?.dept]?.color || '#7d8ea1'
    const item = document.createElement('div')
    item.className = 'fi'
    item.innerHTML = `<div class="av" style="--c:${c}">${a?.name.split(' ').map(w=>w[0]).slice(0,2).join('')||'?'}</div><div class="body"><p>${f.t} <span class="tag" style="--c:${c}">${f.tag}</span></p><div class="meta">${a?.role||''}</div></div>`
    feedEl.prepend(item)
    if (feedEl.children.length > 20) feedEl.lastChild.remove()
  }, 7000)
}

/* ---------- clock & date ---------- */
function updateClock() {
  const el = document.getElementById('clock')
  if (!el) return
  const now = new Date()
  const hh = String(now.getHours()).padStart(2,'0')
  const mm = String(now.getMinutes()).padStart(2,'0')
  const ss = String(now.getSeconds()).padStart(2,'0')
  el.textContent = `${hh}:${mm}:${ss}`
}
setInterval(updateClock, 1000)
updateClock()

/* ---------- Nepali date (approx) ---------- */
const nepaliMonths = ['बैशाख','जेठ','असार','श्रावण','भदौ','असोज','कात्तिक','मंसिर','पुष','माघ','फाल्गुन','चैत्र']
const today = new Date()
const npYear = 2083
const npMonth = 8
const npDay = 12
document.getElementById('nepaliDate').textContent = `शनिबार, ${npDay} ${nepaliMonths[npMonth]} ${npYear}`

/* ---------- init ---------- */
function initApp() {
  const navItems = document.querySelectorAll('.nav-item')
  navItems.forEach(n=>n.addEventListener('click',()=>switchView(n.dataset.view)))

  const scrim = document.getElementById('scrim')
  const drawer = document.getElementById('drawer')
  const drClose = document.getElementById('drClose')
  scrim.addEventListener('click', closeDrawer)
  drClose.addEventListener('click', closeDrawer)

  initAuthUI()

  // Update nav agent count
  const navAgents = document.getElementById('nav-agents')
  if (navAgents) navAgents.textContent = AGENTS.length

  // Populate rail-foot from agents data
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

  /* ---------- keyboard shortcuts ---------- */
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return
    const map = { '1':'overview','2':'org','3':'roster','4':'pipeline','5':'desks','6':'finance','7':'board','8':'news','9':'publish' }
    if (map[e.key]) switchView(map[e.key])
    if (e.key === 'Escape') closeDrawer()
  })
}

// Export for main.js
export { initApp, switchView, toast }

// Make globally available for news panel
window.switchView = switchView
window.toast = toast