import { useEffect, useState } from 'react'
import * as api from '../../lib/api'
import { toast } from '../../lib/toast'
import { AttList } from './shared'

// 清潔劑附件（單據、報價、安全資料表 SDS、相片、PDF／Excel 都得）
export default function ChemAttach({ product, edit }) {
  const pid = product.id
  const [list, setList] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setList(null)
    let dead = false
    api.dbSelectIn('products', 'id,attachments', [pid]).then(r => { if (!dead) setList((r[0] || {}).attachments || []) }).catch(() => { if (!dead) setList([]) })
    return () => { dead = true }
  }, [pid])
  async function save(next) {
    await api.dbUpdate('products', pid, { attachments: next })
    setList(next)
  }
  async function add(files) {
    setBusy(true)
    try {
      const got = []
      for (const f of files) got.push(await api.uploadAttachment(f))
      await save([...(list || []), ...got]); toast('已加附件')
    } catch (ex) { toast('上傳失敗：' + ex.message) }
    setBusy(false)
  }
  async function del(k) {
    try { await save(list.filter((_, n) => n !== k)); toast('已移除附件') } catch (ex) { toast('移除失敗：' + ex.message) }
  }
  return (
    <div className="bh-batches">
      <div className="bh-bt">📎 附件{list ? `（${list.length}）` : ''}</div>
      {!list && <div className="note">載入中…</div>}
      {list && list.length === 0 && <div className="note" style={{ margin: '4px 0' }}>{edit ? '尚無附件。可加入報價單、安全資料表（SDS）、相片等。' : '尚無附件'}</div>}
      {list && <AttList list={list} onDel={edit ? del : undefined} />}
      {edit && list && (
        <label className="btn ghost sm-quiet" style={{ display: 'inline-block', cursor: 'pointer', textAlign: 'center' }}>{busy ? '上傳中…' : '＋ 加附件'}
          <input type="file" multiple hidden disabled={busy} accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt" onChange={e => { const fl = [...e.target.files]; e.target.value = ''; if (fl.length) add(fl) }} />
        </label>
      )}
    </div>
  )
}
