import { useEffect, useMemo, useState } from 'react'
import * as api from '../../lib/api'
import { toast } from '../../lib/toast'
import Confirm from '../../components/Confirm'
import { num, today } from './shared'
import { SUP_FLOORS } from '../../lib/accounts'
import { useCrumb } from '../../lib/nav'

// 客房物資領用單：跟紙單一樣——每個品牌一張清單（歐舒丹／LINE FRIENDS／葡京人／通用物資），再揀樓層。
// 數量按紙單單位（箱／盒／捆…）填，系統按規格乘返件數扣庫存。整張單同一個 batch_id，可整張撤銷。
const GEN = '通用物資'   // 可與任何一間酒店的清單同時選用
const SHEETS = ['歐舒丹', 'LINE FRIENDS', '葡京人', GEN]
const FLOORS = ['3樓', '4樓', '5樓', '6樓', '7樓', '8樓', '9樓', '10樓', '11樓', '12樓', '公共區域', '其他']
const SEP = '｜'
const newBatch = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'b' + Date.now() + Math.random().toString(36).slice(2, 8))
const fmtTime = iso => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
const fmt = n => Number(n).toLocaleString('en-US')

// 樓層主管預設揀返自己負責嘅樓層
export const floorOf = s => { const f = s && SUP_FLOORS[s.id || s.key]; return f && f.length === 1 ? f[0] + '樓' : '' }

export default function SupplyReq({ who, canEdit, canSubmit, defFloor = '' }) {
  const [view, setView] = useState('form')            // form／hist
  useCrumb(view === 'hist' ? '領用記錄' : '填領用單', 3)
  const [sup, setSup] = useState(null)
  const [tpl, setTpl] = useState([])
  const [hist, setHist] = useState(null)
  const [sheet, setSheet] = useState('')            // 酒店清單（單選，可取消）
  const [gen, setGen] = useState(false)               // 通用物資：三間酒店共用嘅清單，揀咗之後仍可揀返酒店（記錄屬邊間）
  const [floor, setFloor] = useState(defFloor)
  const [qty, setQty] = useState({})                  // 行 key → 數量（箱／盒…）字串
  const [extra, setExtra] = useState([])              // 今次額外加入（唔入清單）嘅物品 id
  const [tplEdit, setTplEdit] = useState(false)
  const [pick, setPick] = useState(false)
  const [pq, setPq] = useState('')
  const [cfg, setCfg] = useState(null)                // 加入／修改清單項目：{ supply, tplId, pack, unit }
  const [rq, setRq] = useState('')                  // 搜尋清單
  const [note, setNote] = useState('')
  const [prev, setPrev] = useState(false)             // 提交前預覽
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(null)              // 展開嘅記錄 batch_id
  const [undo, setUndo] = useState(null)
  const [now, setNow] = useState(() => Date.now())    // 填表時間（顯示用；實際以提交一刻為準）
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t) }, [])

  const loadSup = () => api.dbSelect('supplies', { cols: 'id,name,category,unit,stock,status', order: 'sort_order' }).then(setSup).catch(ex => { toast('讀取物資失敗：' + ex.message); setSup(p => p || []) })
  const loadTpl = () => api.dbSelect('supply_req_tpl', { order: 'sort_order' }).then(setTpl).catch(ex => { toast('讀取清單失敗：' + ex.message); setTpl(p => p || []) })
  const loadHist = () => api.dbSelectBatches().then(setHist).catch(ex => { toast('讀取記錄失敗：' + ex.message); setHist(p => p || []) })
  useEffect(() => { loadSup(); loadTpl() }, [])
  useEffect(() => { if (view === 'hist') loadHist() }, [view])

  const byId = useMemo(() => Object.fromEntries((sup || []).map(s => [s.id, s])), [sup])
  const sheets = [...SHEETS, ...new Set(tpl.map(t => t.sheet).filter(f => !SHEETS.includes(f)))]
  const sel = [sheet, gen ? GEN : ''].filter(Boolean)
  const label = gen ? (sheet ? `${sheet}（${GEN}）` : GEN) : sheet
  const editSheet = gen ? GEN : sheet              // 編輯清單時針對嘅清單
  const rowsOf = f => tpl.filter(t => t.sheet === f && byId[t.supply_id]).sort((a, b) => a.sort_order - b.sort_order)
    .map(t => ({ key: 't' + t.id, tplId: t.id, sid: t.supply_id, pack: t.pack || 1, unit: t.unit_label || byId[t.supply_id].unit, spec: t.spec }))
  // 通用物資清單：三間酒店用同一份物品；酒店本身清單有同一物品嘅話，規格（每箱件數）跟返該酒店
  const hotelRows = sheet ? rowsOf(sheet) : []
  const tplRows = tplEdit ? rowsOf(editSheet) : gen ? rowsOf(GEN).map(r => { const h = hotelRows.find(x => x.sid === r.sid); return h ? { ...r, pack: h.pack, unit: h.unit, spec: h.spec } : r }) : rowsOf(sheet)
  const extraRows = extra.filter(id => !tplRows.some(r => r.sid === id) && byId[id]).map(id => ({ key: 'x' + id, sid: id, pack: 1, unit: byId[id].unit, spec: '' }))
  const rows = [...tplRows, ...extraRows]
  const chosen = rows.filter(r => num(qty[r.key]) > 0)
  const rqt = rq.trim().toLowerCase()
  const shown = rqt ? rows.filter(r => [byId[r.sid].name, byId[r.sid].category, r.spec].join(' ').toLowerCase().includes(rqt)) : rows
  const pieces = r => num(qty[r.key]) * r.pack

  function selectSheet(f) {
    setTplEdit(false); setQty({}); setExtra([]); setRq('')   // 轉清單：每間酒店規格唔同，已填數量清空
    if (f === GEN) setGen(!gen)
    else setSheet(sheet === f ? '' : f)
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
    if (busy) return
    setBusy(true)
    try {
      const batch = newBatch()
      await api.dbInsertMany('supply_moves', chosen.map(r => ({ supply_id: r.sid, kind: 'out', qty: pieces(r), happened_on: today(), note: ['領用單', label, floor, r.pack > 1 ? `${num(qty[r.key])}${r.unit}×${r.pack}` : '', note.trim()].join(SEP), by_name: who || '', batch_id: batch })))
      toast(`已提交，已扣減 ${chosen.length} 項庫存`)
      setPrev(false); setQty({}); setExtra([]); setNote(''); loadSup()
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
  const ready = sel.length > 0 && floor

  return (
    <>
      <div className="chips" style={{ margin: '4px 0 8px', alignItems: 'center' }}>
        <button className={`chip ${view === 'form' ? 'on' : ''}`} onClick={() => setView('form')}>填領用單</button>
        {canEdit && <button className={`chip ${view === 'hist' ? 'on' : ''}`} onClick={() => setView('hist')}>領用記錄</button>}
        {view === 'form' && sel.length > 0 && canEdit && (
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
            {tplEdit && (
              <select className="df-sel" value="" onChange={e => copyFrom(e.target.value)} style={{ maxWidth: 170 }}>
                <option value="">複製其他清單…</option>
                {sheets.filter(f => f !== editSheet && tpl.some(t => t.sheet === f)).map(f => <option key={f} value={f}>{f}</option>)}
              </select>
            )}
            <button className={`chip ${tplEdit ? 'on' : ''}`} onClick={() => setTplEdit(!tplEdit)}>{tplEdit ? '完成編輯' : '⚙ 編輯清單'}</button>
          </span>
        )}
      </div>

      {view === 'form' && (
        <>
          {!canSubmit && <p className="note" style={{ textAlign: 'left' }}>目前帳號只可查看，不能提交領用單</p>}
          <div className="bh-grp">填表時間</div>
          <p className="req-time"><b>{fmtTime(now)}</b><small>提交時自動記錄</small></p>
          <div className="bh-grp">配貨清單</div>
          <div className="chips" style={{ marginBottom: 8 }}>
            {sheets.map(f => <button key={f} className={`chip ${(f === GEN ? gen : sheet === f) ? 'on' : ''}`} onClick={() => selectSheet(f)}>{f}</button>)}
          </div>
          <div className="bh-grp">樓層</div>
          <div className="chips" style={{ marginBottom: 8 }}>
            {FLOORS.map(f => <button key={f} className={`chip ${floor === f ? 'on' : ''}`} onClick={() => setFloor(f)}>{f}</button>)}
          </div>
          {sel.length === 0 && <div className="note">請先選擇配貨清單（{SHEETS.join('／')}）。「{GEN}」是三間酒店共用的物品，揀咗之後可以再揀酒店</div>}

          {sel.length > 0 && (
            <>
              <div className="bh-grp">{label} 配貨清單<span>{rows.length}</span></div>
              {gen && sheet && !tplEdit && <p className="note" style={{ textAlign: 'left', margin: '0 0 6px' }}>通用物資（三間酒店共用），今次領用記在「{sheet}」名下</p>}
              {tplEdit && gen && <p className="note" style={{ textAlign: 'left', margin: '0 0 6px' }}>編輯中：通用物資清單（三間酒店共用）</p>}
              {rows.length === 0 && <div className="note">{canEdit ? '此單尚無清單，請按右上角「⚙ 編輯清單」，再按右下角「＋」加入物品，或複製其他清單' : '此單尚無清單，請聯絡倉管'}</div>}
              <div className="srch-row"><input className="search-inp" placeholder="🔍 搜尋物品" value={rq} onChange={e => setRq(e.target.value)} /></div>
              {rqt && shown.length === 0 && <div className="note">找不到「{rq.trim()}」，可按右下角「＋」加入其他物品</div>}
              {rqt && chosen.length > 0 && <p className="note" style={{ textAlign: 'left', margin: '2px 0' }}>已填 {chosen.length} 項（搜尋時未顯示的項目亦會一併提交）</p>}
              <div className="bh-batches" style={{ marginTop: 4 }}>
                {shown.map(r => {
                  const s = byId[r.sid], q = num(qty[r.key]), after = num(s.stock) - pieces(r)
                  return (
                    <div key={r.key} className="bh-b" style={{ alignItems: 'center', gap: 8 }}>
                      <span style={{ flex: 1, minWidth: 0 }}>
                        <b>{s.name}</b>
                        <span style={{ display: 'block', fontSize: 14, lineHeight: 1.5, marginTop: 2, color: 'var(--ink)' }}>
                          {r.spec && <span style={{ marginRight: 14 }}>規格 <b>{r.spec}</b></span>}
                          <span style={{ color: s.stock < 0 || (after < 0 && q > 0) ? 'var(--red)' : undefined }}>庫存 <b>{fmt(s.stock)}</b> {s.unit}</span>
                          {q > 0 && <span style={{ marginLeft: 14, color: after < 0 ? 'var(--red)' : '#c62828' }}>扣 {fmt(pieces(r))} → 剩 {fmt(after)}</span>}
                        </span>
                      </span>
                      {tplEdit
                        ? <span style={{ display: 'flex', gap: 10 }}>
                            {r.tplId && <button className="linky" onClick={() => setCfg({ supply: s, tplId: r.tplId, pack: r.pack, unit: r.unit })}>改規格</button>}
                            <button className="linky" style={{ color: 'var(--red)' }} onClick={() => removeTpl(r)}>✕</button>
                          </span>
                        : <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <input type="number" inputMode="numeric" min="0" placeholder="0" value={qty[r.key] ?? ''} disabled={!canSubmit} onChange={e => setQty({ ...qty, [r.key]: e.target.value })} style={{ width: 68, padding: '8px 8px', fontSize: 17, textAlign: 'center', border: '1px solid var(--line)', borderRadius: 10 }} />
                            <small style={{ color: 'var(--sub)', minWidth: 18 }}>{r.unit}</small>
                          </span>}
                    </div>
                  )
                })}
              </div>
              {!tplEdit && canSubmit && (
                <>
                  <div className="f-row"><label>備註（可留空）</label><input value={note} onChange={e => setNote(e.target.value)} placeholder="例如：領用人、工號" /></div>
                  {!floor && chosen.length > 0 && <p className="note" style={{ textAlign: 'left', color: 'var(--red)' }}>請先選擇樓層</p>}
                  <button className="btn" disabled={!chosen.length || !ready} onClick={() => setPrev(true)}>提交領用單{chosen.length ? `（${chosen.length} 項）` : ''}</button>
                </>
              )}
            </>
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
            <h2>確認領用單：{label}　{floor}</h2>
            <p className="req-time"><span>填表時間</span><b>{fmtTime(now)}</b></p>
            <p className="src-note">提交後會即時扣除庫存。如填寫錯誤，倉管可在「領用記錄」整張撤銷。</p>
            <div className="bh-batches">
              {chosen.map(r => {
                const s = byId[r.sid], after = num(s.stock) - pieces(r)
                return (
                  <div key={r.key} className="bh-b" style={{ alignItems: 'center', gap: 8 }}>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <b>{s.name}</b>
                      <small style={{ display: 'block', color: after < 0 ? 'var(--red)' : 'var(--sub)' }}>{num(qty[r.key])} {r.unit}{r.pack > 1 ? ` × ${r.pack}` : ''}　庫存 {fmt(s.stock)} → {fmt(after)}{after < 0 ? '（庫存不足，將變為負數）' : ''}</small>
                    </span>
                    <b style={{ color: '#c62828' }}>−{fmt(pieces(r))}</b>
                  </div>
                )
              })}
            </div>
            <button className="btn" onClick={submit} disabled={busy}>{busy ? '提交中…' : `確認，扣 ${chosen.length} 項庫存`}</button>
            <button className="btn ghost" onClick={() => setPrev(false)} disabled={busy}>返回修改</button>
          </div>
        </div>
      )}
      {view === 'form' && sel.length > 0 && (canSubmit || tplEdit) && <button className="fab" aria-label={tplEdit ? '加入清單' : '加其他物品'} title={tplEdit ? '加入清單' : '加其他物品'} onClick={() => setPick(true)}>＋</button>}
      {undo && <Confirm text="會撤銷整張領用單，所有項目的庫存會還原。" onConfirm={() => doUndo(undo)} onCancel={() => setUndo(null)} />}
    </>
  )
}
