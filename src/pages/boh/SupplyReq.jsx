import { useEffect, useMemo, useState } from 'react'
import * as api from '../../lib/api'
import { toast } from '../../lib/toast'
import Confirm from '../../components/Confirm'
import { num, today } from './shared'
import { SUP_FLOORS } from '../../lib/accounts'
import { useCrumb, useBack } from '../../lib/nav'

// 客房物資領用單：跟紙單一樣——每個品牌一張清單（歐舒丹／LINE FRIENDS／葡京人／通用物資），再揀樓層。
// 可一次填多個樓層：每層（及清單）的數量分開保留，最後一次提交，每層各成一張單。
// 數量按紙單單位（箱／盒／捆…）填，系統按規格乘返件數扣庫存。整張單同一個 batch_id，可整張撤銷。
const GEN = '通用物資'   // 可與任何一間酒店的清單同時選用
const SHEETS = ['歐舒丹', 'LINE FRIENDS', '葡京人', GEN]
const FLOORS = ['3樓', '4樓', '5樓', '6樓', '7樓', '8樓', '9樓', '10樓', '11樓', '12樓', '公共區域', '其他']
const SEP = '｜'
// 樓層所屬酒店：領通用物資時按樓層自動記在該酒店名下，毋須另行選擇
const hotelOf = f => { const n = parseInt(f, 10); return n === 3 ? 'LINE FRIENDS' : n >= 4 && n <= 10 ? '葡京人' : n >= 11 && n <= 12 ? '歐舒丹' : '' }
const newBatch = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'b' + Date.now() + Math.random().toString(36).slice(2, 8))
const fmtTime = iso => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
const fmt = n => Number(n).toLocaleString('en-US')

// 樓層主管預設揀返自己負責嘅樓層
export const floorOf = s => { const f = s && SUP_FLOORS[s.id || s.key]; return f && f.length === 1 ? f[0] + '樓' : '' }

export default function SupplyReq({ who, canEdit, canSubmit, defFloor = '' }) {
  const [view, setView] = useState('form')            // form／hist
  useCrumb(view === 'hist' ? '領用記錄' : '填領用單', 3)
  useBack(view === 'hist', () => setView('form'), 3)
  const [sup, setSup] = useState(null)
  const [tpl, setTpl] = useState([])
  const [hist, setHist] = useState(null)
  const [picks, setPicks] = useState([])              // 已剔選的配貨清單（可多選）
  const [openPick, setOpenPick] = useState(false)     // 清單下拉面板
  const [floor, setFloor] = useState(defFloor)
  // 未提交的內容（存在本機，離開畫面亦不會遺失）
  const store = 'supreq_draft_' + (who || '')
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem(store)) || {} } catch { return {} } }, [store])
  const [draft, setDraft] = useState(() => Object.fromEntries(Object.values(saved.draft || {}).map(d => [JSON.stringify([d.floor, d.sid]), { floor: d.floor, sid: d.sid, from: d.from ?? (d.gen ? GEN : d.sheet || ''), pack: d.pack, unit: d.unit, q: d.q }])))   // [樓層,物品] → { floor,sid,from,pack,unit,q }
  const [notes, setNotes] = useState(saved.notes || {})   // 樓層 → 備註（每層領用人可能不同）
  useEffect(() => { try { localStorage.setItem(store, JSON.stringify({ draft, notes })) } catch { /* 無法儲存時照常使用 */ } }, [store, draft, notes])
  const [extra, setExtra] = useState([])              // 今次額外加入（唔入清單）嘅物品 id
  const [tplEdit, setTplEdit] = useState(false)
  const [pick, setPick] = useState(false)
  const [pq, setPq] = useState('')
  const [cfg, setCfg] = useState(null)                // 加入／修改清單項目：{ supply, tplId, pack, unit }
  const [rq, setRq] = useState('')                  // 搜尋清單
  const [prev, setPrev] = useState(false)             // 提交前預覽
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(null)              // 展開嘅記錄 batch_id
  const [undo, setUndo] = useState(null)
  const [drop, setDrop] = useState(null)              // 待確認移除的已填樓層
  const [now, setNow] = useState(() => Date.now())    // 填表時間（顯示用；實際以提交一刻為準）
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t) }, [])

  const loadSup = () => api.dbSelect('supplies', { cols: 'id,name,category,unit,stock,status', order: 'sort_order' }).then(setSup).catch(ex => { toast('讀取物資失敗：' + ex.message); setSup(p => p || []) })
  const loadTpl = () => api.dbSelect('supply_req_tpl', { order: 'sort_order' }).then(setTpl).catch(ex => { toast('讀取清單失敗：' + ex.message); setTpl(p => p || []) })
  const loadHist = () => api.dbSelectBatches().then(setHist).catch(ex => { toast('讀取記錄失敗：' + ex.message); setHist(p => p || []) })
  useEffect(() => { loadSup(); loadTpl() }, [])
  useEffect(() => { if (view === 'hist') loadHist() }, [view])

  const byId = useMemo(() => Object.fromEntries((sup || []).map(s => [s.id, s])), [sup])
  const sheets = [...SHEETS, ...new Set(tpl.map(t => t.sheet).filter(f => !SHEETS.includes(f)))]
  const sel = sheets.filter(f => picks.includes(f))          // 已選清單（按固定次序）
  const label = sel.join('＋')
  const editSheet = sel.length === 1 ? sel[0] : ''           // 編輯清單時只可選一個
  const rowsOf = f => tpl.filter(t => t.sheet === f && byId[t.supply_id]).sort((a, b) => a.sort_order - b.sort_order)
    .map(t => ({ key: 't' + t.id, tplId: t.id, sid: t.supply_id, pack: t.pack || 1, unit: t.unit_label || byId[t.supply_id].unit, spec: t.spec, from: f }))
  // 合併已選清單：同一物品只列一次，酒店清單的規格優先；只選通用物資時，規格仍跟返該樓層所屬酒店
  const floorHotelRows = hotelOf(floor) ? rowsOf(hotelOf(floor)) : []
  const merged = new Map()
  for (const f of [...sel.filter(x => x !== GEN), ...sel.filter(x => x === GEN)]) {
    for (const r of rowsOf(f)) {
      if (merged.has(r.sid)) continue
      const h = f === GEN && floorHotelRows.find(x => x.sid === r.sid)
      merged.set(r.sid, h ? { ...r, pack: h.pack, unit: h.unit, spec: h.spec } : r)
    }
  }
  const tplRows = tplEdit ? rowsOf(editSheet) : [...merged.values()]
  const lines = Object.entries(draft).filter(([, d]) => num(d.q) > 0 && byId[d.sid]).map(([k, d]) => ({ ...d, k }))
  const here = lines.filter(d => d.floor === floor)
  const extraRows = tplEdit ? [] : [...new Set([...extra, ...(sel.length ? here.map(d => d.sid) : [])])].filter(id => !merged.has(id) && byId[id]).map(id => ({ key: 'x' + id, sid: id, pack: 1, unit: byId[id].unit, spec: '', from: '' }))
  const dkey = sid => JSON.stringify([floor, sid])
  // 已填的項目以填寫當時的規格為準，避免換清單後箱數對應的件數改變
  const rows = [...tplRows, ...extraRows].map(r => { const d = !tplEdit && draft[dkey(r.sid)]; return d && d.pack !== r.pack ? { ...r, pack: d.pack, unit: d.unit, spec: `${d.pack}pcs/${d.unit}` } : r })
  const qtyOf = sid => draft[dkey(sid)]?.q ?? ''
  const setQ = (r, q) => setDraft(p => {
    const n = { ...p }
    if (q === '') delete n[dkey(r.sid)]
    else n[dkey(r.sid)] = { floor, sid: r.sid, from: p[dkey(r.sid)]?.from ?? r.from, pack: r.pack, unit: r.unit, q }
    return n
  })
  const pcs = d => num(d.q) * d.pack
  const used = {}                                          // 每件物品在所有樓層合共要扣的件數
  for (const d of lines) used[d.sid] = (used[d.sid] || 0) + pcs(d)
  // 按樓層分組：每層提交後各成一張領用單
  const groups = FLOORS.filter(f => lines.some(d => d.floor === f)).map(f => {
    const items = lines.filter(d => d.floor === f)
    const froms = sheets.filter(x => items.some(d => d.from === x))
    const label = froms.length === 1 && froms[0] === GEN && hotelOf(f) ? `${hotelOf(f)}（${GEN}）` : froms.join('＋') || '其他物品'
    return { k: f, floor: f, label, froms, items }
  })
  function goGroup(g) { setPicks(g.froms.length ? g.froms : picks); setFloor(g.floor); setExtra([]); setRq(''); setTplEdit(false) }
  const dropGroup = g => setDraft(p => Object.fromEntries(Object.entries(p).filter(([, d]) => d.floor !== g.floor)))
  const rqt = rq.trim().toLowerCase()
  const shown = rqt ? rows.filter(r => [byId[r.sid].name, byId[r.sid].category, r.spec].join(' ').toLowerCase().includes(rqt)) : rows

  function togglePick(f) {
    setTplEdit(false); setExtra([]); setRq('')   // 已填數量按樓層保留在 draft
    setPicks(p => (p.includes(f) ? p.filter(x => x !== f) : [...p, f]))
  }

  async function saveCfg() {
    const pack = Math.max(1, num(cfg.pack)), unit = (cfg.unit || '').trim() || '件'
    try {
      if (cfg.tplId) await api.dbUpdate('supply_req_tpl', cfg.tplId, { pack, unit_label: unit, spec: `${pack}pcs/${unit}` })
      else await api.dbInsertMany('supply_req_tpl', [{ sheet: editSheet, supply_id: cfg.supply.id, sort_order: tpl.filter(t => t.sheet === editSheet).length + 1, pack, unit_label: unit, spec: `${pack}pcs/${unit}` }])
      setCfg(null); await loadTpl()
    } catch (ex) { toast('儲存失敗：' + ex.message) }
  }
  function addPick(s) {
    setPick(false); setPq('')
    if (tplEdit) setCfg({ supply: s, tplId: null, pack: 1, unit: s.unit })
    else if (!rows.some(r => r.sid === s.id)) setExtra([...extra, s.id])
  }
  async function removeTpl(r) {
    if (!r.tplId) { setExtra(extra.filter(x => x !== r.sid)); return }
    try { await api.dbDelete('supply_req_tpl', r.tplId); await loadTpl() } catch (ex) { toast('移除失敗：' + ex.message) }
  }
  async function copyFrom(src) {
    if (!src) return
    const items = tpl.filter(t => t.sheet === src).sort((a, b) => a.sort_order - b.sort_order).filter(t => !tplRows.some(r => r.sid === t.supply_id))
    if (!items.length) { toast('該單沒有可複製的清單'); return }
    try { await api.dbInsertMany('supply_req_tpl', items.map((t, i) => ({ sheet: editSheet, supply_id: t.supply_id, sort_order: tplRows.length + i + 1, pack: t.pack, unit_label: t.unit_label, spec: t.spec }))); await loadTpl(); toast(`已複製 ${items.length} 項`) } catch (ex) { toast('複製失敗：' + ex.message) }
  }

  async function submit() {
    if (busy || !lines.length) return
    setBusy(true)
    try {
      const rowsOut = groups.flatMap(g => {
        const batch = newBatch(), memo = (notes[g.floor] || '').trim()
        return g.items.map(d => ({ supply_id: d.sid, kind: 'out', qty: pcs(d), happened_on: today(), note: ['領用單', g.label, g.floor, d.pack > 1 ? `${num(d.q)}${d.unit}×${d.pack}` : '', memo].join(SEP), by_name: who || '', batch_id: batch }))
      })
      await api.dbInsertMany('supply_moves', rowsOut)   // 一次寫入：全部成功或全部不寫入
      toast(`已提交 ${groups.length} 張領用單，共扣減 ${lines.length} 項庫存`)
      setPrev(false); setDraft({}); setNotes({}); setExtra([]); loadSup()
    } catch (ex) { toast('提交失敗：' + ex.message) }
    setBusy(false)
  }
  async function doUndo(b) {
    try { await api.dbDeleteBatch(b); toast('已撤銷整張單，庫存已還原'); setUndo(null); setOpen(null); loadHist(); loadSup() } catch (ex) { toast('撤銷失敗：' + ex.message) }
  }

  const batches = useMemo(() => {
    const m = new Map()
    for (const r of hist || []) { if (!m.has(r.batch_id)) m.set(r.batch_id, []); m.get(r.batch_id).push(r) }
    return [...m.entries()].map(([id, rs]) => ({ id, rows: rs, head: rs[0], parts: (rs[0].note || '').split(SEP) }))
  }, [hist])

  if (!sup) return <div className="note">載入中…</div>
  const pickList = sup.filter(s => s.status !== '停用' && !rows.some(r => r.sid === s.id) && (!pq.trim() || [s.name, s.category].join(' ').toLowerCase().includes(pq.trim().toLowerCase())))

  return (
    <>
      {canEdit && (
      <div className="chips" style={{ margin: '4px 0 8px', alignItems: 'center' }}>
        <button className="chip" onClick={() => setView(view === 'form' ? 'hist' : 'form')}>{view === 'form' ? '領用記錄 ›' : '‹ 返回填單'}</button>
        {view === 'form' && sel.length > 0 && canEdit && (
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
            {tplEdit && (
              <select className="df-sel" value="" onChange={e => copyFrom(e.target.value)} style={{ maxWidth: 170 }}>
                <option value="">複製其他清單…</option>
                {sheets.filter(f => f !== editSheet && tpl.some(t => t.sheet === f)).map(f => <option key={f} value={f}>{f}</option>)}
              </select>
            )}
            <button className={`chip ${tplEdit ? 'on' : ''}`} onClick={() => { if (!tplEdit && !editSheet) return toast('編輯清單時請只選一個清單'); setTplEdit(!tplEdit) }}>{tplEdit ? '完成編輯' : '⚙ 編輯清單'}</button>
          </span>
        )}
      </div>
      )}

      {view === 'form' && (
        <>
          {!canSubmit && <p className="note" style={{ textAlign: 'left' }}>目前帳號只可查看，不能提交領用單</p>}
          <p className="req-time"><span>填表時間</span><b>{fmtTime(now)}</b></p>
          <div className="req-pick">
            <div className="ms">
              <button type="button" className="df-sel ms-btn" aria-expanded={openPick} onClick={() => setOpenPick(!openPick)}>
                <span>{sel.length ? label : '配貨清單'}</span><i>▾</i>
              </button>
              {openPick && (
                <>
                  <div className="ms-back" onClick={() => setOpenPick(false)} />
                  <div className="ms-pop">
                    {sheets.map(f => (
                      <button type="button" key={f} role="checkbox" aria-checked={picks.includes(f)} className={picks.includes(f) ? 'on' : ''} onClick={() => togglePick(f)}>
                        <i>{picks.includes(f) ? '✓' : ''}</i>{f}
                      </button>
                    ))}
                    <button type="button" className="ms-done" onClick={() => setOpenPick(false)}>完成</button>
                  </div>
                </>
              )}
            </div>
            <select className="df-sel" aria-label="樓層" value={floor} onChange={e => { setFloor(e.target.value); setExtra([]); setRq('') }}>
              <option value="">樓層</option>
              {FLOORS.map(f => <option key={f} value={f}>{f}{groups.some(g => g.floor === f) ? '　✓' : ''}</option>)}
            </select>
          </div>
          {groups.length > 0 && !tplEdit && (
            <>
              <div className="bh-grp">已填未提交<span>{groups.length}</span></div>
              <div className="bh-batches" style={{ marginBottom: 8 }}>
                {groups.map(g => (
                  <div key={g.k} className="bh-b" style={{ alignItems: 'center', gap: 8, cursor: 'pointer' }} onClick={() => goGroup(g)}>
                    <span style={{ flex: 1, minWidth: 0 }}><b>{g.floor}　{g.label}</b><small style={{ display: 'block', color: 'var(--sub)' }}>{g.items.length} 項　點按修改</small></span>
                    {canSubmit && <button className="linky" style={{ color: 'var(--red)' }} onClick={e => { e.stopPropagation(); setDrop(g) }}>移除</button>}
                  </div>
                ))}
              </div>
            </>
          )}
          {sel.length === 0 && <div className="note">請先選擇配貨清單及樓層</div>}
          {sel.length > 0 && (
            <>
              <div className="bh-grp">{label} 配貨清單<span>{rows.length}</span></div>
                            {tplEdit && <p className="note" style={{ textAlign: 'left', margin: '0 0 6px' }}>編輯中：{editSheet} 清單</p>}
              {rows.length === 0 && <div className="note">{canEdit ? '此單尚無清單，請按右上角「⚙ 編輯清單」，再按右下角「＋」加入物品，或複製其他清單' : '此單尚無清單，請聯絡倉管'}</div>}
              {!floor && !tplEdit && canSubmit && <p className="note" style={{ textAlign: 'left', color: 'var(--red)', margin: '0 0 6px' }}>請先選擇樓層，再填寫數量</p>}
              <div className="srch-row"><input className="search-inp" placeholder="🔍 搜尋物品" value={rq} onChange={e => setRq(e.target.value)} /></div>
              {rqt && shown.length === 0 && <div className="note">找不到「{rq.trim()}」，可按右下角「＋」加入其他物品</div>}
              {rqt && here.length > 0 && <p className="note" style={{ textAlign: 'left', margin: '2px 0' }}>此層已填 {here.length} 項（搜尋時未顯示的項目亦會一併提交）</p>}
              <div className="bh-batches" style={{ marginTop: 4 }}>
                {shown.map(r => {
                  const s = byId[r.sid], q = num(qtyOf(r.sid)), after = num(s.stock) - (used[r.sid] || 0)
                  return (
                    <div key={r.key} className="bh-b" style={{ alignItems: 'center', gap: 8 }}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <b>{s.name}</b>
                        <span style={{ display: 'block', fontSize: 14, lineHeight: 1.5, marginTop: 2, color: 'var(--ink)' }}>
                          {r.spec && <span style={{ marginRight: 14 }}>規格 <b>{r.spec}</b></span>}
                          <span style={{ color: s.stock < 0 || (after < 0 && q > 0) ? 'var(--red)' : undefined }}>庫存 <b>{fmt(s.stock)}</b> {s.unit}</span>
                          {q > 0 && <span style={{ marginLeft: 14, color: after < 0 ? 'var(--red)' : '#c62828' }}>扣 {fmt(q * r.pack)} → 剩 {fmt(after)}</span>}
                        </span>
                      </span>
                      {tplEdit
                        ? <span style={{ display: 'flex', gap: 10 }}>
                            {r.tplId && <button className="linky" onClick={() => setCfg({ supply: s, tplId: r.tplId, pack: r.pack, unit: r.unit })}>改規格</button>}
                            <button className="linky" style={{ color: 'var(--red)' }} onClick={() => removeTpl(r)}>✕</button>
                          </span>
                        : <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <input type="number" inputMode="numeric" min="0" placeholder="0" value={qtyOf(r.sid)} disabled={!canSubmit || !floor} onChange={e => setQ(r, e.target.value)} style={{ width: 68, padding: '8px 8px', fontSize: 17, textAlign: 'center', border: '1px solid var(--line)', borderRadius: 10 }} />
                            <small style={{ color: 'var(--sub)', minWidth: 18 }}>{r.unit}</small>
                          </span>}
                    </div>
                  )
                })}
              </div>
              {!tplEdit && canSubmit && floor && (
                <div className="f-row"><label>{floor} 備註（可留空）</label><input value={notes[floor] || ''} onChange={e => setNotes({ ...notes, [floor]: e.target.value })} placeholder="例如：領用人、工號" /></div>
              )}
            </>
          )}
          {!tplEdit && canSubmit && (sel.length > 0 || lines.length > 0) && (
            <button className="btn" disabled={!lines.length} onClick={() => setPrev(true)}>提交領用單{lines.length ? `（${groups.length} 張，共 ${lines.length} 項）` : ''}</button>
          )}
        </>
      )}

      {view === 'hist' && (
        <>
          {!hist && <div className="note">載入中…</div>}
          {hist && batches.length === 0 && <div className="note">尚無領用單記錄</div>}
          <div className="bh-batches" style={{ marginTop: 4 }}>
            {batches.map(b => (
              <div key={b.id}>
                <div className="bh-b" style={{ alignItems: 'center', gap: 8, cursor: 'pointer' }} onClick={() => setOpen(open === b.id ? null : b.id)}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b>{b.parts[2] || '領用單'}　{b.parts[1] || ''}</b>　<small style={{ color: 'var(--sub)' }}>{b.head.by_name}</small>
                    <small style={{ display: 'block', color: 'var(--ink)' }}>填表時間 {fmtTime(b.head.created_at)}</small>
                    <small style={{ display: 'block', color: 'var(--sub)' }}>{b.rows.length} 項　{open === b.id ? '▲' : '▼'}</small>
                  </span>
                  <button className="linky" style={{ color: 'var(--red)' }} onClick={e => { e.stopPropagation(); setUndo(b.id) }}>撤銷整張</button>
                </div>
                {open === b.id && b.rows.map(r => {
                  const p = (r.note || '').split(SEP)
                  return (
                    <div key={r.id} className="bh-b" style={{ paddingLeft: 22 }}>
                      <span style={{ flex: 1 }}>{(byId[r.supply_id] || {}).name || `#${r.supply_id}`}{p[3] && <small style={{ color: 'var(--sub)' }}>　{p[3]}</small>}</span><b style={{ color: '#c62828' }}>−{fmt(r.qty)}</b>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </>
      )}

      {pick && (
        <div className="modal" onClick={e => { if (e.target === e.currentTarget) setPick(false) }}>
          <div className="sheet">
            <h2>{tplEdit ? `加入 ${editSheet} 清單` : '加其他物品'}</h2>
            <input className="search-inp" placeholder="🔍 搜尋物資" value={pq} onChange={e => setPq(e.target.value)} autoFocus />
            <div style={{ maxHeight: '50vh', overflow: 'auto', marginTop: 8 }}>
              {pickList.slice(0, 80).map(s => <button key={s.id} className="btn ghost" style={{ display: 'block', width: '100%', textAlign: 'left', margin: '0 0 6px' }} onClick={() => addPick(s)}>{s.name}<small style={{ color: 'var(--sub)' }}>　{s.category} · 庫存 {fmt(s.stock)}</small></button>)}
              {pickList.length === 0 && <div className="note">找不到</div>}
            </div>
            <button className="btn ghost" onClick={() => setPick(false)}>取消</button>
          </div>
        </div>
      )}

      {cfg && (
        <div className="modal" style={{ zIndex: 55 }} onClick={e => { if (e.target === e.currentTarget) setCfg(null) }}>
          <div className="sheet">
            <h2>{cfg.supply.name}</h2>
            <p className="src-note">紙單上的單位與規格。例如「231pcs/箱」：單位填「箱」，每單位件數填 231。填寫數量時填箱數，系統會自動扣減 231 × 箱數。</p>
            <div className="bh-row2">
              <div className="f-row"><label>單位（箱／盒／捆…）</label><input value={cfg.unit} onChange={e => setCfg({ ...cfg, unit: e.target.value })} /></div>
              <div className="f-row"><label>每單位件數</label><input type="number" inputMode="numeric" value={cfg.pack} onChange={e => setCfg({ ...cfg, pack: e.target.value })} /></div>
            </div>
            <button className="btn" onClick={saveCfg}>儲存</button>
            <button className="btn ghost" onClick={() => setCfg(null)}>取消</button>
          </div>
        </div>
      )}

      {prev && (
        <div className="modal" onClick={e => { if (e.target === e.currentTarget && !busy) setPrev(false) }}>
          <div className="sheet">
            <h2>確認領用單（{groups.length} 張）</h2>
            <p className="req-time"><span>填表時間</span><b>{fmtTime(now)}</b></p>
            <p className="src-note">提交後會即時扣除庫存，每個樓層各成一張單。如填寫錯誤，倉管可在「領用記錄」整張撤銷。</p>
            {(() => {
              const left = {}   // 同一物品分幾層領用時，庫存逐層遞減
              return groups.map(g => (
                <div key={g.k}>
                  <div className="bh-grp">{g.floor}　{g.label}<span>{g.items.length}</span></div>
                  {notes[g.floor] && <p className="note" style={{ textAlign: 'left', margin: '0 0 4px' }}>備註：{notes[g.floor]}</p>}
                  <div className="bh-batches">
                    {g.items.map(d => {
                      const s = byId[d.sid], before = left[d.sid] ?? num(s.stock), after = before - pcs(d)
                      left[d.sid] = after
                      return (
                        <div key={d.k} className="bh-b" style={{ alignItems: 'center', gap: 8 }}>
                          <span style={{ flex: 1, minWidth: 0 }}>
                            <b>{s.name}</b>
                            <small style={{ display: 'block', color: after < 0 ? 'var(--red)' : 'var(--sub)' }}>{num(d.q)} {d.unit}{d.pack > 1 ? ` × ${d.pack}` : ''}　庫存 {fmt(before)} → {fmt(after)}{after < 0 ? '（庫存不足，將變為負數）' : ''}</small>
                          </span>
                          <b style={{ color: '#c62828' }}>−{fmt(pcs(d))}</b>
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))
            })()}
            <button className="btn" onClick={submit} disabled={busy}>{busy ? '提交中…' : `確認，扣 ${lines.length} 項庫存`}</button>
            <button className="btn ghost" onClick={() => setPrev(false)} disabled={busy}>返回修改</button>
          </div>
        </div>
      )}
      {view === 'form' && sel.length > 0 && (canSubmit || tplEdit) && <button className="fab" aria-label={tplEdit ? '加入清單' : '加其他物品'} title={tplEdit ? '加入清單' : '加其他物品'} onClick={() => setPick(true)}>＋</button>}
      {drop && <Confirm confirmLabel="移除" text={`將移除 ${drop.floor} 已填的 ${drop.items.length} 項數量。`} onConfirm={() => { dropGroup(drop); setDrop(null) }} onCancel={() => setDrop(null)} />}
      {undo && <Confirm text="將撤銷整張領用單，所有項目的庫存會還原。" onConfirm={() => doUndo(undo)} onCancel={() => setUndo(null)} />}
    </>
  )
}
