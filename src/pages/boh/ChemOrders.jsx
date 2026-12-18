import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import * as api from '../../lib/api'
import { toast } from '../../lib/toast'
import { today, AttList } from './shared'
import PoScan from './PoScan'
import { dmy } from '../../lib/dates'

// 清潔劑：供應商＋item code 清單，同每次購買紀錄（上次購買日期／數量／供應商／item code）
const money = n => (n == null || n === '' ? '' : Number(n).toLocaleString())
const dTxt = d => (d ? dmy(d) : '—')
const copy = async t => { try { await navigator.clipboard.writeText(t); toast('已複製 ' + t) } catch { toast('複製失敗，請手動抄：' + t) } }

// 供應商附件（報價單、目錄、SDS、相片、PDF／Excel），撳加即時儲存
export function SupAttach({ s, edit, onChanged, table = 'product_suppliers' }) {
  const [busy, setBusy] = useState(false)
  const list = s.attachments || []
  async function save(next) { await api.dbUpdate(table, s.id, { attachments: next }); onChanged() }
  async function add(files) {
    setBusy(true)
    try {
      const got = []
      for (const f of files) got.push(await api.uploadAttachment(f))
      await save([...list, ...got]); toast('已加附件')
    } catch (ex) { toast('上傳失敗：' + ex.message) }
    setBusy(false)
  }
  if (!list.length && !edit) return null
  return (
    <div className="co-att">
      <AttList list={list} onDel={edit ? k => save(list.filter((_, n) => n !== k)).then(() => toast('已移除附件')).catch(ex => toast('移除失敗：' + ex.message)) : undefined} />
      {edit && (
        <label className="co-attadd">{busy ? '上傳中…' : '📎 加附件'}
          <input type="file" multiple hidden disabled={busy} accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt" onChange={e => { const fl = [...e.target.files]; e.target.value = ''; if (fl.length) add(fl) }} />
        </label>
      )}
    </div>
  )
}

export default function ChemOrders({ product, edit }) {
  const pid = product.id
  const [sup, setSup] = useState(null)
  const [ord, setOrd] = useState(null)
  const [fs, setFs] = useState(null)     // 供應商表單
  const [fo, setFo] = useState(null)     // 下單表單
  const [all, setAll] = useState(false)
  const [scan, setScan] = useState(false)   // 單據自動識別
  const load = () => {
    api.dbSelect('product_suppliers', { eq: { product_id: pid }, order: 'sort_order' }).then(setSup).catch(() => setSup([]))
    api.dbSelect('product_orders', { eq: { product_id: pid }, order: 'order_date', asc: false }).then(setOrd).catch(() => setOrd([]))
  }
  useEffect(() => { setSup(null); setOrd(null); setAll(false); load() }, [pid])
  if (!sup || !ord) return <div className="bh-batches"><div className="bh-bt">🛒 購買資料</div><p className="src-note">載入中…</p></div>

  const last = [...ord].sort((a, b) => String(b.order_date).localeCompare(String(a.order_date)) || String(b.created_at).localeCompare(String(a.created_at)))[0]
  const lastTxt = last ? `${dTxt(last.order_date)} ｜ ${last.qty != null ? money(last.qty) + (last.unit ? ' ' + last.unit : '') : '—'} ｜ ${last.supplier || '未記供應商'}${last.item_code ? ' ｜ ' + last.item_code : ''}${last.po_no ? ' ｜ ' + last.po_no : ''}` : null

  async function saveSup() {
    if (!fs.supplier.trim()) return toast('請填供應商')
    const row = { product_id: pid, supplier: fs.supplier.trim(), item_code: fs.item_code.trim(), unit: fs.unit.trim(), description: (fs.description || '').trim(), price: fs.price === '' ? null : Number(fs.price), currency: fs.currency || 'HKD', notes: fs.notes.trim() }
    if (row.price != null && Number.isNaN(row.price)) return toast('單價要係數字')
    try {
      if (fs.id) await api.dbUpdate('product_suppliers', fs.id, row); else await api.dbInsert('product_suppliers', { ...row, sort_order: sup.length + 1 })
      toast('已儲存'); setFs(null); load()
    } catch (ex) { toast('儲存失敗：' + ex.message) }
  }
  async function delSup() {
    if (!window.confirm('刪除此供應商？（已記錄的購買紀錄不受影響）')) return
    try { await api.dbDelete('product_suppliers', fs.id); toast('已刪除'); setFs(null); load() } catch (ex) { toast(ex.message) }
  }
  async function saveOrd() {
    if (!fo.order_date) return toast('請填購買日期')
    const row = { product_id: pid, order_date: fo.order_date, qty: fo.qty === '' ? null : Number(fo.qty), unit: fo.unit.trim(), supplier: fo.supplier.trim(), item_code: fo.item_code.trim(), po_no: fo.po_no.trim(), delivery_date: fo.delivery_date || null, description: fo.description.trim(), price: fo.price === '' ? null : Number(fo.price), currency: fo.currency || 'HKD', notes: fo.notes.trim() }
    if ((row.qty != null && Number.isNaN(row.qty)) || (row.price != null && Number.isNaN(row.price))) return toast('數量與單價必須是數字')
    try {
      if (fo.id) await api.dbUpdate('product_orders', fo.id, row); else await api.dbInsert('product_orders', row)
      toast('已儲存'); setFo(null); load()
    } catch (ex) { toast('儲存失敗：' + ex.message) }
  }
  async function delOrd() {
    if (!window.confirm('刪除此購買紀錄？')) return
    try { await api.dbDelete('product_orders', fo.id); toast('已刪除'); setFo(null); load() } catch (ex) { toast(ex.message) }
  }
  const newOrd = () => {
    const s = last && sup.find(x => x.supplier === last.supplier) || sup[0]
    setFo({ id: null, order_date: today(), qty: '', unit: s?.unit || last?.unit || '', supplier: s?.supplier || last?.supplier || '', item_code: s?.item_code || last?.item_code || '', po_no: '', delivery_date: '', description: s?.description || '', price: s?.price ?? '', currency: s?.currency || last?.currency || 'HKD', notes: '' })
  }
  const pickSup = name => {
    const s = sup.find(x => x.supplier === name)
    setFo(f => ({ ...f, supplier: name, ...(s ? { item_code: s.item_code || '', unit: s.unit || f.unit, description: s.description || f.description, price: s.price ?? f.price, currency: s.currency || f.currency } : {}) }))
  }
  const rest = last ? ord.filter(o => o.id !== last.id) : ord      // 最近一次已喺「最近一次購買」顯示，下面只列較早嘅
  const shown = all ? rest : rest.slice(0, 5)
  // 「最近一次購買」只顯示每次都不同嘅資料；供應商、Item code、描述同「常用供應商」一樣時唔重複顯示
  const lastSup = last ? sup.find(x => x.supplier === last.supplier) : null
  const showSup = !!last && !(lastSup && sup.length === 1)
  const showCode = !!(last && last.item_code && (!lastSup || last.item_code !== lastSup.item_code))
  const showDesc = !!(last && last.description && (!lastSup || last.description !== lastSup.description))
  const supTxt = o => (o.supplier ? (sup.length === 1 && sup[0].supplier === o.supplier ? '' : o.supplier) : '未記供應商')   // 只得一個供應商時唔重複寫名

  const kv = (k, v, wide) => <div className={'co-kv' + (wide ? ' wide' : '')}><span>{k}</span><b>{v || '—'}</b></div>
  return (
    <div className="co-box">
      <div className="co-hd">🛒 購買資料</div>
      <div className={'co-last' + (last ? '' : ' none')}>
        <div className="co-sec">最近一次購買{edit && last && <button className="co-edit" style={{ float: 'right', margin: '-6px 0 0' }} onClick={() => setFo({ ...last, qty: last.qty ?? '', price: last.price ?? '', delivery_date: last.delivery_date || '', description: last.description || '' })} aria-label="修改">✎</button>}</div>
        {last ? (
          <div className="co-grid">
            {kv('日期', dTxt(last.order_date))}
            {kv('數量', last.qty != null ? money(last.qty) + (last.unit ? ' ' + last.unit : '') : '')}
            {showSup ? kv('供應商', last.supplier || '未記供應商', true) : null}
            {last.price != null ? kv('單價', (last.currency || 'HKD') + ' ' + money(last.price)) : null}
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
            <small>{[s.description, s.unit, s.price != null ? (s.currency || 'HKD') + ' ' + money(s.price) : '', s.notes].filter(Boolean).join(' · ') || ' '}</small>
          </div>
          {s.item_code ? <button className="co-code" onClick={() => copy(s.item_code)} title="點按複製">{s.item_code}<i>複製</i></button> : <span className="co-nocode">未填編號</span>}
          {edit && <button className="co-edit" onClick={() => setFs({ ...s, price: s.price ?? '' })} aria-label="修改">✎</button>}
        </div>
        <SupAttach s={s} edit={edit} onChanged={load} />
        </div>
      ))}

      {rest.length > 0 && <div className="co-sec">過往購買紀錄（{rest.length}）</div>}
      {shown.map(o => (
        <div key={o.id} className="co-row">
          <div className="co-date">{dTxt(o.order_date)}</div>
          <div className="co-main">
            <b>{[o.qty != null ? money(o.qty) + (o.unit ? ' ' + o.unit : '') : '—', supTxt(o)].filter(Boolean).join(' · ')}</b>
            <small>{[o.item_code, o.po_no, o.delivery_date ? '到貨 ' + dTxt(o.delivery_date) : '', o.description, o.price != null ? (o.currency || 'HKD') + ' ' + money(o.price) : '', o.notes].filter(Boolean).join(' · ') || ' '}</small>
          </div>
          {edit && <button className="co-edit" onClick={() => setFo({ ...o, qty: o.qty ?? '', price: o.price ?? '', delivery_date: o.delivery_date || '', description: o.description || '' })} aria-label="修改">✎</button>}
        </div>
      ))}
      {rest.length > 5 && <button className="co-more" onClick={() => setAll(!all)}>{all ? '收起' : `查看全部 ${rest.length} 條`}</button>}
      {edit && (
        <div className="co-acts">
          <button className="co-btn" onClick={() => setFs({ id: null, supplier: '', item_code: '', unit: '', description: '', price: '', currency: 'HKD', notes: '' })}>＋ 常用供應商</button>
          <button className="co-btn pri" onClick={newOrd}>＋ 記錄購買</button>
        </div>
      )}

      {fs && createPortal(
        <div className="modal" style={{ zIndex: 60 }} onClick={e => { if (e.target === e.currentTarget) setFs(null) }}>
          <div className="sheet">
            <h2>{fs.id ? '修改供應商' : '新增供應商'}</h2>
            <div className="f-row"><label>供應商 *</label><input list="co-sup" value={fs.supplier} onChange={e => setFs({ ...fs, supplier: e.target.value })} placeholder="例：Ecolab / 藝康有限公司" autoFocus />
              <datalist id="co-sup">{[...new Set([...sup.map(x => x.supplier), ...ord.map(x => x.supplier)].filter(Boolean))].map(x => <option key={x} value={x} />)}</datalist></div>
            <div className="f-row"><label>Item code</label><input value={fs.item_code} onChange={e => setFs({ ...fs, item_code: e.target.value })} placeholder="例：5010200193" /></div>
            <div className="bh-row2">
              <div className="f-row"><label>包裝單位</label><input value={fs.unit} onChange={e => setFs({ ...fs, unit: e.target.value })} placeholder="例：CASE／箱／桶" /></div>
              <div className="f-row"><label>單價</label><div className="sup-price"><select value={fs.currency || 'HKD'} onChange={e => setFs({ ...fs, currency: e.target.value })} aria-label="貨幣"><option>HKD</option><option>MOP</option></select><input inputMode="decimal" value={fs.price} onChange={e => setFs({ ...fs, price: e.target.value })} /></div></div>
            </div>
            <div className="f-row"><label>描述</label><input value={fs.description || ''} onChange={e => setFs({ ...fs, description: e.target.value })} placeholder="貨品描述" /></div>
            <div className="f-row"><label>備註</label><input value={fs.notes} onChange={e => setFs({ ...fs, notes: e.target.value })} placeholder="例：2 x 2 公升裝／聯絡人" /></div>
            <button className="btn" onClick={saveSup}>儲存</button>
            {fs.id && <button className="btn danger sm-quiet" onClick={delSup}>刪除此供應商</button>}
            <button className="btn ghost" onClick={() => setFs(null)}>取消</button>
          </div>
        </div>, document.body
      )}
      {scan && fo && <PoScan onClose={() => setScan(false)} codesKnown={!!(fo.item_code || sup.some(x => x.item_code))} isMatch={l => l.code && (l.code === fo.item_code || sup.some(x => x.item_code === l.code))}
        onApply={(po, l) => { const names = [...new Set([...sup.map(x => x.supplier), ...ord.map(x => x.supplier)].filter(Boolean))]; const v = po.vendor; const hit = v && names.find(n => n.toLowerCase() === v.toLowerCase()); setFo(f => ({ ...f, order_date: po.orderDate || f.order_date, delivery_date: po.arrivalDate || f.delivery_date, po_no: po.po || f.po_no, supplier: hit || v || f.supplier, currency: po.currency === 'HKD' || po.currency === 'MOP' ? po.currency : f.currency, item_code: l.code || f.item_code, qty: l.qty ?? f.qty, unit: l.unit || f.unit, price: l.price ?? f.price, description: l.desc || f.description })) }} />}
      {fo && createPortal(
        <div className="modal" style={{ zIndex: 60 }} onClick={e => { if (e.target === e.currentTarget) setFo(null) }}>
          <div className="sheet">
            <h2>{fo.id ? '修改購買紀錄' : '記錄購買'}：{product.name_zh}</h2>
            <button type="button" className="co-btn" style={{ width: '100%', marginBottom: 10 }} onClick={() => setScan(true)}>📄 掃描單據自動填寫（試用）</button>
            <div className="bh-row2">
              <div className="f-row"><label>購買日期 *</label><input type="date" value={fo.order_date} onChange={e => setFo({ ...fo, order_date: e.target.value })} /></div>
              <div className="f-row"><label>數量</label><input inputMode="decimal" value={fo.qty} onChange={e => setFo({ ...fo, qty: e.target.value })} autoFocus /></div>
            </div>
            <div className="f-row"><label>供應商</label><input list="co-sup2" value={fo.supplier} onChange={e => pickSup(e.target.value)} placeholder="選擇或自行輸入" />
              <datalist id="co-sup2">{[...new Set([...sup.map(x => x.supplier), ...ord.map(x => x.supplier)].filter(Boolean))].map(x => <option key={x} value={x} />)}</datalist></div>
            <div className="bh-row2">
              <div className="f-row"><label>Item code</label><input value={fo.item_code} onChange={e => setFo({ ...fo, item_code: e.target.value })} /></div>
              <div className="f-row"><label>單位</label><input value={fo.unit} onChange={e => setFo({ ...fo, unit: e.target.value })} placeholder="CASE／箱" /></div>
            </div>
            <div className="bh-row2">
              <div className="f-row"><label>PO 編號</label><input value={fo.po_no} onChange={e => setFo({ ...fo, po_no: e.target.value })} placeholder="例：PO25012997" /></div>
              <div className="f-row"><label>單價</label><div className="sup-price"><select value={fo.currency || 'HKD'} onChange={e => setFo({ ...fo, currency: e.target.value })} aria-label="貨幣"><option>HKD</option><option>MOP</option></select><input inputMode="decimal" value={fo.price} onChange={e => setFo({ ...fo, price: e.target.value })} /></div></div>
            </div>
            <div className="f-row"><label>到貨日期</label><input type="date" value={fo.delivery_date} onChange={e => setFo({ ...fo, delivery_date: e.target.value })} /></div>
            <div className="f-row"><label>描述</label><input value={fo.description} onChange={e => setFo({ ...fo, description: e.target.value })} placeholder="貨品描述" /></div>
            <div className="f-row"><label>備註</label><input value={fo.notes} onChange={e => setFo({ ...fo, notes: e.target.value })} /></div>
            <button className="btn" onClick={saveOrd}>儲存</button>
            {fo.id && <button className="btn danger sm-quiet" onClick={delOrd}>刪除此紀錄</button>}
            <button className="btn ghost" onClick={() => setFo(null)}>取消</button>
          </div>
        </div>, document.body
      )}
    </div>
  )
}
