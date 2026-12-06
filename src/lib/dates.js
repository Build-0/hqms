export function fmt(d) {
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export const todayStr = () => fmt(new Date())
export function addDaysStr(n) {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return fmt(d)
}

// 顯示用日期：一律「日/月/年」（資料庫內仍用 年-月-日）
const ISO = /^(\d{4})-(\d{2})-(\d{2})/
export const dmy = v => { const m = ISO.exec(String(v ?? '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : (v ?? '') }
export const dm = v => { const m = ISO.exec(String(v ?? '')); return m ? `${m[3]}/${m[2]}` : (v ?? '') }
export const dmHm = v => { if (!v) return ''; const t = new Date(v), p = n => String(n).padStart(2, '0'); return `${p(t.getDate())}/${p(t.getMonth() + 1)} ${p(t.getHours())}:${p(t.getMinutes())}` }
