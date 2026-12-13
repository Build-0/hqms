import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { scanFile } from '../../lib/poScan'
import { dmy } from '../../lib/dates'

// 單據自動識別（試用）：拉入 PDF／相片 → 顯示識別結果 → 揀一行「填入表單」
// onApply(po, line)；isMatch(line) 回傳 true 時標示「同呢個貨品嘅 Item code 相同」
export default function PoScan({ onApply, onClose, isMatch, codesKnown }) {
  const [busy, setBusy] = useState('')
  const [res, setRes] = useState(null)
  const [err, setErr] = useState('')
  const [drag, setDrag] = useState(false)
  const [raw, setRaw] = useState(null)
  const inp = useRef()
  async function run(file) {
    if (!file) return
    setErr(''); setRes(null); setRaw(null); setBusy('準備中…')
    try { setRes(await scanFile(file, setBusy)) } catch (ex) { setErr('識別失敗：' + ex.message) }
    setBusy('')
  }
  const chk = { ok: ['✓', '數量 × 單價 = 行合計'], read: ['⚠', '行合計讀得唔清楚，數量照單讀取，請核對'], grand: ['⚠', '數量由總額推算，請核對'] }
  return createPortal(
    <div className="modal" style={{ zIndex: 80 }} onClick={e => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <div className="sheet" style={{ maxWidth: 'min(100%,720px)' }}>
        <h2>📄 單據自動識別（試用）</h2>
        <p className="src-note">拉入單據 PDF 或相片。文字版 PDF 直接讀取；掃描件會用文字識別（OCR），每頁約 5 至 30 秒。識別在你部機內進行，單據不會上傳。結果只會填入表單，<b>核對後先儲存</b>。</p>
        <div className={'po-drop' + (drag ? ' on' : '')}
          onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
          onDrop={e => { e.preventDefault(); setDrag(false); run(e.dataTransfer.files[0]) }}
          onClick={() => !busy && inp.current.click()}>
          {busy ? <span>⏳ {busy}</span> : <span>把 PDF／相片拉到這裡，或按此選擇檔案</span>}
          <input ref={inp} type="file" accept="application/pdf,image/*" hidden onChange={e => { const f = e.target.files[0]; e.target.value = ''; run(f) }} />
        </div>
        {err && <p className="src-note" style={{ color: 'var(--red)' }}>{err}</p>}
        {res && res.map(r => {
          const p = r.parsed
          return (
            <div key={r.page} className="po-res">
              <div className="po-hd">第 {r.page} 頁 · {r.method}</div>
              <div className="po-grid">
                <div className="co-kv"><span>PO 編號</span><b>{p.po || '—'}</b></div>
                <div className="co-kv"><span>訂單日期</span><b>{p.orderDate ? dmy(p.orderDate) : '—'}</b></div>
                <div className="co-kv"><span>到貨日期</span><b>{p.arrivalDate ? dmy(p.arrivalDate) : '—'}</b></div>
                <div className="co-kv po-wide"><span>供應商</span><b>{p.vendor || '—'}</b></div>
                <div className="co-kv"><span>貨幣</span><b>{p.currency || '—'}</b></div>
                <div className="co-kv"><span>總額</span><b>{p.grand != null ? p.grand.toLocaleString() : '—'}</b></div>
              </div>
              {p.warns.map(w => <p key={w} className="src-note" style={{ color: 'var(--red)' }}>⚠ {w}</p>)}
              {p.sumOk && <p className="src-note" style={{ color: 'var(--accent)' }}>✓ 各行合計與總額吻合</p>}
              {codesKnown && p.lines.length > 0 && !p.lines.some(l => isMatch && isMatch(l)) && <p className="src-note" style={{ color: 'var(--red)' }}>⚠ 呢張單冇你而家揀嘅貨品嘅 Item code，可能係另一個貨品嘅單據。</p>}
              {[...p.lines].sort((a, b) => (isMatch && isMatch(b) ? 1 : 0) - (isMatch && isMatch(a) ? 1 : 0)).map((l, i) => (
                <div key={i} className="co-row" style={isMatch && isMatch(l) ? { outline: '2px solid var(--accent)' } : undefined}>
                  <div className="co-main">
                    <b>{l.code}{isMatch && isMatch(l) ? '　✓ 同呢個貨品嘅 Item code 相同' : ''}</b>
                    <small>{l.desc || '（讀唔到描述）'}</small>
                    <small>{l.qty ?? '？'} {l.unit} × {l.price} = {l.qty != null ? Math.round(l.qty * l.price * 100) / 100 : l.total}　<span title={chk[l.check][1]}>{chk[l.check][0]} {chk[l.check][1]}</span></small>
                  </div>
                  <button type="button" className="co-btn pri" style={{ minHeight: 40, padding: '0 14px' }} onClick={() => { onApply(p, l); onClose() }}>填入表單</button>
                </div>
              ))}
              <button type="button" className="linky" onClick={() => setRaw(raw === r.page ? null : r.page)}>{raw === r.page ? '收起識別原文' : '睇識別原文（除錯用）'}</button>
              {raw === r.page && <pre className="po-raw">{r.text}</pre>}
            </div>
          )
        })}
        <button className="btn ghost" disabled={!!busy} onClick={onClose}>關閉</button>
      </div>
    </div>, document.body
  )
}
