import { useState } from 'react'
import { itemLevel } from '../lib/accounts'
import { useBack, useCrumb } from '../lib/nav'
import Icon from '../components/Icon'
import HskpInfo from './HskpInfo'
import LayoutRef from './LayoutRef'

// 其他：擺放參考圖、房務資訊（入口樣式與「房間管理」一致）
const SUBS = [['layout', '擺放參考圖', 'layoutref', 'camera', '消防檢查、制服房、公共地區', '#4a6fa5'], ['hskp', '房務資訊', 'hskp', 'hotel', '餐廳、巴士、設施、價目', '#7ba05b']]

export default function Other({ session }) {
  const subs = SUBS.filter(([, , id]) => itemLevel(session, id) !== 'none')
  const [sub, setSub] = useState(() => (subs.length === 1 ? subs[0][0] : null))
  useBack(!!sub && subs.length > 1, () => setSub(null), 1)
  useCrumb(sub ? SUBS.find(x => x[0] === sub)[1] : '', 1)
  if (!sub) {
    return (
      <div className="home-grid">
        {subs.map(([k, t, , ic, d, co]) => (
          <button className="home-item" key={k} onClick={() => setSub(k)}>
            <span className="hi-circle" style={{ background: co + '26', borderColor: 'transparent' }}><Icon name={ic} size={33} color={co} width={2.2} /></span>
            <span className="hi-label">{t}</span>
            <span className="hi-sub">{d}</span>
          </button>
        ))}
      </div>
    )
  }
  return sub === 'hskp' ? <HskpInfo key="hskp" session={session} /> : <LayoutRef key="layout" session={session} />
}
