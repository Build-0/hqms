import { useEffect, useState } from 'react'
import { useBack, useCrumb } from '../lib/nav'
import Icon from '../components/Icon'
import * as api from '../lib/api'
import { itemLevel } from '../lib/accounts'
import { toast } from '../lib/toast'
import Confirm from '../components/Confirm'
import { Lightbox, PhotoField } from '../components/Photos'

export const LAYOUT_CATS = ['消防檢查']
const TABLE = 'layout_refs'
// 年份之內再按區域分頁：[名稱, 圖示, 顏色]
const AREAS = [['樓層客房', 'hotel', '#4a6fa5'], ['公共地區', 'people', '#7ba05b'], ['制服服務', 'shirt', '#9a6fb0'], ['共通事項', 'book', '#c08a3e'], ['流程及路線', 'clipcheck', '#c0605a']]
const CAT_ICON = { 消防檢查: 'search', 制服房: 'shirt', 公共地區: 'people' }

// 擺放參考圖：按類別（消防檢查／制服房／公共地區）同年份列出參考相片，供現場對照擺放
// 有編輯權限（權限管理 → 擺放參考圖 = 編輯）嘅人可以新增、修改、刪除
export default function LayoutRef({ session }) {
  const canEdit = itemLevel(session, 'layoutref') === 'edit'
  const single = LAYOUT_CATS.length === 1
  const [cat, setCat] = useState(single ? LAYOUT_CATS[0] : null)   // 只有一個類別時直接進入
  useBack(!!cat && !single, () => setCat(null), 2)
  const [rows, setRows] = useState(null)
  const [form, setForm] = useState(null)
  const [del, setDel] = useState(null)
  const [big, setBig] = useState(null)
  const [read, setRead] = useState(null)   // 正在閱讀全文的通告
  const [yr, setYr] = useState(null)       // null = 年份封面頁；入到年份先顯示詳情
  useBack(yr !== null, () => setYr(null), 3)
  const [area, setArea] = useState(null)   // null = 區域入口頁
  useBack(area !== null, () => setArea(null), 4)
  useCrumb(area || '', 4)
  useCrumb(single ? '' : cat || '', 2)
  useCrumb(yr !== null ? (yr ? `${yr} 年度` : '未分年份') : '', 3)
  const [busy, setBusy] = useState(false)

  const [signed, setSigned] = useState({})
  const src = p => (p.startsWith('priv:') ? signed[p] : p)
  const isPriv = ps => ps.some(p => p.startsWith('priv:'))
  useEffect(() => {
    const refs = (rows || []).flatMap(r => r.photos || []).filter(p => p.startsWith('priv:'))
    api.signPrivate(refs).then(setSigned).catch(e => toast(e.message))
  }, [rows])

  const load = () => api.dbSelect(TABLE, { order: 'sort_order' }).then(setRows).catch(e => { setRows([]); toast(e.message) })
  useEffect(() => { load() }, [])

  const list = (rows || []).filter(r => r.cat === cat)
  const years = [...new Set(list.map(r => r.year || ''))].sort((a, b) => b.localeCompare(a))
  const inYear = list.filter(r => (r.year || '') === yr)
  const grouped = inYear.some(r => r.area)               // 有分區資料的年份才顯示區域入口
  const shown = grouped ? inYear.filter(r => (r.area || '共通事項') === area) : inYear
  const notes = shown.filter(r => !r.photos?.length)
  const good = shown.filter(r => r.photos?.length && !r.title.startsWith('❌'))
  const bad = shown.filter(r => r.photos?.length && r.title.startsWith('❌'))
  const count = c => (rows || []).filter(r => r.cat === c && r.photos?.length).length

  const open = r => setForm(r ? { ...r, photos: r.photos || [] } : { cat, year: String(new Date().getFullYear()), title: '', note: '', photos: [], area: area || '' })
  async function save() {
    if (!form.title.trim()) return toast('請輸入標題')
    if (!form.photos.length && !(form.note || '').trim()) return toast('請加入相片或文字')
    setBusy(true)
    try {
      const body = { cat: form.cat, area: form.area || null, year: (form.year || '').trim() || null, title: form.title.trim(), note: (form.note || '').trim() || null, photos: form.photos, updated_at: new Date().toISOString(), updated_by: session ? session.name || session.key : null }
      if (form.id) await api.dbUpdate(TABLE, form.id, body)
      else await api.dbInsert(TABLE, { ...body, sort_order: Math.max(0, ...(rows || []).filter(r => r.cat === form.cat).map(r => r.sort_order || 0)) + 1 })
      setForm(null); setCat(form.cat); if (yr !== null) setYr((form.year || '').trim()); await load(); toast('已儲存')
    } catch (e) { toast(e.message) } finally { setBusy(false) }
  }
  async function move(r, dir) {
    const same = list.filter(x => (x.year || '') === (r.year || ''))
    const i = same.findIndex(x => x.id === r.id), o = same[i + dir]
    if (!o) return
    try {
      await Promise.all([api.dbUpdate(TABLE, r.id, { sort_order: o.sort_order }), api.dbUpdate(TABLE, o.id, { sort_order: r.sort_order })])
      await load()
      setForm(f => (f && f.id === r.id ? { ...f, sort_order: o.sort_order } : f))
      toast('次序已更新')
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
      {yr === null && !single && <div className="bh-grp" style={{ marginTop: 4 }}>{cat}</div>}
      {canEdit && <button className="btn" style={{ marginBottom: 10 }} onClick={() => open(null)}>＋ 新增參考圖</button>}
      {rows === null && <p className="note">載入中…</p>}
      {rows && !list.length && <p className="note">「{cat}」暫時未有參考圖{canEdit ? '，按上面「新增參考圖」加入' : ''}。</p>}
      {yr === null && (
        <div className="lr-grid">
          {years.map(y => {
            const title = list.find(r => (r.year || '') === y && !r.photos?.length)?.title || `${cat}參考圖`
            return (
              <div className="lr-card" key={y}>
                <button type="button" className="lr-cover" onClick={() => setYr(y)}>
                  <span>{y || '未分年份'}</span>
                  <strong>{title}</strong>
                  <em>點按查看詳情</em>
                </button>
              </div>
            )
          })}
        </div>
      )}
      {yr !== null && grouped && area === null && (
        <div>
          <div className="bh-grp">{yr ? `${yr} 年度` : '未分年份'}{cat === '消防檢查' ? ' 消防檢查' : ''}</div>
          <div className="home-grid">
            {AREAS.map(([k, ic, co]) => {
              const n = inYear.filter(r => (r.area || '共通事項') === k)
              const pics = n.reduce((t, r) => t + (r.photos?.length || 0), 0)
              return (
                <button className="home-item" key={k} onClick={() => setArea(k)}>
                  <span className="hi-circle" style={{ background: co + '26', borderColor: 'transparent' }}><Icon name={ic} size={33} color={co} width={2.2} /></span>
                  <span className="hi-label">{k}</span>
                  <span className="hi-sub">{n.length ? [n.length - n.filter(r => r.photos?.length).length ? '文字說明' : '', pics ? `${pics} 張圖` : ''].filter(Boolean).join('、') : '未有內容'}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}
      {yr !== null && (!grouped || area !== null) && (
        <div>
          <div className="bh-grp">{grouped ? area : yr ? `${yr} 年度` : '未分年份'}</div>
          {!shown.length && <p className="note">「{area}」暫時未有內容。</p>}
          {!!notes.length && <div className="lr-grid">
            {notes.map(r => (
              <div className="lr-card" key={r.id}>
                <button type="button" className="lr-text" onClick={() => setRead(r)}>
                  <strong>{r.title}</strong>
                  <span>{r.note}</span>
                  <em>點按閱讀全文</em>
                </button>
                <b>文字說明</b>
                {canEdit && <button className="mini" onClick={() => open(r)}>編輯</button>}
              </div>
            ))}
          </div>}
          {[['擺放參考', good], ['❌ 錯誤示範', bad]].filter(([, g]) => g.length).map(([h, g]) => (
            <div key={h}>
              {(bad.length > 0 || notes.length > 0) && <div className="bh-grp">{area === '流程及路線' && h === '擺放參考' ? '路線圖' : h}</div>}
              <div className="lr-grid">
                {g.flatMap(r => r.photos.map((p, i) => (
                  <div className="lr-card" key={r.id + '-' + i}>
                    <img src={src(p)} alt={r.title} loading="lazy" onClick={() => src(p) && setBig(src(p))} />
                    <b>{r.title.replace(/^❌ 錯誤示範：/, '')}{r.photos.length > 1 ? `（${i + 1}/${r.photos.length}）` : ''}</b>
                    {r.note && i === 0 && <small>{r.note}</small>}
                    {canEdit && i === 0 && <button className="mini" onClick={() => open(r)}>編輯</button>}
                  </div>
                )))}
              </div>
            </div>
          ))}
        </div>
      )}
      {read && (
        <div className="modal" onClick={e => { if (e.target === e.currentTarget) setRead(null) }}>
          <div className="sheet lr-read">
            <div className="sheet-hd"><h2>文字說明</h2><span className="sheet-hd-acts"><button className="mini" onClick={() => setRead(null)}>關閉</button></span></div>
            <div className="lr-read-body"><div className="lr-note"><strong>{read.title}</strong><p>{read.note}</p></div></div>
          </div>
        </div>
      )}
      {big && <Lightbox src={big} onClose={() => setBig(null)} />}
      {form && (
        <div className="modal" onClick={e => { if (e.target === e.currentTarget && !busy) setForm(null) }}>
          <div className="sheet">
            <div className="sheet-hd"><h2>{form.id ? '編輯參考圖' : '新增參考圖'}</h2><span className="sheet-hd-acts"><button className="mini" onClick={() => setForm(null)}>關閉</button></span></div>
            <div className="f-row"><label>類別</label><select value={form.cat} onChange={e => setForm({ ...form, cat: e.target.value })}>{LAYOUT_CATS.map(c => <option key={c}>{c}</option>)}</select></div>
            <div className="f-row"><label>年份（例如 2026）</label><input value={form.year || ''} onChange={e => setForm({ ...form, year: e.target.value })} inputMode="numeric" /></div>
            <div className="f-row"><label>區域</label><select value={form.area || ''} onChange={e => setForm({ ...form, area: e.target.value })}><option value="">不分區</option>{AREAS.map(([k]) => <option key={k}>{k}</option>)}</select></div>
            <div className="f-row"><label>標題</label><input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="例如：工作間內（保持大門關閉）" /></div>
            <div className="f-row"><label>文字（相片備註；不加相片則顯示為通告）</label><textarea rows={form.photos.length ? 2 : 10} value={form.note || ''} onChange={e => setForm({ ...form, note: e.target.value })} /></div>
            {isPriv(form.photos)
              ? <p className="note">此記錄的圖片為保密檔案，只可修改標題及文字。</p>
              : <PhotoField label="參考相片" photos={form.photos} onChange={photos => setForm({ ...form, photos })} max={6} />}
            {form.id && <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
              <button type="button" className="btn ghost" onClick={() => move(form, -1)}>▲ 排前</button>
              <button type="button" className="btn ghost" onClick={() => move(form, 1)}>▼ 排後</button>
            </div>}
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
