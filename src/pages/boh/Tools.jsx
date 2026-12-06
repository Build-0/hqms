import { SqChip } from '../../components/ui'
import { useMemo, useState } from 'react'
import * as api from '../../lib/api'
import { toast } from '../../lib/toast'
import Confirm from '../../components/Confirm'
import { Thumb, ImageField, useImages, useLastOrder, setCachedImage, ListManager, num } from './shared'
import Bins from './Bins'
import ToolOrders from './ToolOrders'

const DIST = ['垃圾桶', '洗手液器']   // 按位置記數量嘅分類（數量以分佈頁為準）
const DIST_ICO = { 垃圾桶: '🗑', 洗手液器: '🧴' }
const EMPTY = { name: '', category: '', stock: 0, in_use: 0, min_stock: 0, status: '啟用', notes: '', image: '' }

export default function Tools({ d, edit, reload, reg, init, embedded }) {
  const [q, setQ] = useState('')
  const [fk, setFk] = useState(init?.fk || 'all')   // 狀態：all／low／off
  const [ck, setCk] = useState('')        // 分類（可與狀態同時生效）
  const [form, setForm] = useState(null)
  const [orig, setOrig] = useState('')
  const [del, setDel] = useState(null)
  const [mgr, setMgr] = useState(false)
  const [binView, setBinView] = useState(false)   // 分佈頁：false 或分類名（垃圾桶／洗手液器）
  const [fromBin, setFromBin] = useState(false)
  const [tab, setTab] = useState('info')   // 編輯頁分頁：info 工具資料／po 購買紀錄
  const tools = d.tools
  const img = useImages('tools', tools.map(t => t.id))
  const po = useLastOrder('tool_orders', 'tool_id', !form)
  const poN = tools.filter(t => po.has(t.id)).length
  const low = t => t.status !== '停用' && num(t.min_stock) > 0 && num(t.stock) < num(t.min_stock)
  // 垃圾桶款式：數量以「垃圾桶分佈」為準（在用＝使用中位置、庫存＝倉位置）
  const isBin = t => DIST.includes(t.category)
  const binSum = (t, k) => (d.binCounts || []).filter(r => r.tool_id === t.id && ((d.binAreas || []).find(a => a.id === r.area_id) || {}).kind === k).reduce((n, r) => n + r.qty, 0)
  const lowN = tools.filter(low).length, offN = tools.filter(t => t.status === '停用').length

  const shown = useMemo(() => tools.filter(t => {
    if (fk === 'low' && !low(t)) return false
    if (fk === 'off' && t.status !== '停用') return false
    if (fk === 'on' && t.status === '停用') return false
    if (fk === 'po' && !po.has(t.id)) return false
    if (fk === 'nopo' && po.has(t.id)) return false
    if (ck && t.category !== ck) return false
    const s = q.trim().toLowerCase()
    return !s || [t.name, t.category, t.notes].join(' ').toLowerCase().includes(s)
  }), [tools, q, fk, ck, po])

  const catNames = [...d.toolCats.map(c => c.name), ...new Set(tools.map(t => t.category).filter(c => c && !d.toolCats.some(x => x.name === c)))]
  const groups = catNames.map(c => ({ c, items: shown.filter(t => t.category === c) })).filter(g => g.items.length)
  const noCat = shown.filter(t => !t.category || !catNames.includes(t.category))
  if (noCat.length) groups.push({ c: '（未分類）', items: noCat })

  function open(t) {
    const image = t ? img(t.id) || '' : ''
    setOrig(image)
    setTab('info')
    setForm(t ? { ...t, image } : { ...EMPTY, category: d.toolCats[0]?.name || '' })
  }
  async function save() {
    if (!form.name.trim()) { toast('請填工具名稱'); return }
    const row = { name: form.name.trim(), category: form.category, stock: num(form.stock), in_use: num(form.in_use), min_stock: num(form.min_stock), status: form.status, notes: form.notes || '' }
    try {
      if (form.image !== orig) row.image = form.image || null
      if (form.id && DIST.includes(form.category)) {   // 庫存＝倉位置合計：改動記入該分類嘅「倉庫（庫存）」
        const wh = (d.binAreas || []).find(a => !a.floor && a.name === '倉庫（庫存）' && (a.cat || '垃圾桶') === form.category)
        if (wh) {
          const mine = (d.binCounts || []).filter(r => r.tool_id === form.id)
          const other = mine.filter(r => r.area_id !== wh.id && ((d.binAreas || []).find(a => a.id === r.area_id) || {}).kind === 'store').reduce((n, r) => n + r.qty, 0)
          const qty = Math.max(0, row.stock - other), cur = mine.find(r => r.area_id === wh.id)
          if (cur) await api.dbUpdate('bin_counts', cur.id, { qty }); else if (qty) await api.dbInsert('bin_counts', { tool_id: form.id, area_id: wh.id, qty })
          row.stock = qty + other
        }
        row.in_use = binSum(form, 'use')
      }
      if (form.id) { await api.dbUpdate('tools', form.id, row); if (form.image !== orig) setCachedImage('tools', form.id, form.image) }
      else { const r = await api.dbInsert('tools', { ...row, sort_order: tools.length + 1, image: form.image || null }); setCachedImage('tools', r.id, form.image) }
      toast('已儲存'); closeForm(); reload()
    } catch (ex) { toast('儲存失敗：' + ex.message) }
  }
  async function remove(t) {
    try { await api.dbDelete('tools', t.id); toast('已刪除'); setDel(null); setForm(null); reload() } catch (ex) { toast('刪除失敗：' + ex.message) }
  }

  const binOnly = groups.length > 0 && groups.every(g => DIST.includes(g.c))   // 只匯出垃圾桶：用「使用中／倉／停用／合共」
  if (reg) reg.current = () => ({
    title: '清潔工具',
    filterText: [fk === 'po' ? '有購買紀錄' : fk === 'nopo' ? '沒有購買紀錄' : fk === 'low' ? '需補貨' : fk === 'off' ? '停用' : fk === 'on' ? '啟用' : '', ck, q.trim() && `搜尋「${q.trim()}」`].filter(Boolean).join(' · ') || '全部工具',
    cols: binOnly ? ['名稱', '使用中', '倉', '停用', '合共'] : ['名稱', '庫存', '在用', '最低', '狀態'],
    groups: groups.map(g => ({
      name: g.c,
      rows: g.items.map(t => binOnly
        ? { photo: img(t.id), cells: [t.name, binSum(t, 'use'), binSum(t, 'store'), binSum(t, 'off'), binSum(t, 'use') + binSum(t, 'store') + binSum(t, 'off')], cls: ['', '', '', '', ''] }
        : { photo: img(t.id), cells: [t.name, t.stock, num(t.in_use) || 0, num(t.min_stock) || '—', t.status], cls: ['', low(t) ? 'rpt-red' : '', '', '', ''] }),
    })),
  })
  const closeForm = () => { setForm(null); if (fromBin) { const c = fromBin; setFromBin(false); setBinView(c) } }   // 由分佈頁開嘅編輯，關閉後返回分佈頁
  if (binView) return <Bins d={d} edit={edit} reload={reload} reg={reg} cat={binView} onClose={() => { setBinView(false); reload() }} onEditTool={t => { setFromBin(t.category); setBinView(false); open(t) }} />
  const chip = (k, t) => <SqChip key={k} on={fk === k} onClick={() => setFk(k)} label={t} />
  return (
    <>
      {!embedded && <div className="fstk">
      <div className="srch-row">
        <input className="search-inp" placeholder="🔍 搜尋工具名稱、分類" value={q} onChange={e => setQ(e.target.value)} />
        {edit && <button className="tb-btn sq" title="管理分類" onClick={() => setMgr(true)}>⚙</button>}
      </div>
      <div className="df-grid" style={{ marginBottom: 6 }}>
        <select className="df-sel" value={fk} onChange={e => setFk(e.target.value)}>
          <option value="all">{`全部 ${tools.length}`}</option>
          {lowN > 0 && <option value="low">{`🛒 需補貨 ${lowN}`}</option>}
          {offN > 0 && <option value="off">{`停用 ${offN}`}</option>}
          {poN > 0 && <option value="po">{`🧾 有購買紀錄 ${poN}`}</option>}
          {poN > 0 && <option value="nopo">{`沒有購買紀錄 ${tools.length - poN}`}</option>}
        </select>
        <select className="df-sel" value={ck} onChange={e => setCk(e.target.value)}>
          <option value="">所有分類</option>
          {d.toolCats.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
        </select>
      </div>
      </div>}
      {groups.length === 0 && <div className="note">沒有符合的工具</div>}
      {groups.map(g => (
        <div key={g.c}>
          <div className="bh-grp">{g.c}<span>{g.items.length}</span></div>
          {DIST.includes(g.c) && !embedded && fk === 'all' && !q.trim() ? (() => {
            const u = g.items.reduce((n, t) => n + binSum(t, 'use'), 0), s = g.items.reduce((n, t) => n + binSum(t, 'store'), 0), o = g.items.reduce((n, t) => n + binSum(t, 'off'), 0)
            return (
              <button className="bn-entry" onClick={() => setBinView(g.c)}>
                <span className="bn-entry-ico">{DIST_ICO[g.c]}</span>
                <span className="bn-entry-t"><b>{g.c} 合共 {u + s + o}</b><small>使用中 {u} ・ 倉 {s} ・ 停 {o}　｜　{g.items.length} 款</small></span>
                <span className="bn-entry-go">查看分佈 ›</span>
              </button>
            )
          })() : <div className="sq-grid sq-eq">
            {g.items.map(t => (
              <button className={`sq-card ${t.status === '停用' ? 'off' : ''}`} key={t.id} onClick={() => edit && open(t)}>
                <Thumb src={img(t.id)} fallback="🧹" size={64} />
                <span className="sq-name">{t.name}</span>
                {isBin(t) && !embedded
                  ? <span className="sq-n">{binSum(t, 'use')}<small>使用中</small><small>倉 {binSum(t, 'store')} ・ 停 {binSum(t, 'off')}</small></span>
                  : <span className={`sq-n ${low(t) ? 'low' : ''}`}>{t.stock}<small>{t.status === '停用' ? '停用' : low(t) ? '需補貨' : '庫存'}</small></span>}
                {po.has(t.id) && <span className="sq-po">購買 {po.get(t.id)}</span>}
              </button>
            ))}
          </div>}
        </div>
      ))}
      {edit && !embedded && <button className="fab" onClick={() => open(null)}>＋</button>}

      {form && (
        <div className="modal" onClick={e => { if (e.target === e.currentTarget) closeForm() }}>
          <div className={form.id ? 'sheet sheet-tabs' : 'sheet'}>
            <h2>{form.id ? '編輯工具' : '新增工具'}</h2>
            {form.id && <div className="seg po-seg">{[['info', '工具資料'], ['po', '🛒 購買紀錄']].map(([v, t]) => <button type="button" key={v} className={tab === v ? 'on' : ''} onClick={() => setTab(v)}>{t}</button>)}</div>}
            {tab === 'po' && form.id ? <>
              <p className="po-name">{form.name}</p>
              <ToolOrders tool={form} edit={edit} />
              <button type="button" className="btn ghost po-close" onClick={closeForm}>關閉</button>
            </> : <>
            <div className="f-row"><label>名稱 *</label><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div className="f-row"><label>分類</label>
              <select className="df-sel" value={form.category || ''} onChange={e => setForm({ ...form, category: e.target.value })}>
                <option value="">（未分類）</option>{catNames.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="bh-row3">
              <div className="f-row"><label>庫存</label><input type="number" inputMode="numeric" value={form.stock} disabled={DIST.includes(form.category) && !form.id} onChange={e => setForm({ ...form, stock: e.target.value })} /></div>
              <div className="f-row"><label>在用</label><input type="number" inputMode="numeric" value={form.in_use} disabled={DIST.includes(form.category)} onChange={e => setForm({ ...form, in_use: e.target.value })} /></div>
              <div className="f-row"><label>最低庫存</label><input type="number" inputMode="numeric" value={form.min_stock} onChange={e => setForm({ ...form, min_stock: e.target.value })} /></div>
            </div>
            {DIST.includes(form.category) && <p className="note" style={{ textAlign: 'left', margin: '0 0 8px' }}>庫存可直接修改（記入「倉庫（庫存）」）；在用由「{form.category}分佈」的使用中位置統計。</p>}
            <div className="f-row"><label>狀態</label>
              <select className="df-sel" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option>啟用</option><option>停用</option></select>
            </div>
            <div className="f-row"><label>備註</label><input value={form.notes || ''} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
            <ImageField value={form.image} onChange={v => setForm({ ...form, image: v })} fallback="🧹" />
            <button className="btn" onClick={save}>儲存</button>
            {form.id && <button className="btn danger" onClick={() => setDel(form)}>刪除</button>}
            <button className="btn ghost" onClick={closeForm}>取消</button>
            </>}
          </div>
        </div>
      )}
      {del && <Confirm text={`會刪除工具「${del.name}」。`} onConfirm={() => remove(del)} onCancel={() => setDel(null)} />}
      {mgr && <ListManager title="工具分類" table="tool_categories" rows={d.toolCats} onClose={() => setMgr(false)} onChanged={reload}
        usedBy={async (a, b) => { for (const t of tools.filter(x => x.category === a)) await api.dbUpdate('tools', t.id, { category: b }) }} />}
    </>
  )
}
