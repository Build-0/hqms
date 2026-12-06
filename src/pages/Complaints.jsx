import { ToolBar, ToolBtn, ExportBtn } from '../components/ui'
import { useEffect, useState } from 'react'
import * as api from '../lib/api'
import { DEFAULT_CATEGORIES, NATURES, DEPTS } from '../data/seedData'
import { metaOf } from '../lib/cats'
import { todayStr, addDaysStr, dmy, dm } from '../lib/dates'
import { toast } from '../lib/toast'
import { PhotoGrid, PhotoField } from '../components/Photos'
import Confirm from '../components/Confirm'
import { ReportModal, ComplaintsReport } from '../components/Reports'

const EMPTY = { date: '', room: '', category: '', tags: [], dept: '客房', nature: '投訴', source: 'wechat', guest_comment: '', actual_cause: '', correct_standard: '', improvement: '', ra: '', supervisor: '', photos: [] }
const SOURCES = ['wechat', 'Incident report', 'Guest comment', 'FO Mail', '總機', '其他']
const DEPT_LABEL = d => (d === '工程其他' ? '工程與其他' : d)
// 規則：內容含「新鮮污漬／新鮮血漬」的新記錄一律標濫訴
const FRESH_RE = /新鮮[^，。、]{0,6}(污漬|血漬)/
const roomNum = r => { const m = String(r || '').match(/\d+/); return m ? parseInt(m[0], 10) : 99999 }
// 相容：dept 欄未建立前，由舊的 nature=工程投訴 推斷部門
const deptOf = c => c.dept || (c.nature === '工程投訴' ? '工程其他' : '客房')
const natOf = c => (c.nature === '工程投訴' ? '投訴' : (c.nature || '投訴'))
// 房號 → 樓層（1208→12樓、320→3樓；無房號→null）
const floorOf = room => {
  const m = String(room || '').match(/\d{3,4}/)
  if (!m) return null
  return m[0].length === 4 ? parseInt(m[0].slice(0, 2), 10) : parseInt(m[0].slice(0, 1), 10)
}
// localStorage 在無痕模式等情況會丟錯，讀寫都包起來
const lsGet = k => { try { return localStorage.getItem(k) } catch { return null } }
const lsSet = (k, v) => { try { localStorage.setItem(k, v) } catch {} }
const shiftYm = (ym, d) => {
  const [y, m] = ym.split('-').map(Number)
  const t = new Date(y, m - 1 + d, 1)
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`
}

export default function Complaints() {
  const [list, setList] = useState([])
  const [cats, setCats] = useState(null)
  const [open, setOpen] = useState(null)
  const [form, setForm] = useState(null)    // null=關閉；{...欄位, id?}=新增/編輯
  const [ask, setAsk] = useState(null)      // 剛儲存的客房投訴 → 問是否設為明日重點
  const [confirmDel, setConfirmDel] = useState(null)
  const [deptF, setDeptF] = useState('全部')
  const [natureF, setNatureF] = useState('全部')
  const [catF, setCatF] = useState('全部')
  const [floorF, setFloorF] = useState('全部')
  const [vw, setVw] = useState('list')   // 手機分頁：list 記錄／stats 統計（兩個畫面分開，唔使捲好耐）
  const [allScope, setAllScope] = useState(true) // true=列表顯示全部月份（預設全部；切換月份或按「回到本月」才只看該月）
  const [srcF, setSrcF] = useState('全部')
  const [sortF, setSortF] = useState('最新')
  const [q, setQ] = useState('')
  const [report, setReport] = useState(false)
  const [ym, setYm] = useState(todayStr().slice(0, 7))
  // 統計欄：可拖動調寬（自動流成一/二/三列）、可整個收起
  const [pwPx, setPwPx] = useState(() => parseInt(lsGet('hqms_panelpx') || '380', 10))
  const [panelOpen, setPanelOpen] = useState(() => lsGet('hqms_panelopen') !== '0')
  const togglePanel = () => { setPanelOpen(!panelOpen); lsSet('hqms_panelopen', panelOpen ? '0' : '1') }
  const startDrag = e => {
    e.preventDefault()
    const startX = e.clientX, startW = pwPx
    const move = ev => {
      const w = Math.min(1100, Math.max(300, startW + ev.clientX - startX))
      setPwPx(w)
      lsSet('hqms_panelpx', String(w))
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  useEffect(() => { load() }, [])
  async function load() {
    try {
      const [c, k] = await Promise.all([api.listComplaints(), api.listCategories()])
      setList(c)
      setCats(k?.length ? k : DEFAULT_CATEGORIES)
    } catch (ex) { toast('讀取客訴失敗：' + ex.message) }
  }
  const allCats = cats || DEFAULT_CATEGORIES
  const catList = allCats.filter(k => k.for_complaints !== false) // 工具等只用於主題庫
  const m = name => metaOf(allCats, name)

  const today = todayStr()
  const yesterday = addDaysStr(-1)
  const hasSource = list.length > 0 && 'source' in list[0]
  const hasDept = list.length > 0 && 'dept' in list[0]
  const hasStaff = list.length > 0 && 'ra' in list[0]
  const hasTags = list.length > 0 && 'tags' in list[0]
  const catsOf = c => [...new Set([c.category, ...(c.tags || [])])].filter(Boolean) // 主分類＋附加標籤
  const mAll = list.filter(c => c.date.startsWith(ym))
  const cardRows = allScope ? list : mAll   // 預設跟「全部月份」；切換月份才只計該月
  // 部門統計組
  const groups = DEPTS.map(d => {
    const mine = cardRows.filter(c => deptOf(c) === d)
    return {
      d,
      y: list.filter(c => deptOf(c) === d && natOf(c) === '投訴' && c.date === yesterday).length,
      inv: mine.filter(c => natOf(c) === '投訴').length,
      ab: mine.filter(c => natOf(c) === '濫訴').length,
      total: mine.length,
    }
  })
  // 排行/樓層/選題：只計 客房×投訴；選了樓層時排行跟著樓層走
  const mCore = mAll.filter(c => deptOf(c) === '客房' && natOf(c) === '投訴')
  const floorScope = floorF === '全部' ? mCore : mCore.filter(c => {
    const f = floorOf(c.room)
    return floorF === (f === null ? '無房號' : `${f}`)
  })
  const rank = catList.map(k => ({ cat: k.name, n: floorScope.filter(c => catsOf(c).includes(k.name)).length }))
    .filter(r => r.n > 0).sort((a, b) => b.n - a.n)
  const maxN = rank[0]?.n || 1
  // 累計統計（全部月份）
  const allCore = list.filter(c => deptOf(c) === '客房' && natOf(c) === '投訴')
  const cumRank = allCats.map(k => ({ cat: k.name, n: allCore.filter(c => catsOf(c).includes(k.name)).length }))
    .filter(r => r.n > 0).sort((a, b) => b.n - a.n)
  const maxC = cumRank[0]?.n || 1
  const cumFloorCount = {}
  for (const c of allCore) {
    const f = floorOf(c.room)
    const key = f === null ? '無房號' : `${f}`
    cumFloorCount[key] = (cumFloorCount[key] || 0) + 1
  }
  const cumFloorRank = Object.entries(cumFloorCount).sort((a, b) => b[1] - a[1])
  const maxCF = cumFloorRank[0]?.[1] || 1
  // 涉事人員排行（只計客房投訴）：當月 / 累計 × 房務員 / 主管
  const rankBy = (rows, field, top = 12) => {
    const n = {}
    for (const c of rows) { const v = (c[field] || '').trim(); if (v) n[v] = (n[v] || 0) + 1 }
    const list = Object.entries(n).sort((a, b) => b[1] - a[1])
    return { rows: list.slice(0, top), max: list[0]?.[1] || 1, total: list.length }
  }
  const raRank = rankBy(mCore, 'ra')
  const supRank = rankBy(mCore, 'supervisor')
  const cumRaRank = rankBy(allCore, 'ra')
  const cumSupRank = rankBy(allCore, 'supervisor')
  // 選了分類時，樓層分佈跟著分類走
  const catScope = catF === '全部' ? mCore : mCore.filter(c => c.category === catF)
  const floorCount = {}
  for (const c of catScope) {
    const f = floorOf(c.room)
    const key = f === null ? '無房號' : `${f}`
    floorCount[key] = (floorCount[key] || 0) + 1
  }
  const floorRank = Object.entries(floorCount).sort((a, b) => b[1] - a[1])
  const maxF = floorRank[0]?.[1] || 1
  const floors = [...new Set(mAll.map(c => { const f = floorOf(c.room); return f === null ? '無房號' : `${f}` }))]
    .sort((a, b) => (parseInt(a) || 999) - (parseInt(b) || 999))
  const monthLabel = `${ym.slice(0, 4)}年${parseInt(ym.slice(5), 10)}月`

  const searching = q.trim().length > 0
  const wholeSpan = searching || allScope // 顯示全部月份
  const base = searching
    ? list.filter(c => [c.room, c.guest_comment, c.actual_cause, c.correct_standard, c.improvement, c.category, c.ra, c.supervisor].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
    : (allScope ? list : mAll)
  const isWechat = c => (c.source || '').trim().toLowerCase() === 'wechat'
  const shown = base
    .filter(c => deptF === '全部' || deptOf(c) === deptF)
    .filter(c => natureF === '全部' || natOf(c) === natureF)
    .filter(c => srcF === '全部' || (srcF === 'wechat' ? isWechat(c) : !isWechat(c)))
    .filter(c => catF === '全部' || catsOf(c).includes(catF))
    .filter(c => {
      if (searching || floorF === '全部') return true
      const f = floorOf(c.room)
      return floorF === (f === null ? '無房號' : `${f}`)
    })
    .slice()
    .sort((a, b) => {
      if (sortF === '最舊') return a.date.localeCompare(b.date)
      if (sortF === '房號低→高') return roomNum(a.room) - roomNum(b.room)
      if (sortF === '房號高→低') return roomNum(b.room) - roomNum(a.room)
      return b.date.localeCompare(a.date)
    })

  async function save() {
    const f = form
    if (!f.date) { toast('請填日期'); return }
    const payload = {
      date: f.date, room: f.room || '—', category: f.category || catList[0]?.name || '客房清潔',
      nature: f.nature || '投訴',
      guest_comment: f.guest_comment, actual_cause: f.actual_cause,
      correct_standard: f.correct_standard, improvement: f.improvement,
      photos: f.photos || [],
    }
    if (hasTags) payload.tags = (f.tags || []).filter(t => t && t !== payload.category)
    if (hasDept) payload.dept = f.dept || '客房'
    if (hasSource) payload.source = f.source || 'wechat'
    if (hasStaff) { payload.ra = (f.ra || '').trim(); payload.supervisor = (f.supervisor || '').trim() }
    // 規則：新記錄含「新鮮污漬/血漬」自動標濫訴
    let autoAbuse = false
    if (!f.id && payload.nature === '投訴' && FRESH_RE.test([payload.guest_comment, payload.actual_cause, payload.improvement].join(' '))) {
      payload.nature = '濫訴'
      autoAbuse = true
    }
    if (f.id) {
      await api.updateComplaint(f.id, payload)
      toast('已儲存修改')
    } else {
      const row = await api.addComplaint({ ...payload, shared: false, check_scheduled: false, recurred: false })
      if (autoAbuse) toast('內容含「新鮮污漬/血漬」，已按規則自動標為濫訴')
      else if (payload.nature === '投訴' && (payload.dept || '客房') === '客房') setAsk(row)
      else toast('已記錄（只有客房投訴會成為早會重點）')
    }
    setForm(null)
    load()
  }

  async function patch(c, p) {
    await api.updateComplaint(c.id, p)
    load()
  }

  async function askDone(yes) {
    if (yes) {
      await api.setFocus({ focus_date: addDaysStr(1), source: 'complaint', complaint_id: ask.id, topic_id: null })
      toast('已設為明日早會重點')
    } else {
      toast('已儲存至客訴記錄')
    }
    setAsk(null)
  }

  const F = (label, key, Type = 'input', props = {}) => (
    <div className="f-row">
      <label>{label}</label>
      {Type === 'textarea'
        ? <textarea value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} {...props} />
        : <input value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} {...props} />}
    </div>
  )

  return (
    <>
      {report && (() => {
        const scope = searching ? '搜尋全部月份' : allScope ? '全部' : monthLabel
        const fText = [scope, deptF !== '全部' && DEPT_LABEL(deptF), natureF !== '全部' && natureF, srcF !== '全部' && srcF, catF !== '全部' && catF, floorF !== '全部' && (floorF === '無房號' ? floorF : `${floorF} 樓`), searching && `搜尋「${q.trim()}」`].filter(Boolean).join(' · ')
        const core = shown.filter(c => deptOf(c) === '客房' && natOf(c) === '投訴')
        return (
          <ReportModal title="客訴報告" sub={`${fText} · 共 ${shown.length} 單`} onClose={() => setReport(false)}>
            <ComplaintsReport data={{
              inv: core.length, ab: shown.filter(c => natOf(c) === '濫訴').length, eng: shown.filter(c => deptOf(c) === '工程其他').length, total: shown.length,
              rank: (() => { const o = {}; for (const c of core) for (const k of catsOf(c)) o[k] = (o[k] || 0) + 1; return Object.entries(o).map(([cat, n]) => ({ cat, n })).sort((x, y) => y.n - x.n).slice(0, 12) })(),
              floorRank: (() => { const o = {}; for (const c of core) { const f = floorOf(c.room); const key = f === null ? '無房號' : `${f}`; o[key] = (o[key] || 0) + 1 } return Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, 12) })(),
              rows: shown.slice().sort((x, y) => y.date.localeCompare(x.date)).map(c => ({ photos: c.photos, date: c.date, room: c.room, category: c.category, tag: natOf(c) === '濫訴' ? '濫訴' : deptOf(c) === '工程其他' ? '工程' : '', guest_comment: c.guest_comment, improvement: c.improvement })),
            }} />
          </ReportModal>
        )
      })()}
      <ToolBar label={`共 ${shown.length} 單`}><ExportBtn onClick={() => setReport(true)} /></ToolBar>
      <div className="cx-ctl cx-vw">
        <div className="seg">
          <button className={vw === 'list' ? 'on' : ''} onClick={() => setVw('list')}>記錄</button>
          <button className={vw === 'stats' ? 'on' : ''} onClick={() => setVw('stats')}>統計</button>
        </div>
        <div className="seg">
          <button className={allScope ? 'on' : ''} onClick={() => { setAllScope(true); setFloorF('全部'); setCatF('全部') }}>全部</button>
          <button className={!allScope ? 'on' : ''} onClick={() => { setAllScope(false); setFloorF('全部') }}>按月份</button>
        </div>
      </div>
      <div className={`cx-grid ${panelOpen ? '' : 'closed'}`} style={{ '--panelw': `${pwPx}px` }}>
        {panelOpen && <div className={vw === 'stats' ? '' : 'vw-off'}>
          <div className="seg cx-seg-d" style={{ margin: '0 0 8px' }}>
            <button className={allScope ? 'on' : ''} onClick={() => { setAllScope(true); setFloorF('全部'); setCatF('全部') }}>全部</button>
            <button className={!allScope ? 'on' : ''} onClick={() => { setAllScope(false); setFloorF('全部') }}>按月份</button>
          </div>
          <div className="month-nav">
            <button style={allScope ? { visibility: 'hidden' } : undefined} onClick={() => { setYm(shiftYm(ym, -1)); setFloorF('全部'); setAllScope(false) }}>‹</button>
            <span className="m-label">{allScope ? '全部' : monthLabel}</span>
            <button style={allScope ? { visibility: 'hidden' } : undefined} onClick={() => { setYm(shiftYm(ym, 1)); setFloorF('全部'); setAllScope(false) }}>›</button>
            <button className="panel-w-btn" title="收起統計欄" onClick={togglePanel}>«</button>
          </div>
          <div className="dept-wrap">
            {groups.map(g => (
              <div className="card dept-card" key={g.d}>
                <div className="dc-head">
                  {g.d === '客房' ? '🛏️ 客房' : '🔧 工程與其他'}
                  <span className="dc-total">{g.total}</span>
                </div>
                <div className="dc-stats">
                  <div><b className={g.y ? 'warn' : ''}>{g.y}</b><span>昨日投訴</span></div>
                  <div><b>{g.inv}</b><span>{allScope ? '全部投訴' : '當月投訴'}</span></div>
                  <div><b style={{ color: 'var(--sub)' }}>{g.ab}</b><span>濫訴</span></div>
                </div>
              </div>
            ))}
            <div className="dept-sum">📊 {allScope ? '全部' : monthLabel}合計 <b>{cardRows.length}</b> 單</div>
          </div>

          <div className="cx-cards">
            {rank.length > 0 && (
              <div className="card">
                <h2>{monthLabel}{floorF !== '全部' ? ` · ${floorF === '無房號' ? floorF : `${floorF} 樓`}` : ''}分類排行<span style={{ fontSize: 11, color: 'var(--sub)', fontWeight: 400 }}>（只計客房投訴）</span></h2>
                {rank.map(r => {
                  const mm = m(r.cat)
                  return (
                    <div className={`bar-row click ${catF === r.cat ? 'sel' : ''}`} key={r.cat} onClick={() => { setAllScope(false); setCatF(catF === r.cat ? '全部' : r.cat) }}>
                      <span className="name">{mm.e} {r.cat}</span>
                      <div className="bar-track"><div className="bar-fill" style={{ width: `${(r.n / maxN) * 100}%`, background: mm.c }} /></div>
                      <span className="num">{r.n}</span>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="card">
              <h2>累計分類排行<span style={{ fontSize: 11, color: 'var(--sub)', fontWeight: 400 }}>（全部）</span></h2>
              <p style={{ fontSize: 12.5, lineHeight: 1.8, marginBottom: 8 }}>
                全部 <b style={{ fontSize: 15 }}>{list.length}</b> 單 ·
                客房投訴 <b>{allCore.length}</b> ·
                濫訴 <b style={{ color: 'var(--sub)' }}>{list.filter(c => natOf(c) === '濫訴').length}</b> ·
                工程 <b style={{ color: 'var(--blue)' }}>{list.filter(c => deptOf(c) === '工程其他').length}</b>
              </p>
              {cumRank.map(r => {
                const mm = m(r.cat)
                return (
                  <div className={`bar-row click ${catF === r.cat ? 'sel' : ''}`} key={r.cat} onClick={() => { const on = catF !== r.cat; setCatF(on ? r.cat : '全部'); setAllScope(on) }}>
                    <span className="name">{mm.e} {r.cat}</span>
                    <div className="bar-track"><div className="bar-fill" style={{ width: `${(r.n / maxC) * 100}%`, background: mm.c }} /></div>
                    <span className="num">{r.n}</span>
                  </div>
                )
              })}
            </div>

            {floorRank.length > 0 && (
              <div className="card">
                <h2>{monthLabel}{catF !== '全部' ? ` · ${catF}` : ''}樓層分佈<span style={{ fontSize: 11, color: 'var(--sub)', fontWeight: 400 }}>（只計客房投訴）</span></h2>
                {floorRank.map(([f, n]) => (
                  <div className={`bar-row click ${floorF === f ? 'sel' : ''}`} key={f} onClick={() => { setAllScope(false); setFloorF(floorF === f ? '全部' : f) }}>
                    <span className="name">{f === '無房號' ? f : `${f} 樓`}</span>
                    <div className="bar-track"><div className="bar-fill" style={{ width: `${(n / maxF) * 100}%`, background: 'var(--accent)' }} /></div>
                    <span className="num">{n}</span>
                  </div>
                ))}
              </div>
            )}

            {cumFloorRank.length > 0 && (
              <div className="card">
                <h2>累計樓層分佈<span style={{ fontSize: 11, color: 'var(--sub)', fontWeight: 400 }}>（全部）</span></h2>
                {cumFloorRank.map(([f, n]) => (
                  <div className={`bar-row click ${floorF === f ? 'sel' : ''}`} key={f} onClick={() => { const on = floorF !== f; setFloorF(on ? f : '全部'); setAllScope(on) }}>
                    <span className="name">{f === '無房號' ? f : `${f} 樓`}</span>
                    <div className="bar-track"><div className="bar-fill" style={{ width: `${(n / maxCF) * 100}%`, background: 'var(--blue)' }} /></div>
                    <span className="num">{n}</span>
                  </div>
                ))}
              </div>
            )}

            {[
              { key: 'ra-m', title: `${monthLabel}涉事房務員`, r: raRank, color: 'var(--amber)' },
              { key: 'sup-m', title: `${monthLabel}涉事主管`, r: supRank, color: '#a3599b' },
              { key: 'ra-c', title: '累計涉事房務員', r: cumRaRank, color: 'var(--amber)', cum: true },
              { key: 'sup-c', title: '累計涉事主管', r: cumSupRank, color: '#a3599b', cum: true },
            ].filter(x => x.r.rows.length > 0).map(x => (
              <div className="card" key={x.key}>
                <h2>{x.title}<span style={{ fontSize: 11, color: 'var(--sub)', fontWeight: 400 }}>
                  （{x.cum ? '全部' : '只計客房投訴'}{x.r.total > x.r.rows.length ? `，前${x.r.rows.length}／共${x.r.total}人` : `，共${x.r.total}人`}）
                </span></h2>
                {x.r.rows.map(([name, n]) => (
                  <div className="bar-row click" key={name} onClick={() => setQ(q === name ? '' : name)}>
                    <span className="name">{name}</span>
                    <div className="bar-track"><div className="bar-fill" style={{ width: `${(n / x.r.max) * 100}%`, background: x.color }} /></div>
                    <span className="num">{n}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>}

        {panelOpen && <div className="cx-divider" onPointerDown={startDrag} title="拖動調整統計欄寬度" />}

        <div className={vw === 'list' ? '' : 'vw-off'}>
          <div className="cx-scope-m">
            {!allScope && (
              <div className="month-nav" style={{ marginBottom: 8 }}>
                <button onClick={() => { setYm(shiftYm(ym, -1)); setFloorF('全部'); setAllScope(false) }}>‹</button>
                <span className="m-label">{monthLabel}</span>
                <button onClick={() => { setYm(shiftYm(ym, 1)); setFloorF('全部'); setAllScope(false) }}>›</button>
              </div>
            )}
          </div>
          {!panelOpen && (
            <button className="panel-reopen" onClick={togglePanel} title="展開統計欄">» 統計</button>
          )}
          <h2 style={{ margin: '2px 4px 8px' }}>
            客訴記錄
            <span style={{ fontSize: 11.5, color: 'var(--sub)', fontWeight: 400 }}>
              （{searching ? '搜尋全部月份' : allScope ? '全部' : monthLabel} · {shown.length} 筆）
            </span>
            {allScope && !searching && <button className="linky" style={{ fontSize: 12 }} onClick={() => { setAllScope(false); setCatF('全部'); setFloorF('全部') }}>↩ 回到{monthLabel}</button>}
          </h2>
          <div className="fstk">
          <input className="search-inp" placeholder="🔍 搜尋房號或內容（跨全部月份）" value={q} onChange={e => setQ(e.target.value)} />
          <div className="cx-flt-m df-grid3">
            <select className="df-sel" value={deptF} onChange={e => setDeptF(e.target.value)}>
              <option value="全部">部門</option><option value="客房">🛏️ 客房</option><option value="工程其他">🔧 工程與其他</option>
            </select>
            <select className="df-sel" value={catF} onChange={e => setCatF(e.target.value)}>
              <option value="全部">分類</option>{catList.map(k => <option key={k.name} value={k.name}>{k.emoji} {k.name}</option>)}
            </select>
            <select className="df-sel" value={floorF} onChange={e => setFloorF(e.target.value)} disabled={searching || floors.length <= 1}>
              <option value="全部">樓層</option>{floors.map(f => <option key={f} value={f}>{f === '無房號' ? f : `${f} 樓`}</option>)}
            </select>
          </div>
          <div className="chips cx-flt-d">
            {['全部', ...DEPTS].map(d => (
              <button key={d} className={`chip ${deptF === d ? 'on' : ''}`} onClick={() => setDeptF(d)}>{d === '工程其他' ? '🔧 工程與其他' : d === '客房' ? '🛏️ 客房' : d}</button>
            ))}
            {NATURES.map(n => (
              <button key={n} className={`chip ${natureF === n ? 'on' : ''}`} onClick={() => setNatureF(natureF === n ? '全部' : n)}>{n}</button>
            ))}
            {hasSource && ['wechat', '其它'].map(s => (
              <button key={s} className={`chip ${srcF === s ? 'on' : ''}`} onClick={() => setSrcF(srcF === s ? '全部' : s)}>{s === 'wechat' ? '💬 wechat' : '📋 其它來源'}</button>
            ))}
          </div>
          </div>
          <div className="cx-flt-m df-grid3" style={{ margin: '0 0 8px' }}>
            <select className="df-sel" value={natureF} onChange={e => setNatureF(e.target.value)}>
              <option value="全部">性質</option>{NATURES.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            <select className="df-sel" value={srcF} onChange={e => setSrcF(e.target.value)} disabled={!hasSource}>
              <option value="全部">來源</option><option value="wechat">💬 wechat</option><option value="其它">📋 其它來源</option>
            </select>
            <select className="df-sel" value={sortF} onChange={e => setSortF(e.target.value)}>
              {['最新', '最舊', '房號低→高', '房號高→低'].map(x => <option key={x} value={x}>{x}</option>)}
            </select>
          </div>
          <div className="chips cx-flt-d">
            <button className={`chip ${catF === '全部' ? 'on' : ''}`} onClick={() => setCatF('全部')}>全部分類</button>
            {catList.map(k => (
              <button key={k.name} className={`chip ${catF === k.name ? 'on' : ''}`} onClick={() => setCatF(k.name)}>{k.emoji} {k.name}</button>
            ))}
          </div>
          {!searching && floors.length > 1 && (
            <div className="chips cx-flt-d">
              <button className={`chip ${floorF === '全部' ? 'on' : ''}`} onClick={() => setFloorF('全部')}>全部樓層</button>
              {floors.map(f => (
                <button key={f} className={`chip ${floorF === f ? 'on' : ''}`} onClick={() => setFloorF(f)}>{f === '無房號' ? f : `${f} 樓`}</button>
              ))}
            </div>
          )}
          <div className="chips cx-flt-d">
            {['最新', '最舊', '房號低→高', '房號高→低'].map(s => (
              <button key={s} className={`chip ${sortF === s ? 'on' : ''}`} onClick={() => setSortF(s)}>
                {s.startsWith('房號') ? `🚪 ${s}` : `🕐 ${s}`}
              </button>
            ))}
          </div>
          {shown.length === 0 && <div className="note">{searching ? '搜尋不到相關記錄' : `${monthLabel}沒有符合篩選的記錄`}</div>}
          {shown.map(c => {
            const mm = m(c.category)
            const eng = deptOf(c) === '工程其他'
            const abuse = natOf(c) === '濫訴'
            return (
              <div className="c-item" key={c.id} style={abuse ? { opacity: .8 } : undefined}>
                <div className="c-head" onClick={() => setOpen(open === c.id ? null : c.id)}>
                  <span className="badge" style={{ background: mm.s, color: mm.c }}>{mm.e} {c.category}</span>
                  {(c.tags || []).filter(t => t !== c.category).map(t => { const tm = m(t); return <span key={t} className="badge" style={{ background: tm.s, color: tm.c, opacity: .85 }}>{tm.e} {t}</span> })}
                  {eng && <span className="badge b-blue">🔧 工程</span>}
                  {abuse && <span className="badge b-gray">🚫 濫訴</span>}
                  <span className="room">{c.room}</span>
                  {c.photos?.length > 0 && <span className="ph-count">📷{c.photos.length}</span>}
                  <span className="cdate" style={{ fontSize: 11, color: 'var(--sub)' }}>{wholeSpan ? dmy(c.date) : dm(c.date)}</span>
                  <span className="desc">{c.guest_comment}</span>
                  <button className="row-ico" onClick={e => { e.stopPropagation(); setForm({ ...EMPTY, ...c, dept: deptOf(c), nature: natOf(c) }) }}>✏️</button>
                  <button className="row-ico del" onClick={e => { e.stopPropagation(); setConfirmDel(c) }}>🗑</button>
                </div>
                {open === c.id && (
                  <div className="c-body">
                    <div className="kv"><span className="k">客人反映</span><span className="v">{c.guest_comment}</span></div>
                    {hasSource && <div className="kv"><span className="k">來源</span><span className="v">{c.source || '—'}</span></div>}
                    <div className="kv"><span className="k">實際原因</span><span className="v">{c.actual_cause || '—'}</span></div>
                    <div className="kv"><span className="k">正確標準</span><span className="v">{c.correct_standard || '—'}</span></div>
                    <div className="kv"><span className="k">改善措施</span><span className="v">{c.improvement || '—'}</span></div>
                    {hasStaff && (c.ra || c.supervisor) && (
                      <div className="kv"><span className="k">涉事人員</span><span className="v">
                        {c.ra ? `房務員 ${c.ra}` : ''}{c.ra && c.supervisor ? ' · ' : ''}{c.supervisor ? `主管 ${c.supervisor}` : ''}
                      </span></div>
                    )}
                    <PhotoGrid photos={c.photos} />
                    {hasDept && (
                      <div className="seg">
                        {DEPTS.map(d => (
                          <button key={d} className={`chip ${deptOf(c) === d ? 'on' : ''}`}
                            onClick={() => deptOf(c) !== d && patch(c, { dept: d })}>{DEPT_LABEL(d)}</button>
                        ))}
                      </div>
                    )}
                    <div className="seg">
                      {NATURES.map(n => (
                        <button key={n} className={`chip ${natOf(c) === n ? 'on' : ''}`}
                          onClick={() => natOf(c) !== n && patch(c, { nature: n })}>{n}</button>
                      ))}
                    </div>
                    <div className="cx-body-acts">
                      <button className="mini" onClick={() => setForm({ ...EMPTY, ...c, dept: deptOf(c), nature: natOf(c) })}>✏️ 編輯</button>
                      <button className="mini danger" onClick={() => setConfirmDel(c)}>🗑 刪除</button>
                    </div>
                    <button className={`toggle-row ${c.shared ? 'on' : ''}`} onClick={() => patch(c, { shared: !c.shared })}>
                      📣 已於早會分享<span className="tg-state">{c.shared ? '✓ 是' : '未'}</span>
                    </button>
                    <button className={`toggle-row ${c.check_scheduled ? 'on' : ''}`} onClick={() => patch(c, { check_scheduled: !c.check_scheduled })}>
                      👁 已排主管重點檢查<span className="tg-state">{c.check_scheduled ? '✓ 是' : '未'}</span>
                    </button>
                    {deptOf(c) === '客房' && natOf(c) === '投訴' && (
                      <button className="toggle-row" onClick={async () => {
                        await api.setFocus({ focus_date: addDaysStr(1), source: 'complaint', complaint_id: c.id, topic_id: null })
                        toast('已設為明日早會重點')
                      }}>📌 設為明日早會重點<span className="tg-state">›</span></button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
          <div className="note">排行、樓層與早會選題只計「客房 × 投訴」；濫訴與工程另計數量作參考</div>
        </div>
      </div>

      <button className="fab" onClick={() => setForm({ ...EMPTY, date: today, category: catList[0]?.name || '' })}>＋</button>

      {form && (
        <div className="modal" onClick={e => { if (e.target === e.currentTarget) setForm(null) }}>
          <div className="sheet">
            <h2>{form.id ? '編輯客訴記錄' : '新增客訴記錄'}</h2>
            {hasDept && (
              <div className="f-row">
                <label>部門</label>
                <div className="seg" style={{ marginTop: 0 }}>
                  {DEPTS.map(d => (
                    <button key={d} className={`chip ${form.dept === d ? 'on' : ''}`}
                      onClick={() => setForm({ ...form, dept: d })}>{d}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="f-row">
              <label>性質</label>
              <div className="seg" style={{ marginTop: 0 }}>
                {NATURES.map(n => (
                  <button key={n} className={`chip ${form.nature === n ? 'on' : ''}`}
                    onClick={() => setForm({ ...form, nature: n })}>{n === '投訴' ? '✓ 投訴（真實問題）' : '🚫 濫訴（不合理）'}</button>
                ))}
              </div>
            </div>
            {F('日期', 'date', 'input', { type: 'date' })}
            {F('房號', 'room', 'input', { placeholder: '例：1208' })}
            {hasSource && (
              <div className="f-row">
                <label>來源</label>
                <select value={form.source || 'wechat'} onChange={e => setForm({ ...form, source: e.target.value })}>
                  {SOURCES.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
            )}
            <div className="f-row">
              <label>主分類</label>
              <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
                {catList.map(k => <option key={k.name} value={k.name}>{k.emoji} {k.name}</option>)}
              </select>
            </div>
            {hasTags && (
              <div className="f-row">
                <label>其他相關分類（可多選，用於同時涉及多類的投訴）</label>
                <div className="chips" style={{ flexWrap: 'wrap', overflowX: 'visible' }}>
                  {catList.filter(k => k.name !== form.category).map(k => {
                    const on = (form.tags || []).includes(k.name)
                    return <button key={k.name} className={`chip ${on ? 'on' : ''}`}
                      onClick={() => setForm({ ...form, tags: on ? form.tags.filter(t => t !== k.name) : [...(form.tags || []), k.name] })}>{k.emoji} {k.name}</button>
                  })}
                </div>
              </div>
            )}
            {F('客人反映內容', 'guest_comment', 'textarea', { placeholder: '客人說了什麼…' })}
            {F('實際原因', 'actual_cause', 'textarea', { placeholder: '查證後的真正原因…' })}
            {F('正確標準', 'correct_standard', 'textarea', { placeholder: '應該怎麼做…' })}
            {F('改善措施', 'improvement', 'textarea', { placeholder: '採取了什麼行動…' })}
            {hasStaff && (
              <div style={{ display: 'flex', gap: 10 }}>
                <div style={{ flex: 1 }}>{F('涉事房務員', 'ra', 'input', { placeholder: '例：Sammi' })}</div>
                <div style={{ flex: 1 }}>{F('涉事主管', 'supervisor', 'input', { placeholder: '例：Irene' })}</div>
              </div>
            )}
            <PhotoField label="現場相片（早會展示用）" photos={form.photos} onChange={p => setForm({ ...form, photos: p })} />
            <button className="btn" onClick={save}>儲存</button>
            <button className="btn ghost" onClick={() => setForm(null)}>取消</button>
          </div>
        </div>
      )}

      {ask && (
        <div className="modal">
          <div className="sheet center">
            <h2 style={{ marginBottom: 6 }}>已儲存 ✓</h2>
            <p style={{ fontSize: 13.5, color: 'var(--sub)', lineHeight: 1.6, marginBottom: 14 }}>
              要把這宗客訴設為<b style={{ color: 'var(--ink)' }}>明日早會的品質重點</b>嗎？系統會自動產生重點卡。
            </p>
            <button className="btn" onClick={() => askDone(true)}>設為明日重點</button>
            <button className="btn ghost" onClick={() => askDone(false)}>先不用</button>
          </div>
        </div>
      )}

      {confirmDel && (
        <Confirm
          text={`${dmy(confirmDel.date)} · ${confirmDel.room} 房「${confirmDel.guest_comment}」的記錄會被永久刪除。`}
          onConfirm={async () => { await api.deleteComplaint(confirmDel.id); setConfirmDel(null); setOpen(null); toast('已刪除記錄'); load() }}
          onCancel={() => setConfirmDel(null)}
        />
      )}
    </>
  )
}
