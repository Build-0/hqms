import { useState } from 'react'
import { itemLevel } from '../lib/accounts'
import { useBack } from '../lib/nav'
import Icon from '../components/Icon'
import HskpInfo from './HskpInfo'
import LayoutRef from './LayoutRef'

// 其他：擺放參考圖、房務資訊（正方形卡片入口）
const SUBS = [['layout', '擺放參考圖', 'layoutref', 'camera', '消防檢查、制服房、公共地區', '#4a6fa5'], ['hskp', '房務資訊', 'hskp', 'hotel', '餐廳、巴士、設施、價目', '#7ba05b']]

export default function Other({ session }) {
  const subs = SUBS.filter(([, , id]) => itemLevel(session, id) !== 'none')
  const [sub, setSub] = useState(() => (subs.length === 1 ? subs[0][0] : null))
  useBack(!!sub && subs.length > 1, () => setSub(null), 1)
  if (!sub) {
    return (
      <div className="sys-grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 6 }}>
        {subs.map(([k, t, , ic, d, co]) => (
          <button key={k} className="sys-card" style={{ aspectRatio: '1', minHeight: 0, padding: '14px 8px' }} onClick={() => setSub(k)}>
            <Icon name={ic} size={46} color={co} width={2} />
            <b>{t}</b>
            <span>{d}</span>
          </button>
        ))}
      </div>
    )
  }
  return sub === 'hskp' ? <HskpInfo key="hskp" session={session} /> : <LayoutRef key="layout" session={session} />
}
