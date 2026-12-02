import { useState } from 'react'
import { itemLevel } from '../lib/accounts'
import HskpInfo from './HskpInfo'
import LayoutRef from './LayoutRef'

// 其他：房務資訊、擺放參考圖（消防檢查、制服房、公共地區）
const SUBS = [['layout', '擺放參考圖', 'layoutref'], ['hskp', '房務資訊', 'hskp']]

export default function Other({ session }) {
  const subs = SUBS.filter(([, , id]) => itemLevel(session, id) !== 'none')
  const [sub, setSub] = useState(() => (subs[0] || SUBS[0])[0])
  return (
    <div>
      {subs.length > 1 && <div className="chips" style={{ margin: '4px 0 8px' }}>{subs.map(([k, t]) => <button key={k} className={`chip ${sub === k ? 'on' : ''}`} onClick={() => setSub(k)}>{t}</button>)}</div>}
      {sub === 'hskp' ? <HskpInfo key="hskp" session={session} /> : <LayoutRef key="layout" session={session} />}
    </div>
  )
}
