import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import PoScan from './PoScan'
import * as api from '../../lib/api'
import { toast } from '../../lib/toast'
import { today } from './shared'
import { dmy } from '../../lib/dates'

// 工具嘅購買紀錄（PO）：PO 資料由 Excel 匯入，到貨日期同單價人手補
const money = n => (n == null || n === '' ? '' : Number(n).toLocaleString())
const dTxt = d => (d ? dmy(d) : '—')
const EMPTY = { id: null, order_date: '', po_no: '', vendor: '', item_code: '', description: '', qty: '', unit: '', delivery_date: '', price: '', notes: '' }

export default function ToolOrders({ tool, edit }) {
  const [ord, setOrd] = useState(null)
  const [fo, setFo] = useState(null)
  const [scan, setScan] = useState(false)   // 單據自動識別
  const [all, setAll] = useState(false)
  const load = () => api.dbSelect('tool_orders', { eq: { tool_id: tool.id }, order: 'order_date', asc: false }).then(setOrd).catch(ex => { toast('讀取購買紀錄失敗：' + ex.message); setOrd([]) })
  useEffect(() => { setOrd(null); setAll(false); load() }, [tool.id])
  if (!ord) return <p className="src-note">載入中…</p>

  const vendors = [...new Set(ord.map(o => o.vendor).filter(Boolean))]
  async function save() {
    if (!fo.order_date) return toast('請填購買日期')
    const num = v => (v === '' || v == null ? null : Number(String(v).replace(/,/g, '')))
    const row = { tool_id: tool.id, order_date: fo.order_date, po_no: fo.po_no.trim(), vendor: fo.vendor.trim(), item_code: fo.item_code.trim(), description: fo.description.trim(), qty: num(fo.qty), unit: fo.unit.trim(), delivery_date: fo.delivery_date || null, price: num(fo.price), notes: fo.notes.trim() }
    if (Number.isNaN(row.qty) || Number.isNaN(row.price)) return toast('數量與單價必須是數字')
    try {
      if (fo.id) await api.dbUpdate('tool_orders', fo.id, row); else await api.dbInsert('tool_orders', row)
      toast('已儲存'); setFo(null); load()
    } catch (ex) { toast('儲存失敗：' + ex.message) }
  }
  async function del() {
    if (!window.confirm('刪除此購買紀錄？')) return
    try { await api.dbDelete('tool_orders', fo.id); toast('已刪除'); setFo(null); load() } catch (ex) { toast('刪除失敗：' + ex.message) }
  }
  const openOrd = o => setFo(Object.fromEntries(Object.keys(EMPTY).map(k => [k, o[k] ?? ''])))
  // 新增時沿用上一次嘅供應商／Item code／描述／單位／單價
  const newOrd = () => {
    const l = ord[0]
    setFo({ ...EMPTY, order_date: today(), ...(l ? { vendor: l.vendor, item_code: l.item_code, description: l.description, unit: l.unit, price: l.price ?? '' } : {}) })
  }
  const set = k => e => setFo({ ...fo, [k]: e.target.value })
  const shown = all ? ord : ord.slice(0, 5)
  // 供應商、Item code、描述以最近一次購買為準，只喺頂部顯示一次；之後各張卡只列出同它不同嘅項目
  const base = ord[0] ? { vendor: ord[0].vendor || '', item_code: ord[0].item_code || '', description: ord[0].description || '' } : null

  return (
    <div className="po-box">
      {edit && <button type="button" className="co-btn pri po-add" onClick={newOrd}>＋ 記錄購買</button>}
      {ord.length === 0 && <div className="co-empty">尚無購買紀錄</div>}
      {base && (
        <div className="co-last">
          <div className="co-sec">供應商資料（以最近一次購買為準）</div>
          <div className="co-grid">
            <div className="co-kv wide"><span>供應商</span><b>{base.vendor || '未記供應商'}</b></div>
            <div className="co-kv"><span>Item code</span><b>{base.item_code || '—'}</b></div>
            {base.description ? <div className="co-kv wide"><span>描述</span><b>{base.description}</b></div> : null}
          </div>
        </div>
      )}
      {shown.map(o => (
        <button type="button" key={o.id} className="po-card" disabled={!edit} onClick={() => openOrd(o)}>
          <span className="po-top"><b>{dTxt(o.order_date)}</b><i>{o.po_no || '未記 PO'}</i><em>{o.qty != null ? money(o.qty) + (o.unit ? ' ' + o.unit : '') : '—'}</em></span>
          {(o.vendor || '') !== base.vendor && <span className="po-vendor">{o.vendor || '未記供應商'}</span>}
          {o.description && o.description !== base.description && <span className="po-desc">{o.description}</span>}
          <span className="po-meta">
            {(o.item_code || '') !== base.item_code && <span className={o.item_code ? 'ok' : ''}>Item code {o.item_code || '—'}</span>}
            <span className={o.delivery_date ? 'ok' : ''}>到貨 {o.delivery_date ? dTxt(o.delivery_date) : '未填'}</span>
            <span className={o.price != null ? 'ok' : ''}>單價 {o.price != null ? 'MOP ' + money(o.price) : '未填'}</span>
          </span>
          {o.notes && <span className="po-desc">備註：{o.notes}</span>}
        </button>
      ))}
      {ord.length > 5 && <button type="button" className="co-more" onClick={() => setAll(!all)}>{all ? '收起' : `查看全部 ${ord.length} 條`}</button>}

      {scan && fo && <PoScan onClose={() => setScan(false)} codesKnown={!!fo.item_code} isMatch={l => l.code && l.code === fo.item_code}
        onApply={(po, l) => setFo(f => ({ ...f, order_date: po.orderDate || f.order_date, delivery_date: po.arrivalDate || f.delivery_date, po_no: po.po || f.po_no, vendor: po.vendor || f.vendor, item_code: l.code || f.item_code, qty: l.qty ?? f.qty, unit: l.unit || f.unit, price: l.price ?? f.price, description: l.desc || f.description }))} />}
      {fo && createPortal(
        <div className="modal" style={{ zIndex: 60 }} onClick={e => { if (e.target === e.currentTarget) setFo(null) }}>
          <div className="sheet">
            <h2>{fo.id ? '修改購買紀錄' : '記錄購買'}：{tool.name}</h2>
            <button type="button" className="co-btn" style={{ width: '100%', marginBottom: 10 }} onClick={() => setScan(true)}>📄 掃描單據自動填寫（試用）</button>
            <div className="bh-row2">
              <div className="f-row"><label>到貨日期</label><input type="date" value={fo.delivery_date} onChange={set('delivery_date')} /></div>
              <div className="f-row"><label>單價（MOP）</label><input inputMode="decimal" value={fo.price} onChange={set('price')} /></div>
            </div>
            <div className="bh-row2">
              <div className="f-row"><label>購買日期 *</label><input type="date" value={fo.order_date} onChange={set('order_date')} /></div>
              <div className="f-row"><label>PO 編號</label><input value={fo.po_no} onChange={set('po_no')} /></div>
            </div>
            <div className="f-row"><label>供應商</label><input list="po-ven" value={fo.vendor} onChange={set('vendor')} />
              <datalist id="po-ven">{vendors.map(v => <option key={v} value={v} />)}</datalist></div>
            <div className="f-row"><label>Item code</label><input value={fo.item_code} onChange={set('item_code')} /></div>
            <div className="f-row"><label>描述</label><textarea rows={3} value={fo.description} onChange={set('description')} /></div>
            <div className="bh-row2">
              <div className="f-row"><label>數量</label><input inputMode="decimal" value={fo.qty} onChange={set('qty')} /></div>
              <div className="f-row"><label>單位</label><input value={fo.unit} onChange={set('unit')} placeholder="PCS／BOX／PAIR" /></div>
            </div>
            <div className="f-row"><label>備註</label><input value={fo.notes} onChange={set('notes')} /></div>
            <button type="button" className="btn" onClick={save}>儲存</button>
            {fo.id && <button type="button" className="btn danger sm-quiet" onClick={del}>刪除此紀錄</button>}
            <button type="button" className="btn ghost" onClick={() => setFo(null)}>取消</button>
          </div>
        </div>, document.body
      )}
    </div>
  )
}
