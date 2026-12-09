import { useBack, useCrumb } from '../../lib/nav'
import { useEffect, useRef, useState } from 'react'
import { compressImage } from '../../lib/image'
import * as api from '../../lib/api'
import { toast } from '../../lib/toast'
import Confirm from '../../components/Confirm'
import Icon from '../../components/Icon'
import { ReportModal, ListReport } from '../../components/Reports'
import SupplyReq, { floorOf } from './SupplyReq'
import SupplySort from './SupplySort'
import { Thumb, MultiImageField, useImages, setCachedImage, num, today } from './shared'
import { dmy, dmHm } from '../../lib/dates'

const EMPTY = { name: '', name_en: '', code: '', unit_price: '', category: '', unit: '件', stock: 0, min_stock: 0, status: '啟用', supplier: '', notes: '', currency: 'MOP', brand: '', item_type: '', hotel: '', photos: [] }
const CURRENCIES = ['MOP', 'HKD', 'USD']
const ITEM_TYPES = ['房間物品', '額外用品', '印刷類', '兒童用品']
const HOTELS = ['H1', 'H2', 'H3', 'ALL']
const PHOTO_COLS = ['image', 'image2', 'image3']
const loadPhotos = async id => { const [r] = await api.dbSelectIn('supplies', ['id', ...PHOTO_COLS].join(','), [id]); return PHOTO_COLS.map(c => (r || {})[c]).filter(Boolean) }
const photoCols = list => Object.fromEntries(PHOTO_COLS.map((c, i) => [c, list[i] || null]))
const priceText = (v, cur) => (v == null ? '—' : [cur, fmtMoney(v)].filter(Boolean).join(' '))
export const ASSET = '固定資產'   // 此分類獨立成「固定資產」頁，不在消耗品頁顯示
const KIND = { in: ['進貨', '#2e7d32'], out: ['出貨', '#c62828'], adj: ['盤點／調整', '#7a6a4f'] }
const money = v => (v === '' || v == null ? null : parseFloat(v) || 0)
// 登記時間（裝置本地時間）
const when = dmHm
const fmtMoney = v => (v == null ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }))

function PriceField({ label, price, currency, onPrice, onCurrency }) {
  return (
    <div className="f-row"><label>{label}</label>
      <div className="sup-price">
        <select value={currency || 'MOP'} onChange={e => onCurrency(e.target.value)} aria-label="貨幣">{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select>
        <input type="number" inputMode="decimal" value={price} onChange={e => onPrice(e.target.value)} />
      </div>
    </div>
  )
}
// 牌子、用品類別、適用酒店：物資表單與進貨表單共用
function ItemFields({ v, set }) {
  return (
    <>
      <div className="f-row"><label>牌子</label><input value={v.brand || ''} onChange={e => set({ brand: e.target.value })} /></div>
      <div className="bh-row2">
        <div className="f-row"><label>用品類別</label>
          <select value={v.item_type || ''} onChange={e => set({ item_type: e.target.value })}><option value="">（未選）</option>{ITEM_TYPES.map(c => <option key={c}>{c}</option>)}</select>
        </div>
        <div className="f-row"><label>適用酒店</label>
          <select value={v.hotel || ''} onChange={e => set({ hotel: e.target.value })}><option value="">（未選）</option>{HOTELS.map(c => <option key={c}>{c}</option>)}</select>
        </div>
      </div>
    </>
  )
}

// 客房物資消耗品：進貨（日期、數量、供應商、單價、單號）、領用、盤點；庫存由異動記錄自動計算
export default function Supplies({ d, edit, reload, reg, who, req, scope, onExport }) {
  const asset = scope === 'asset'
  const title = asset ? ASSET : '客房物資消耗品'
  const [sub, setSub] = useState('list')            // list／log（全部異動記錄）／req（領用單）
  const [q, setQ] = useState('')
  const [fk, setFk] = useState('all')               // all／low／off
  const [ck, setCk] = useState('')
  const [pv, setPv] = useState(null)                // 開緊邊個物資嘅詳情
  const [form, setForm] = useState(null)
  const [pics, setPics] = useState([])              // 詳情頁相片（最多 3 張）
  const [rec, setRec] = useState(null)              // 進貨／領用／盤點視窗
  const [mv, setMv] = useState(null)                // 全部異動記錄
  const [delMv, setDelMv] = useState(null)
  const [delS, setDelS] = useState(null)
  const [sorting, setSorting] = useState(false)
  const [lq, setLq] = useState('')
  const [lk, setLk] = useState('all')               // 記錄頁篩選：in／out／all
  const list = d.supplies.filter(s => (s.category === ASSET) === asset)
  const img = useImages('supplies', list.map(s => s.id))
  const loadMv = () => api.dbSelect('supply_moves', { order: 'happened_on', asc: false }).then(setMv).catch(ex => { toast('讀取記錄失敗：' + ex.message); setMv(prev => prev || []) })
  useEffect(() => { loadMv() }, [])
  useEffect(() => {
    setPics([])
    if (!pv) return
    let dead = false
    loadPhotos(pv).then(p => { if (!dead) setPics(p) }).catch(() => {})
    return () => { dead = true }
  }, [pv, d.supplies])
  useBack(sub === 'log' || sub === 'req', () => setSub('list'), 2)
  useCrumb(sub === 'log' ? '進出貨記錄' : '', 2)

  const active = s => s.status !== '停用'
  const low = s => active(s) && num(s.min_stock) > 0 && num(s.stock) < num(s.min_stock)
  const movesOf = id => (mv || []).filter(m => m.supply_id === id)
  const lastIn = id => movesOf(id).find(m => m.kind === 'in')
  const nameOf = id => (list.find(s => s.id === id) || {}).name || `#${id}`
  const neg = s => active(s) && num(s.stock) < 0
  const negN = list.filter(neg).length, lowN = list.filter(low).length, offN = list.filter(s => !active(s)).length

  const shown = list.filter(s => {
    if (fk === 'low' && !low(s)) return false
    if (fk === 'neg' && !neg(s)) return false
    if (fk === 'off' ? active(s) : (fk !== 'low' && !active(s))) return false
    if (ck && s.category !== ck) return false
    const t = q.trim().toLowerCase()
    return !t || [s.name, s.name_en, s.code, s.category, s.supplier, s.notes, s.brand, s.item_type, s.hotel].join(' ').toLowerCase().includes(t)
  })
  const allCats = [...d.supplyCats.map(c => c.name), ...new Set(d.supplies.map(s => s.category).filter(c => c && !d.supplyCats.some(x => x.name === c)))]
  const catNames = asset ? [ASSET] : allCats.filter(c => c !== ASSET)
  const groups = catNames.map(c => ({ c, items: shown.filter(s => s.category === c) })).filter(g => g.items.length)
  const noCat = shown.filter(s => !s.category || !catNames.includes(s.category))
  if (noCat.length) groups.push({ c: '（未分類）', items: noCat })

  // 相片另外讀取；讀不到就不開表單，避免儲存時把原有相片清掉
  async function open(s) {
    if (!s) { setForm({ ...EMPTY, category: catNames[0] || '' }); return }
    try {
      const photos = await loadPhotos(s.id)
      setForm({ ...s, unit_price: s.unit_price ?? '', photos, origPhotos: photos })
    } catch (ex) { toast('讀取相片失敗：' + ex.message) }
  }
  async function openIn(s) {
    try {
      const photos = await loadPhotos(s.id)
      setRec({ s, kind: 'in', qty: '', date: today(), supplier: s.supplier || '', price: '', currency: s.currency || 'MOP', invoice: '', note: '', brand: s.brand || '', item_type: s.item_type || '', hotel: s.hotel || '', photos, origPhotos: photos })
    } catch (ex) { toast('讀取相片失敗：' + ex.message) }
  }
  // 詳情頁直接加／移除相片（最多 3 張），即時儲存
  const picInp = useRef()
  const [picBusy, setPicBusy] = useState(false)
  async function savePics(id, list) {
    await api.dbUpdate('supplies', id, photoCols(list))
    setCachedImage('supplies', id, list[0]); setPics(list); reload()
  }
  async function addPics(s, e) {
    const files = [...e.target.files].slice(0, 3 - pics.length); e.target.value = ''
    if (!files.length) return
    setPicBusy(true)
    try {
      const added = []
      for (const f of files) added.push((await compressImage(f, 900, 0.7)).dataUrl)
      await savePics(s.id, [...pics, ...added].slice(0, 3)); toast('已加相片')
    } catch (ex) { toast('加相片失敗：' + ex.message) }
    setPicBusy(false)
  }
  async function removePic(s, i) {
    try { await savePics(s.id, pics.filter((_, k) => k !== i)); toast('已移除相片') } catch (ex) { toast('移除失敗：' + ex.message) }
  }
  const samePhotos = (a, b) => a.length === b.length && a.every((x, i) => x === b[i])
  async function save() {
    if (!form.name.trim()) { toast('請填物資名稱'); return }
    const row = { name: form.name.trim(), name_en: (form.name_en || '').trim(), code: (form.code || '').trim(), unit_price: money(form.unit_price), category: form.category || '其他', unit: (form.unit || '').trim() || '件', min_stock: num(form.min_stock), status: form.status, supplier: (form.supplier || '').trim(), notes: (form.notes || '').trim(), currency: form.currency || 'MOP', brand: (form.brand || '').trim(), item_type: form.item_type || '', hotel: form.hotel || '' }
    try {
      const changed = !form.id || !samePhotos(form.photos, form.origPhotos || [])
      if (changed) Object.assign(row, photoCols(form.photos))
      if (form.id) { await api.dbUpdate('supplies', form.id, row); if (changed) setCachedImage('supplies', form.id, form.photos[0]) }
      else {
        const r = await api.dbInsert('supplies', { ...row, sort_order: Math.max(0, ...d.supplies.filter(s => s.category === row.category).map(s => s.sort_order || 0)) + 1 })
        setCachedImage('supplies', r.id, form.photos[0])
        if (num(form.stock) > 0) await api.dbInsert('supply_moves', { supply_id: r.id, kind: 'adj', qty: num(form.stock), happened_on: today(), note: '期初庫存', by_name: who || '' })
      }
      toast('已儲存'); setForm(null); reload(); loadMv()
    } catch (ex) { toast('儲存失敗：' + ex.message) }
  }
  async function removeSupply(s) {
    try { await api.dbDelete('supplies', s.id); toast('已刪除'); setDelS(null); setForm(null); setPv(null); reload(); loadMv() } catch (ex) { toast('刪除失敗：' + ex.message) }
  }
  async function doRec() {
    const r = rec, s = r.s, qty = num(r.qty)
    try {
      if (r.kind === 'count') {
        if (r.qty === '' || qty < 0) { toast('請填實際剩餘數量'); return }
        const delta = qty - num(s.stock)
        if (delta === 0) { toast('與系統庫存相同，無需調整'); return }
        await api.dbInsert('supply_moves', { supply_id: s.id, kind: 'adj', qty: delta, happened_on: r.date || today(), note: ['盤點', r.note].filter(Boolean).join('：'), by_name: who || '' })
      } else {
        if (qty <= 0) { toast('請填數量'); return }
        if (r.kind === 'out' && qty > num(s.stock)) { toast(`庫存僅有 ${s.stock}，不足以領用 ${qty}`); return }
        await api.dbInsert('supply_moves', { supply_id: s.id, kind: r.kind, qty, happened_on: r.date || today(), supplier: r.kind === 'in' ? (r.supplier || '').trim() : '', unit_price: r.kind === 'in' ? money(r.price) : null, currency: r.kind === 'in' && money(r.price) != null ? r.currency : '', invoice_no: r.kind === 'in' ? (r.invoice || '').trim() : '', note: (r.note || '').trim(), by_name: who || '' })
        // 進貨時一併更新物資資料（只寫有改動的欄位）
        if (r.kind === 'in') {
          const row = {}
          if (r.brand.trim() !== (s.brand || '')) row.brand = r.brand.trim()
          if (r.item_type !== (s.item_type || '')) row.item_type = r.item_type
          if (r.hotel !== (s.hotel || '')) row.hotel = r.hotel
          const changed = !samePhotos(r.photos, r.origPhotos)
          if (changed) Object.assign(row, photoCols(r.photos))
          if (Object.keys(row).length) {
            try { await api.dbUpdate('supplies', s.id, row); if (changed) setCachedImage('supplies', s.id, r.photos[0]) }
            catch (ex) { toast('進貨已記錄，但物資資料更新失敗：' + ex.message); setRec(null); reload(); loadMv(); return }
          }
        }
      }
      toast(r.kind === 'in' ? '已進貨' : r.kind === 'out' ? '已記錄領用' : '已盤點'); setRec(null); reload(); loadMv()
    } catch (ex) { toast('儲存失敗：' + ex.message) }
  }
  async function removeMove(m) {
    try { await api.dbDelete('supply_moves', m.id); toast('已刪除記錄，庫存已重算'); setDelMv(null); reload(); loadMv() } catch (ex) { toast('刪除失敗：' + ex.message) }
  }

  const ids = new Set(list.map(s => s.id))
  const logRows = (mv || []).filter(m => {
    if (!ids.has(m.supply_id)) return false
    if (lk !== 'all' && m.kind !== lk) return false
    const t = lq.trim().toLowerCase()
    return !t || [nameOf(m.supply_id), m.supplier, m.invoice_no, m.note].join(' ').toLowerCase().includes(t)
  })
  const logReport = () => ({
    title: lk === 'in' ? '進貨記錄' : lk === 'out' ? '出貨記錄' : '進出貨記錄',
    filterText: lq.trim() ? `搜尋「${lq.trim()}」` : '全部',
    cols: ['日期', '物資', '類別', '數量', '供應商', '單價', '單號／備註', '登記人', '登記時間'],
    groups: [{ name: lk === 'in' ? '進貨' : lk === 'out' ? '出貨' : '進出貨', rows: logRows.map(m => ({ cells: [m.happened_on, nameOf(m.supply_id), (list.find(s => s.id === m.supply_id) || {}).category || '—', (m.kind === 'out' ? '−' : m.kind === 'adj' && m.qty > 0 ? '+' : '') + m.qty, m.supplier || '—', priceText(m.unit_price, m.currency), [m.invoice_no, (m.note || '').split('｜').filter(Boolean).join(' ')].filter(Boolean).join('　') || '—', m.by_name || '—', when(m.created_at) || '—'], cls: ['', '', '', '', '', '', '', '', ''] })) }],
  })
  if (reg) reg.current = () => sub === 'log' ? logReport() : ({
    title,
    filterText: [fk === 'low' ? '需補貨' : fk === 'neg' ? '負數庫存' : fk === 'off' ? '停用' : '', ck, q.trim() && `搜尋「${q.trim()}」`].filter(Boolean).join(' · ') || '全部（啟用中）',
    cols: ['名稱', '編碼', '英文名', '牌子', '類別', '酒店', '單價', '庫存', '最低', '最近進貨', '供應商'],
    groups: groups.map(g => ({ name: g.c, rows: g.items.map(s => { const li = lastIn(s.id); return { photo: img(s.id), cells: [s.name, s.code || '—', s.name_en || '—', s.brand || '—', s.item_type || '—', s.hotel || '—', priceText(s.unit_price, s.currency), `${s.stock} ${s.unit}`, num(s.min_stock) || '—', li ? `${dmy(li.happened_on)}（${li.qty}）` : '—', (li && li.supplier) || s.supplier || '—'], cls: ['', '', '', '', '', '', '', low(s) ? 'rpt-red' : '', '', '', ''] } }) })),
  })
  const pvS = pv ? list.find(x => x.id === pv) : null

  if (sub === 'req' && req) return <SupplyReq who={who} defFloor={floorOf(req.session)} canEdit={req.canEdit} canSubmit={req.canSubmit} />

  if (sub === 'log') {
    return (
      <>
        <div className="sup-acts">
          <button type="button" onClick={onExport}><Icon name="export" size={22} width={2} /><span>匯出記錄</span></button>
        </div>
        <div className="fstk nt">
          <div className="srch-row"><input className="search-inp" placeholder="🔍 搜尋物資、供應商、單號" value={lq} onChange={e => setLq(e.target.value)} /></div>
          <div className="chips" style={{ marginBottom: 6 }}>{[['all', '全部'], ['in', '進貨'], ['out', '出貨']].map(([k, t]) => <button key={k} className={`chip ${lk === k ? 'on' : ''}`} onClick={() => setLk(k)}>{t}</button>)}</div>
        </div>
        {!mv && <div className="note">載入中…</div>}
        {mv && logRows.length === 0 && <div className="note">沒有符合的記錄</div>}
        <div className="bh-batches" style={{ marginTop: 4 }}>
          {logRows.slice(0, 300).map(m => (
            <div key={m.id} className="bh-b" style={{ alignItems: 'flex-start', gap: 8 }}>
              <i className="bh-dot" style={{ background: KIND[m.kind][1], marginTop: 6 }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <b>{nameOf(m.supply_id)}</b>　<small style={{ color: 'var(--sub)' }}>{dmy(m.happened_on)}</small>
                <small style={{ display: 'block', color: 'var(--sub)' }}>{[KIND[m.kind][0], m.supplier, m.unit_price != null && `單價 ${priceText(m.unit_price, m.currency)}`, m.invoice_no && `單號 ${m.invoice_no}`, (m.note || '').split('｜').filter(Boolean).join(' ')].filter(Boolean).join('　·　')}</small>
                <small style={{ display: 'block', color: 'var(--ink)' }}>登記：{m.by_name || '—'}　{when(m.created_at)}</small>
              </span>
              <b style={{ color: KIND[m.kind][1] }}>{m.kind === 'out' ? '−' : m.kind === 'adj' && m.qty > 0 ? '+' : ''}{m.qty}</b>
              {edit && <button className="linky" style={{ color: 'var(--red)' }} onClick={() => setDelMv(m)}>✕</button>}
            </div>
          ))}
        </div>
        {delMv && <Confirm text={`將刪除這筆${KIND[delMv.kind][0]}記錄（${nameOf(delMv.supply_id)}，${delMv.qty}），庫存會自動重算。`} onConfirm={() => removeMove(delMv)} onCancel={() => setDelMv(null)} />}
      </>
    )
  }

  return (
    <>
      <div className="sup-acts">
        {[req && ['clipcheck', '領用單', () => setSub('req')], ['history', '進出貨記錄', () => setSub('log')], edit && ['sort', '調整排序', () => setSorting(true)], ['export', '匯出', onExport]].filter(Boolean).map(([ic, t, fn]) => (
          <button type="button" key={t} onClick={fn}><Icon name={ic} size={22} width={2} /><span>{t}</span></button>
        ))}
      </div>
      <div className="fstk nt">
        <div className="srch-row">
          <input className="search-inp" placeholder="🔍 搜尋名稱、編碼、供應商" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div className="df-grid" style={{ marginBottom: 6 }}>
          <select className="df-sel" value={fk} onChange={e => setFk(e.target.value)}>
            <option value="all">{`全部 ${list.filter(active).length}`}</option>
            {lowN > 0 && <option value="low">{`🛒 補貨 ${lowN}`}</option>}
            {negN > 0 && <option value="neg">{`⚠ 負數庫存 ${negN}`}</option>}
            {offN > 0 && <option value="off">{`停用 ${offN}`}</option>}
          </select>
          {!asset && <select className="df-sel" value={ck} onChange={e => setCk(e.target.value)}>
            <option value="">所有分類</option>
            {catNames.map(c => <option key={c} value={c}>{c}</option>)}
          </select>}
        </div>
      </div>
      {groups.length === 0 && <div className="note">{list.length ? '沒有符合的物資' : edit ? '尚無物資，按右下角「＋」新增' : '尚無物資'}</div>}
      {groups.map(g => (
        <div key={g.c}>
          <div className="bh-grp">{g.c}<span>{g.items.length}</span></div>
          <div className="sq-grid sq-eq">
            {g.items.map(s => (
              <button className={`sq-card ${!active(s) ? 'off' : ''}`} key={s.id} onClick={() => setPv(s.id)}>
                <Thumb src={img(s.id)} fallback="🧴" size={64} />
                <span className="sq-name">{s.name}</span>
                <span className={`sq-n ${low(s) || neg(s) ? 'low' : ''}`}>{s.stock}<small>{!active(s) ? '停用' : neg(s) ? `負數 · ${s.unit}` : low(s) ? `需補貨 · ${s.unit}` : `庫存 · ${s.unit}`}</small></span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {edit && <button className="fab" onClick={() => open(null)}>＋</button>}

      {pvS && (() => {
        const s = pvS, ms = movesOf(s.id), li = lastIn(s.id)
        return (
          <div className="modal" onClick={e => { if (e.target === e.currentTarget) setPv(null) }}>
            <div className="sheet" style={{ padding: 12 }}>
              <div className="c-item bh-card" style={!active(s) ? { opacity: .6 } : undefined}>
                <div className="bh-item" style={{ cursor: 'default' }}>
                  {edit && !pics.length && !img(s.id)
                    ? <button type="button" className="bh-thumb no-img sup-thumb-add" style={{ width: 72, height: 72 }} onClick={() => picInp.current.click()} disabled={picBusy}><span>{picBusy ? '…' : '＋'}</span><small>加相片</small></button>
                    : <Thumb src={img(s.id)} fallback="🧴" size={72} zoom />}
                  <div className="bh-main">
                    <div className="bh-name">{s.name}{!active(s) && <span className="badge b-gray">停用</span>}</div>
                    <div className="bh-sub">{s.category} · 單位：{s.unit}</div>
                  </div>
                  <div className="bh-stock">
                    <div className={`bh-sn ${low(s) ? 'low' : ''}`}>{s.stock}</div>
                    <div className="bh-sl">{low(s) ? '需補貨' : '庫存'}</div>
                    {num(s.min_stock) > 0 && <div className="bh-sl">最低 {s.min_stock}</div>}
                  </div>
                </div>
                <input ref={picInp} type="file" accept="image/*" multiple hidden onChange={e => addPics(s, e)} />
                {(pics.length > 1 || (edit && pics.length > 0)) && (
                  <div className="sup-pics">
                    {pics.map((p, i) => <div key={i}><Thumb src={p} size={90} zoom />{edit && <button type="button" className="linky" onClick={() => removePic(s, i)}>移除</button>}</div>)}
                    {edit && pics.length < 3 && <button type="button" className="sup-pic-add" onClick={() => picInp.current.click()} disabled={picBusy}>{picBusy ? '處理中…' : '＋ 加相片'}</button>}
                  </div>
                )}
                <div className="bh-info">
                  <div><span>牌子</span><b>{s.brand || '—'}</b></div>
                  <div><span>用品類別</span><b>{s.item_type || '—'}</b></div>
                  <div><span>適用酒店</span><b>{s.hotel || '—'}</b></div>
                  <div><span>編碼</span><b>{s.code || '—'}</b></div>
                  <div><span>英文名</span><b>{s.name_en || '—'}</b></div>
                  <div><span>單價</span><b>{priceText(s.unit_price, s.currency)}</b></div>
                  <div><span>常用供應商</span><b>{s.supplier || '—'}</b></div>
                  <div><span>最近進貨</span><b>{li ? `${dmy(li.happened_on)}　${li.qty} ${s.unit}${li.supplier ? '　' + li.supplier : ''}` : '尚無進貨記錄'}</b></div>
                  {s.notes && <div><span>備註</span><b>{s.notes}</b></div>}
                </div>
                <div className="bh-batches">
                  <div className="bh-bt">進貨／領用記錄{mv ? `（${ms.length}）` : ''}</div>
                  {!mv && <div className="note">載入中…</div>}
                  {mv && ms.length === 0 && <div className="note" style={{ margin: '4px 0' }}>尚無記錄</div>}
                  {ms.slice(0, 30).map(m => (
                    <div key={m.id} className="bh-b" style={{ alignItems: 'flex-start', gap: 8 }}>
                      <i className="bh-dot" style={{ background: KIND[m.kind][1], marginTop: 6 }} />
                      <span style={{ flex: 1, minWidth: 0 }}>
                        {dmy(m.happened_on)}　<small style={{ color: 'var(--sub)' }}>{KIND[m.kind][0]}</small>
                        {(m.supplier || m.unit_price != null || m.invoice_no || m.note) && <small style={{ display: 'block', color: 'var(--sub)' }}>{[m.supplier, m.unit_price != null && `單價 ${priceText(m.unit_price, m.currency)}`, m.invoice_no && `單號 ${m.invoice_no}`, m.note].filter(Boolean).join('　·　')}</small>}
                      </span>
                      <b style={{ color: KIND[m.kind][1] }}>{m.kind === 'out' ? '−' : m.kind === 'adj' && m.qty > 0 ? '+' : ''}{m.qty}</b>
                      {edit && <button className="linky" style={{ color: 'var(--red)' }} onClick={() => setDelMv(m)}>✕</button>}
                    </div>
                  ))}
                  {ms.length > 30 && <div className="note" style={{ margin: '4px 0' }}>只顯示最近 30 筆，其餘請到右上角 📋 記錄頁查看</div>}
                </div>
                {edit && (
                  <div className="bh-acts">
                    <button className="btn ghost" onClick={() => openIn(s)}>＋ 進貨</button>
                    <button className="btn ghost" onClick={() => setRec({ s, kind: 'out', qty: '', date: today(), note: '' })}>領用</button>
                    <button className="btn ghost" onClick={() => setRec({ s, kind: 'count', qty: '', date: today(), note: '' })}>盤點</button>
                    <button className="btn ghost" onClick={() => open(s)}>編輯</button>
                  </div>
                )}
              </div>
              <button className="btn ghost" onClick={() => setPv(null)}>關閉</button>
            </div>
          </div>
        )
      })()}

      {rec && (
        <div className="modal" style={{ zIndex: 55 }} onClick={e => { if (e.target === e.currentTarget) setRec(null) }}>
          <div className="sheet">
            <h2>{rec.kind === 'in' ? '進貨' : rec.kind === 'out' ? '領用' : '盤點'}：{rec.s.name}</h2>
            {rec.kind === 'count' && <p className="src-note">系統庫存 {rec.s.stock} {rec.s.unit}。填實際剩餘數量，系統會記錄差額並自動調整庫存。</p>}
            <div className="bh-row2">
              <div className="f-row"><label>{rec.kind === 'count' ? '實際剩餘 *' : `數量（${rec.s.unit}）*`}</label><input type="number" inputMode="numeric" value={rec.qty} onChange={e => setRec({ ...rec, qty: e.target.value })} autoFocus /></div>
              <div className="f-row"><label>{rec.kind === 'in' ? '進貨日期' : rec.kind === 'out' ? '領用日期' : '盤點日期'}</label><input type="date" value={rec.date} onChange={e => setRec({ ...rec, date: e.target.value })} /></div>
            </div>
            {rec.kind === 'in' && (
              <>
                <div className="f-row"><label>供應商</label><input value={rec.supplier} onChange={e => setRec({ ...rec, supplier: e.target.value })} list="sp-suppliers" /></div>
                <datalist id="sp-suppliers">{[...new Set([...list.map(s => s.supplier), ...(mv || []).map(m => m.supplier)].filter(Boolean))].map(x => <option key={x} value={x} />)}</datalist>
                <div className="bh-row2">
                  <PriceField label="單價（可留空）" price={rec.price} currency={rec.currency} onPrice={v => setRec({ ...rec, price: v })} onCurrency={v => setRec({ ...rec, currency: v })} />
                  <div className="f-row"><label>單號／發票號</label><input value={rec.invoice} onChange={e => setRec({ ...rec, invoice: e.target.value })} /></div>
                </div>
                <ItemFields v={rec} set={patch => setRec({ ...rec, ...patch })} />
                <MultiImageField value={rec.photos} onChange={photos => setRec(r => ({ ...r, photos }))} />
              </>
            )}
            <div className="f-row"><label>備註</label><input value={rec.note} onChange={e => setRec({ ...rec, note: e.target.value })} /></div>
            <button className="btn" onClick={doRec}>確認</button>
            <button className="btn ghost" onClick={() => setRec(null)}>取消</button>
          </div>
        </div>
      )}

      {form && (
        <div className="modal" style={{ zIndex: 55 }} onClick={e => { if (e.target === e.currentTarget) setForm(null) }}>
          <div className="sheet">
            <h2>{form.id ? '編輯物資' : '新增物資'}</h2>
            <div className="f-row"><label>名稱 *</label><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div className="f-row"><label>英文名</label><input value={form.name_en || ''} onChange={e => setForm({ ...form, name_en: e.target.value })} /></div>
            <div className="bh-row2">
              <div className="f-row"><label>編碼</label><input value={form.code || ''} onChange={e => setForm({ ...form, code: e.target.value })} /></div>
              <PriceField label="單價" price={form.unit_price} currency={form.currency} onPrice={v => setForm({ ...form, unit_price: v })} onCurrency={v => setForm({ ...form, currency: v })} />
            </div>
            <ItemFields v={form} set={patch => setForm({ ...form, ...patch })} />
            <div className="f-row"><label>分類</label>
              <select className="df-sel" value={form.category || ''} onChange={e => setForm({ ...form, category: e.target.value })}>
                <option value="">（未分類）</option>{allCats.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="bh-row3">
              <div className="f-row"><label>單位</label><input value={form.unit} onChange={e => setForm({ ...form, unit: e.target.value })} placeholder="件／箱／包" /></div>
              <div className="f-row"><label>{form.id ? '庫存' : '期初庫存'}</label><input type="number" inputMode="numeric" value={form.stock} disabled={!!form.id} onChange={e => setForm({ ...form, stock: e.target.value })} /></div>
              <div className="f-row"><label>最低庫存</label><input type="number" inputMode="numeric" value={form.min_stock} onChange={e => setForm({ ...form, min_stock: e.target.value })} /></div>
            </div>
            {form.id && <p className="src-note">庫存只可用「進貨」「領用」「盤點」更改。</p>}
            <div className="f-row"><label>常用供應商</label><input value={form.supplier || ''} onChange={e => setForm({ ...form, supplier: e.target.value })} /></div>
            <div className="f-row"><label>狀態</label>
              <select className="df-sel" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option>啟用</option><option>停用</option></select>
            </div>
            <div className="f-row"><label>備註</label><input value={form.notes || ''} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
            <MultiImageField value={form.photos} onChange={photos => setForm(f => ({ ...f, photos }))} />
            <button className="btn" onClick={save}>儲存</button>
            {form.id && <button className="btn danger" onClick={() => setDelS(form)}>刪除</button>}
            <button className="btn ghost" onClick={() => setForm(null)}>取消</button>
          </div>
        </div>
      )}
      {delS && <Confirm text={`會刪除物資「${delS.name}」及其全部進貨、領用記錄。`} onConfirm={() => removeSupply(delS)} onCancel={() => setDelS(null)} />}
      {delMv && <Confirm text={`將刪除這筆${KIND[delMv.kind][0]}記錄（${nameOf(delMv.supply_id)}，${delMv.qty}），庫存會自動重算。`} onConfirm={() => removeMove(delMv)} onCancel={() => setDelMv(null)} />}
      {sorting && <SupplySort items={list} cats={catNames} defCat={ck} onClose={() => setSorting(false)} onSaved={() => { setSorting(false); reload() }} />}
    </>
  )
}
