import { useEffect, useState } from 'react'
import { useBack } from '../lib/nav'
import Icon from '../components/Icon'
import * as api from '../lib/api'
import { itemLevel } from '../lib/accounts'
import { toast } from '../lib/toast'
import Confirm from '../components/Confirm'
import { Lightbox, PhotoField } from '../components/Photos'

export const LAYOUT_CATS = ['消防檢查', '制服房', '公共地區']
const TABLE = 'layout_refs'
const CAT_ICON = { 消防檢查: 'search', 制服房: 'shirt', 公共地區: 'people' }

// 擺放參考圖：按類別（消防檢查／制服房／公共地區）同年份列出參考相片，供現場對照擺放
// 有編輯權限（權限管理 → 擺放參考圖 = 編輯）嘅人可以新增、修改、刪除
export default function LayoutRef({ session }) {
  const canEdit = itemLevel(session, 'layoutref') === 'edit'
  const [cat, setCat] = useState(null)   // null = 類別卡片頁
  useBack(!!cat, () => setCat(null), 2)
  const [rows, setRows] = useState(null)
  const [form, setForm] = useState(null)
  const [del, setDel] = useState(null)
  const [big, setBig] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = () => api.dbSelect(TABLE, { order: 'sort_order' }).then(setRows).catch(e => { setRows([]); toast(e.message) })
  useEffect(() => { load() }, [])

  const list = (rows || []).filter(r => r.cat === cat)
  const years = [...new Set(list.map(r => r.year || ''))].sort((a, b) => b.localeCompare(a))
  const count = c => (rows || []).filter(r => r.cat === c).length

  const open = r => setForm(r ? { ...r, photos: r.photos || [] } : { cat, year: String(new Date().getFullYear()), title: '', note: '', photos: [] })
  async function save() {
    if (!form.title.trim()) return toast('請輸入標題')
    if (!form.photos.length) return toast('請最少加入一張相片')
    setBusy(true)
    try {
      const body = { cat: form.cat, year: (form.year || '').trim() || null, title: form.title.trim(), note: (form.note || '').trim() || null, photos: form.photos, updated_at: new Date().toISOString(), updated_by: session ? session.name || session.key : null }
      if (form.id) await api.dbUpdate(TABLE, form.id, body)
      else await api.dbInsert(TABLE, { ...body, sort_order: Math.max(0, ...(rows || []).filter(r => r.cat === form.cat).map(r => r.sort_order || 0)) + 1 })
      setForm(null); setCat(form.cat); await load(); toast('已儲存')
    } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  async function move(r, dir) {
    const same = list.filter(x => (x.year || '') === (r.year || ''))
    const i = same.findIndex(x => x.id === r.id), o = same[i + dir]
    if (!o) return
    try {
      await Promise.all([api.dbUpdate(TABLE, r.id, { sort_order: o.sort_order }), api.dbUpdate(TABLE, o.id, { sort_order: r.sort_order })])
      await load()
    } catch (e) { toast(e.message) }
  }
  async function remove() {
    try { await api.dbDelete(TABLE, del.id); setDel(null); setForm(null); await load(); toast('已刪除') } catch (e) { toast(e.message) }
  }

  if (!cat) {
    return (
      <div className="home-grid">
        {LAYOUT_CATS.map(c => (
          <button className="home-item" key={c} onClick={() => setCat(c)}>
            <span className="hi-circle" style={{ background: '#4a6fa5' + '26', borderColor: 'transparent' }}><Icon name={CAT_ICON[c]} size={33} color={'#4a6fa5'} width={2.2} /></span>
            <span className="hi-label">{c}</span>
            <span className="hi-sub">{rows ? `${count(c)} 組參考圖` : '載入中…'}</span>
          </button>
        ))}
      </div>
    )
  }
  return (
    <div>
      <div className="bh-grp" style={{ marginTop: 4 }}>{cat}</div>
      {canEdit && <button className="btn" style={{ marginBottom: 10 }} onClick={() => open(null)}>＋ 新增參考圖</button>}
      {rows === null && <p className="note">載入中…</p>}
      {rows && !list.length && <p className="note">「{cat}」暫時未有參考圖{canEdit ? '，按上面「新增參考圖」加入' : ''}。</p>}
      {years.map(y => (
        <div key={y}>
          <div className="bh-grp">{y ? `${y} 年度` : '未分年份'}{cat === '消防檢查' ? ' 消防檢查' : ''}<span>{list.filter(r => (r.year || '') === y).length}</span></div>
          {list.filter(r => (r.year || '') === y).map(r => (
            <div className="card" key={r.id} style={{ marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <b style={{ flex: 1, fontSize: 16 }}>{r.title}</b>
                {canEdit && <>
                  <button className="mini" aria-label="上移" onClick={() => move(r, -1)}>▲</button>
                  <button className="mini" aria-label="下移" onClick={() => move(r, 1)}>▼</button>
                  <button className="mini" onClick={() => open(r)}>編輯</button>
                </>}
              </div>
              {r.note && <p className="note" style={{ textAlign: 'left', margin: '0 0 6px', whiteSpace: 'pre-wrap' }}>{r.note}</p>}
              {(r.photos || []).map((p, i) => <img key={i} src={p} alt={r.title} loading="lazy" onClick={() => setBig(p)} style={{ width: '100%', display: 'block', borderRadius: 10, marginTop: i ? 8 : 0, cursor: 'zoom-in' }} />)}
            </div>
          ))}
        </div>
      ))}
      {big && <Lightbox src={big} onClose={() => setBig(null)} />}
      {form && (
        <div className="modal" onClick={e => { if (e.target === e.currentTarget && !busy) setForm(null) }}>
          <div className="sheet">
            <div className="sheet-hd"><h2>{form.id ? '編輯參考圖' : '新增參考圖'}</h2><span className="sheet-hd-acts"><button className="mini" onClick={() => setForm(null)}>關閉</button></span></div>
            <div className="f-row"><label>類別</label><select value={form.cat} onChange={e => setForm({ ...form, cat: e.target.value })}>{LAYOUT_CATS.map(c => <option key={c}>{c}</option>)}</select></div>
            <div className="f-row"><label>年份（例如 2026）</label><input value={form.year || ''} onChange={e => setForm({ ...form, year: e.target.value })} inputMode="numeric" /></div>
            <div className="f-row"><label>標題</label><input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="例如：工作間內（保持大門關閉）" /></div>
            <div className="f-row"><label>備註（選填）</label><textarea rows={2} value={form.note || ''} onChange={e => setForm({ ...form, note: e.target.value })} /></div>
            <PhotoField label="參考相片" photos={form.photos} onChange={photos => setForm({ ...form, photos })} max={6} />
            <button className="btn" disabled={busy} onClick={save}>{busy ? '儲存中…' : '儲存'}</button>
            {form.id && <button className="btn danger" onClick={() => setDel(form)}>刪除</button>}
            <button className="btn ghost" onClick={() => setForm(null)}>取消</button>
          </div>
        </div>
      )}
      {del && <Confirm text={`將刪除「${del.title}」及其相片連結。`} onCancel={() => setDel(null)} onConfirm={remove} />}
    </div>
  )
}
