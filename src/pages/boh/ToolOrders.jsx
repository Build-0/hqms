import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import PoScan from './PoScan'
import { SupAttach } from './ChemOrders'
import * as api from '../../lib/api'
import { toast } from '../../lib/toast'
import { today } from './shared'
import { dmy } from '../../lib/dates'

// 工具：版面與清潔劑一致 —— 最近一次購買、常用供應商（可加附件）、過往購買紀錄
const money = n => (n == null || n === '' ? '' : Number(n).toLocaleString())
const dTxt = d => (d ? dmy(d) : '—')
const copy = async t => { try { await navigator.clipboard.writeText(t); toast('已複製 ' + t) } catch { toast('複製失敗，請手動抄：' + t) } }
const numOf = v => (v === '' || v == null ? null : Number(String(v).replace(/,/g, '')))

export default function ToolOrders({ tool, edit }) {
  const tid = tool.id
  const [sup, setSup] = useState(null)
  const [ord, setOrd] = useState(null)
  const [fs, setFs] = useState(null)     // 供應商表單
  const [fo, setFo] = useState(null)     // 購買表單
  const [scan, setScan] = useState(false)   // 單據自動識別
  const [all, setAll] = useState(false)
  const load = () => {
    api.dbSelect('tool_suppliers', { eq: { tool_id: tid }, order: 'sort_order' }).then(setSup).catch(() => setSup([]))
    api.dbSelect('tool_orders', { eq: { tool_id: tid }, order: 'order_date', asc: false }).then(setOrd).catch(ex => { toast('讀取購買紀錄失敗：' + ex.message); setOrd([]) })
  }
  useEffect(() => { setSup(null); setOrd(null); setAll(false); load() }, [tid])
  if (!sup || !ord) return <p className="src-note">載入中…</p>

  const last = [...ord].sort((a, b) => String(b.order_date).localeCompare(String(a.order_date)) || String(b.created_at).localeCompare(String(a.created_at)))[0]
  const names = [...new Set([...sup.map(x => x.supplier), ...ord.map(x => x.vendor)].filter(Boolean))]

  async function saveSup() {
    if (!fs.supplier.trim()) return toast('請填供應商')
    const row = { tool_id: tid, supplier: fs.supplier.trim(), item_code: fs.item_code.trim(), unit: fs.unit.trim(), description: (fs.description || '').trim(), price: numOf(fs.price), currency: fs.currency || 'MOP', notes: fs.notes.trim() }
    if (Number.isNaN(row.price)) return toast('單價要係數字')
    try {
      if (fs.id) await api.dbUpdate('tool_suppliers', fs.id, row); else await api.dbInsert('tool_suppliers', { ...row, sort_order: sup.length + 1 })
      toast('已儲存'); setFs(null); load()
    } catch (ex) { toast('儲存失敗：' + ex.message) }
  }
  async function delSup() {
    if (!window.confirm('刪除此供應商？（已記錄的購買紀錄不受影響）')) return
    try { await api.dbDelete('tool_suppliers', fs.id); toast('已刪除'); setFs(null); load() } catch (ex) { toast(ex.message) }
  }
  async function saveOrd() {
    if (!fo.order_date) return toast('請填購買日期')
    const row = { tool_id: tid, order_date: fo.order_date, po_no: fo.po_no.trim(), vendor: fo.vendor.trim(), item_code: fo.item_code.trim(), description: fo.description.trim(), qty: numOf(fo.qty), unit: fo.unit.trim(), delivery_date: fo.delivery_date || null, price: numOf(fo.price), currency: fo.currency || 'MOP', notes: fo.notes.trim() }
    if (Number.isNaN(row.qty) || Number.isNaN(row.price)) return toast('數量與單價必須是數字')
    try {
      if (fo.id) await api.dbUpdate('tool_orders', fo.id, row); else await api.dbInsert('tool_orders', row)
      toast('已儲存'); setFo(null); load()
    } catch (ex) { toast('儲存失敗：' + ex.message) }
  }
  async function delOrd() {
    if (!window.confirm('刪除此購買紀錄？')) return
    try { await api.dbDelete('tool_orders', fo.id); toast('已刪除'); setFo(null); load() } catch (ex) { toast('刪除失敗：' + ex.message) }
  }
  const openOrd = o => setFo({ ...o, qty: o.qty ?? '', price: o.price ?? '', delivery_date: o.delivery_date || '', description: o.description || '', currency: o.currency || 'MOP' })
  const newOrd = () => {
    const s = (last && sup.find(x => x.supplier === last.vendor)) || sup[0]
    setFo({ id: null, order_date: today(), po_no: '', vendor: s?.supplier || last?.vendor || '', item_code: s?.item_code || last?.item_code || '', description: s?.description || last?.description || '', qty: '', unit: s?.unit || last?.unit || '', delivery_date: '', price: s?.price ?? last?.price ?? '', currency: s?.currency || last?.currency || 'MOP', notes: '' })
  }
  const pickSup = name => {
    const s = sup.find(x => x.supplier === name)
    setFo(f => ({ ...f, vendor: name, ...(s ? { item_code: s.item_code || '', unit: s.unit || f.unit, description: s.description || f.description, price: s.price ?? f.price, currency: s.currency || f.currency } : {}) }))
  }
  const rest = last ? ord.filter(o => o.id !== last.id) : ord      // 最近一次已喺「最近一次購買」顯示，下面只列較早嘅
  const shown = all ? rest : rest.slice(0, 5)
  // 「最近一次購買」只顯示每次都不同嘅資料；供應商、Item code、描述同「常用供應商」一樣時唔重複顯示
  const lastSup = last ? sup.find(x => x.supplier === last.vendor) : null
  const showSup = !!last && !(lastSup && sup.length === 1)
  const showCode = !!(last && last.item_code && (!lastSup || last.item_code !== lastSup.item_code))
  const showDesc = !!(last && last.description && (!lastSup || last.description !== lastSup.description))
  const supTxt = o => (o.vendor ? (sup.length === 1 && sup[0].supplier === o.vendor ? '' : o.vendor) : '未記供應商')

  const kv = (k, v, wide) => <div className={'co-kv' + (wide ? ' wide' : '')}><span>{k}</span><b>{v || '—'}</b></div>
  return (
    <div className="co-box">
      <div className={'co-last' + (last ? '' : ' none')}>
        <div className="co-sec">最近一次購買{edit && last && <button type="button" className="co-edit" style={{ float: 'right', margin: '-6px 0 0' }} onClick={() => openOrd(last)} aria-label="修改">✎</button>}</div>
        {last ? (
          <div className="co-grid">
            {kv('日期', dTxt(last.order_date))}
            {kv('數量', last.qty != null ? money(last.qty) + (last.unit ? ' ' + last.unit : '') : '')}
            {showSup ? kv('供應商', last.vendor || '未記供應商', true) : null}
            {last.price != null ? kv('單價', (last.currency || 'MOP') + ' ' + money(last.price)) : null}
            {last.po_no ? kv('PO', last.po_no) : null}
            {last.delivery_date ? kv('到貨日期', dTxt(last.delivery_date)) : null}
            {showCode ? kv('Item code', last.item_code) : null}
            {showDesc ? kv('描述', last.description, true) : null}
          </div>
        ) : <div className="co-empty">尚無購買紀錄</div>}
      </div>

      <div className="co-sec">常用供應商</div>
      {sup.length === 0 && <div className="co-empty">未有儲存。加入後，下次訂貨可以一撳就複製貨號。</div>}
      {sup.map(s => (
        <div key={s.id} className="co-supblk">
          <div className="co-row">
            <div className="co-main">
              <b>{s.supplier}</b>
              <small>{[s.description, s.unit, s.price != null ? (s.currency || 'MOP') + ' ' + money(s.price) : '', s.notes].filter(Boolean).join(' · ') || ' '}</small>
            </div>
            {s.item_code ? <button type="button" className="co-code" onClick={() => copy(s.item_code)} title="點按複製">{s.item_code}<i>複製</i></button> : <span className="co-nocode">未填編號</span>}
            {edit && <button type="button" className="co-edit" onClick={() => setFs({ ...s, price: s.price ?? '' })} aria-label="修改">✎</button>}
          </div>
          <SupAttach s={s} edit={edit} onChanged={load} table="tool_suppliers" />
        </div>
      ))}

      {rest.length > 0 && <div className="co-sec">過往購買紀錄（{rest.length}）</div>}
      {shown.map(o => (
        <div key={o.id} className="co-row">
          <div className="co-date">{dTxt(o.order_date)}</div>
          <div className="co-main">
            <b>{[o.qty != null ? money(o.qty) + (o.unit ? ' ' + o.unit : '') : '—', supTxt(o)].filter(Boolean).join(' · ')}</b>
            <small>{[o.item_code, o.po_no, o.delivery_date ? '到貨 ' + dTxt(o.delivery_date) : '', o.description, o.price != null ? (o.currency || 'MOP') + ' ' + money(o.price) : '', o.notes].filter(Boolean).join(' · ') || ' '}</small>
          </div>
          {edit && <button type="button" className="co-edit" onClick={() => openOrd(o)} aria-label="修改">✎</button>}
        </div>
      ))}
      {rest.length > 5 && <button type="button" className="co-more" onClick={() => setAll(!all)}>{all ? '收起' : `查看全部 ${rest.length} 條`}</button>}
      {edit && (
        <div className="co-acts">
          <button type="button" className="co-btn" onClick={() => setFs({ id: null, supplier: '', item_code: '', unit: '', description: '', price: '', currency: 'MOP', notes: '' })}>＋ 常用供應商</button>
          <button type="button" className="co-btn pri" onClick={newOrd}>＋ 記錄購買</button>
        </div>
      )}

      {fs && createPortal(
        <div className="modal" style={{ zIndex: 60 }} onClick={e => { if (e.target === e.currentTarget) setFs(null) }}>
          <div className="sheet">
            <h2>{fs.id ? '修改供應商' : '新增供應商'}</h2>
            <div className="f-row"><label>供應商 *</label><input list="to-sup" value={fs.supplier} onChange={e => setFs({ ...fs, supplier: e.target.value })} autoFocus />
              <datalist id="to-sup">{names.map(x => <option key={x} value={x} />)}</datalist></div>
            <div className="f-row"><label>Item code</label><input value={fs.item_code} onChange={e => setFs({ ...fs, item_code: e.target.value })} /></div>
            <div className="bh-row2">
              <div className="f-row"><label>包裝單位</label><input value={fs.unit} onChange={e => setFs({ ...fs, unit: e.target.value })} placeholder="例：PCS／BOX／PAIR" /></div>
              <div className="f-row"><label>單價</label><div className="sup-price"><select value={fs.currency || 'MOP'} onChange={e => setFs({ ...fs, currency: e.target.value })} aria-label="貨幣"><option>HKD</option><option>MOP</option></select><input inputMode="decimal" value={fs.price} onChange={e => setFs({ ...fs, price: e.target.value })} /></div></div>
            </div>
            <div className="f-row"><label>描述</label><input value={fs.description || ''} onChange={e => setFs({ ...fs, description: e.target.value })} placeholder="貨品描述" /></div>
            <div className="f-row"><label>備註</label><input value={fs.notes} onChange={e => setFs({ ...fs, notes: e.target.value })} /></div>
            <button type="button" className="btn" onClick={saveSup}>儲存</button>
            {fs.id && <button type="button" className="btn danger sm-quiet" onClick={delSup}>刪除此供應商</button>}
            <button type="button" className="btn ghost" onClick={() => setFs(null)}>取消</button>
          </div>
        </div>, document.body
      )}
      {scan && fo && <PoScan onClose={() => setScan(false)} codesKnown={!!(fo.item_code || sup.some(x => x.item_code))} isMatch={l => l.code && (l.code === fo.item_code || sup.some(x => x.item_code === l.code))}
        onApply={(po, l) => { const v = po.vendor; const hit = v && names.find(n => n.toLowerCase() === v.toLowerCase()); setFo(f => ({ ...f, order_date: po.orderDate || f.order_date, delivery_date: po.arrivalDate || f.delivery_date, po_no: po.po || f.po_no, vendor: hit || v || f.vendor, currency: po.currency === 'HKD' || po.currency === 'MOP' ? po.currency : f.currency, item_code: l.code || f.item_code, qty: l.qty ?? f.qty, unit: l.unit || f.unit, price: l.price ?? f.price, description: l.desc || f.description })) }} />}
      {fo && createPortal(
        <div className="modal" style={{ zIndex: 60 }} onClick={e => { if (e.target === e.currentTarget) setFo(null) }}>
          <div className="sheet">
            <h2>{fo.id ? '修改購買紀錄' : '記錄購買'}：{tool.name}</h2>
            <button type="button" className="co-btn" style={{ width: '100%', marginBottom: 10 }} onClick={() => setScan(true)}>📄 掃描單據自動填寫（試用）</button>
            <div className="bh-row2">
              <div className="f-row"><label>購買日期 *</label><input type="date" value={fo.order_date} onChange={e => setFo({ ...fo, order_date: e.target.value })} /></div>
              <div className="f-row"><label>數量</label><input inputMode="decimal" value={fo.qty} onChange={e => setFo({ ...fo, qty: e.target.value })} autoFocus /></div>
            </div>
            <div className="f-row"><label>供應商</label><input list="to-sup2" value={fo.vendor} onChange={e => pickSup(e.target.value)} placeholder="選擇或自行輸入" />
              <datalist id="to-sup2">{names.map(x => <option key={x} value={x} />)}</datalist></div>
            <div className="bh-row2">
              <div className="f-row"><label>Item code</label><input value={fo.item_code} onChange={e => setFo({ ...fo, item_code: e.target.value })} /></div>
              <div className="f-row"><label>單位</label><input value={fo.unit} onChange={e => setFo({ ...fo, unit: e.target.value })} placeholder="PCS／BOX／PAIR" /></div>
            </div>
            <div className="bh-row2">
              <div className="f-row"><label>PO 編號</label><input value={fo.po_no} onChange={e => setFo({ ...fo, po_no: e.target.value })} /></div>
              <div className="f-row"><label>單價</label><div className="sup-price"><select value={fo.currency || 'MOP'} onChange={e => setFo({ ...fo, currency: e.target.value })} aria-label="貨幣"><option>HKD</option><option>MOP</option></select><input inputMode="decimal" value={fo.price} onChange={e => setFo({ ...fo, price: e.target.value })} /></div></div>
            </div>
            <div className="f-row"><label>到貨日期</label><input type="date" value={fo.delivery_date} onChange={e => setFo({ ...fo, delivery_date: e.target.value })} /></div>
            <div className="f-row"><label>描述</label><input value={fo.description} onChange={e => setFo({ ...fo, description: e.target.value })} placeholder="貨品描述" /></div>
            <div className="f-row"><label>備註</label><input value={fo.notes} onChange={e => setFo({ ...fo, notes: e.target.value })} /></div>
            <button type="button" className="btn" onClick={saveOrd}>儲存</button>
            {fo.id && <button type="button" className="btn danger sm-quiet" onClick={delOrd}>刪除此紀錄</button>}
            <button type="button" className="btn ghost" onClick={() => setFo(null)}>取消</button>
          </div>
        </div>, document.body
      )}
    </div>
  )
}
