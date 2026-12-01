import { useState } from 'react'
import * as api from '../../lib/api'
import { toast } from '../../lib/toast'

// 物資自訂排序：按分類調整次序，存入 supplies.sort_order（所有帳號共用）
const bySort = (a, b) => (a.sort_order || 0) - (b.sort_order || 0) || a.id - b.id
const Arrow = ({ d }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>

export default function SupplySort({ items, cats, defCat, onClose, onSaved }) {
  const idsOf = c => items.filter(s => s.category === c && s.status !== '停用').sort(bySort).map(s => s.id)
  const avail = cats.filter(c => idsOf(c).length)
  const first = avail.includes(defCat) ? defCat : avail[0] || ''
  const [cat, setCat] = useState(first)
  const [ids, setIds] = useState(() => idsOf(first))
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const byId = Object.fromEntries(items.map(s => [s.id, s]))

  const moveTo = (i, j) => {
    if (j < 0 || j >= ids.length || i === j) return
    const next = ids.slice()
    const [x] = next.splice(i, 1)
    next.splice(j, 0, x)
    setIds(next); setDirty(true)
  }
  const askPos = i => {
    const v = window.prompt(`把「${byId[ids[i]].name}」移到第幾位？（1 至 ${ids.length}）`, String(i + 1))
    const n = parseInt(v, 10)
    if (n) moveTo(i, Math.min(ids.length, Math.max(1, n)) - 1)
  }
  const pickCat = c => {
    if (dirty && !window.confirm('目前分類的次序尚未儲存，確定切換？')) return
    setCat(c); setIds(idsOf(c)); setDirty(false)
  }
  async function save() {
    setBusy(true)
    try {
      const off = items.filter(s => s.category === cat && s.status === '停用').sort(bySort).map(s => s.id)
      const changed = [...ids, ...off].map((id, i) => ({ id, n: i + 1 })).filter(x => byId[x.id].sort_order !== x.n)
      for (let k = 0; k < changed.length; k += 8) await Promise.all(changed.slice(k, k + 8).map(x => api.dbUpdate('supplies', x.id, { sort_order: x.n })))
      toast('已儲存排序'); onSaved()
    } catch (ex) { toast('儲存失敗：' + ex.message); setBusy(false) }
  }

  return (
    <div className="modal" style={{ zIndex: 60 }} onClick={e => { if (e.target === e.currentTarget && !dirty) onClose() }}>
      <div className="sheet ord-sheet">
        <div className="sheet-hd"><h2>物資排序</h2><span className="sheet-hd-acts"><button className="mini" disabled={busy} onClick={onClose}>取消</button><button className="mini pri" disabled={busy || !dirty} onClick={save}>{busy ? '儲存中…' : '儲存'}</button></span></div>
        {avail.length > 1 && <select className="df-sel" value={cat} disabled={busy} onChange={e => pickCat(e.target.value)}>{avail.map(c => <option key={c} value={c}>{c}</option>)}</select>}
        <p className="src-note">按箭頭移動；按左邊號碼可直接輸入新位置。儲存後所有帳號均使用此次序。</p>
        <div className="ord-list sp-ord">
          {ids.map((id, i) => (
            <div className="ord-row" key={id}>
              <button type="button" className="ord-n" aria-label="輸入位置" onClick={() => askPos(i)}>{i + 1}</button>
              <b>{byId[id].name}</b>
              <button type="button" className="ord-mv" aria-label="移到最前" disabled={i === 0} onClick={() => moveTo(i, 0)}><Arrow d="M6 12l6-6 6 6M6 18l6-6 6 6" /></button>
              <button type="button" className="ord-mv" aria-label="上移" disabled={i === 0} onClick={() => moveTo(i, i - 1)}><Arrow d="M6 15l6-6 6 6" /></button>
              <button type="button" className="ord-mv" aria-label="下移" disabled={i === ids.length - 1} onClick={() => moveTo(i, i + 1)}><Arrow d="M6 9l6 6 6-6" /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
