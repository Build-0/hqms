// 單據自動識別：PDF／相片 → 文字（文字版直接讀；掃描件用 OCR）→ 解析葡京人標準 PO
// 全部在瀏覽器內處理；OCR 只會下載語言資料，單據不會上傳。
const KEYS = /PURCHASE|ORDER|VENDOR|TOTAL|QTY|PRICE|DESCRIPTION/gi

const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 }
const toIso = s => {
  const m = /(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{4})/.exec(s || '')
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  const n = /(\d{1,2})\s*[-/ ]?\s*([A-Za-z]{3})[A-Za-z]*\.?\s*[-/ ]?\s*(\d{4})/.exec(s || '')
  const mo = n && MON[n[2].toUpperCase()]
  return mo ? `${n[3]}-${String(mo).padStart(2, '0')}-${n[1].padStart(2, '0')}` : ''
}
const numOf = s => { const n = parseFloat(String(s || '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? n : null }
const near = (a, b) => a != null && b != null && Math.abs(a - b) < 0.011

// 解析一頁文字
export function parsePO(text) {
  const t = text.replace(/\r/g, '')
  const lines = t.split('\n').map(l => l.trim()).filter(Boolean)
  const out = { po: '', orderDate: '', arrivalDate: '', vendor: '', currency: '', grand: null, lines: [], warns: [] }

  // PO 編號：OCR 常把 0 讀成 O
  const pm = /P\s?[O0]\s?N?[UO]?[A-Z]*\s*[:#]?\s*([0-9OIl]{8})\b/i.exec(t) || /\bP[O0]\s*([0-9OIl]{8})\b/.exec(t)
  const pm2 = /\bP[O0]([0-9OIl]{8})\b/.exec(t)
  const digits = (pm2 || pm || [])[1]
  if (digits) out.po = 'PO' + digits.replace(/[OD]/gi, '0').replace(/[Il]/g, '1')
  out.orderDate = toIso((/ORDER\s*DATE\s*:?\s*([0-9A-Za-z/.\- ]{6,14})/i.exec(t) || [])[1])
  out.arrivalDate = toIso((/ARRIVAL\s*DATE\s*:?\s*([0-9A-Za-z/.\- ]{6,14})/i.exec(t) || [])[1])
  const cm = /ORDER\s*CURRENCY\s*:?[^A-Za-z\n]*([A-Z]{3})/i.exec(t)
  out.currency = cm ? cm[1].toUpperCase() : ''
  const gm = /GRAND\s*TOTAL[^\n]*?([\d,]+\.\d{2})/i.exec(t)
  out.grand = gm ? numOf(gm[1]) : null

  // 供應商：「VENDOR NAME AND ADDRESS」下一行
  const vi = lines.findIndex(l => /VENDOR\s*NAME/i.test(l))
  if (vi >= 0) {
    let v = (lines[vi + 1] || '').replace(/\s*VENDOR\s*NO.*$/i, '').replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim()
    if (!v || /^(PURCHASER|ORDER|BASE)/i.test(v)) v = ''
    out.vendor = v
  }

  // 貨品行：Item # 係 10 位數字
  const tail = new RegExp(`(\\S+)\\s+([A-Za-z]{1,10})\\s+([\\d,]+\\.\\d{2,3})\\s+([\\d,]+\\.\\d{2})[\\s|!]*$`, 'i')
  const raw = []
  for (let i = 0; i < lines.length; i++) {
    const cm2 = /(?:^|\s)(\d{10,12})(?:\s|$)/.exec(lines[i])   // 行號可能黏住 Item #（例：15010100002）
    if (!cm2) continue
    cm2[1] = cm2[1].slice(-10)
    const tm = tail.exec(lines[i])
    if (!tm) continue
    const startDesc = lines[i].indexOf(cm2[1]) + 10
    const desc = lines[i].slice(startDesc, tm.index).replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim()
    const next = lines[i + 1] || ''
    const more = /^(SIZE|BRAND|COLOR|COLOUR|SPEC|MODEL)/i.test(next) ? next.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim() : ''
    raw.push({ code: cm2[1], desc: [desc.replace(/^[\s|\-—:.]+/, ''), more].filter(Boolean).join('　'), qtyRead: numOf(tm[1]), unit: tm[2].toUpperCase(), price: numOf(tm[3]), total: numOf(tm[4]) })
  }
  // 數量核對：OCR 可能讀錯數量或行合計。
  // 數量讀得出而且 數量 × 單價 = 行合計 → 直接採用；否則候選＝讀到嘅數量、合計 ÷ 單價，
  // 再以整張單嘅總額定案（優先用「讀到嘅數量」最多嘅組合）。
  const cand = raw.map(r => {
    if (r.qtyRead != null && near(r.qtyRead * r.price, r.total)) return [r.qtyRead]
    const c = []
    if (r.qtyRead != null) c.push(r.qtyRead)
    if (r.price && r.total != null) { const q = Math.round((r.total / r.price) * 1000) / 1000; if (Number.isInteger(q) && q > 0 && !c.includes(q)) c.push(q) }
    return c.length ? c : [null]
  })
  // 只有一行對唔上（數量同合計都讀錯）時，由「總額 − 其他行」反推呢一行嘅數量
  const badIdx = raw.map((r, i) => (cand[i].some(q => q != null && near(q * r.price, r.total)) ? -1 : i)).filter(i => i >= 0)
  const SOLVE = 'solve'
  if (out.grand != null && badIdx.length === 1) cand[badIdx[0]] = [SOLVE]
  const valOf = (i, q) => (q === SOLVE ? 0 : q == null ? 0 : q * raw[i].price)
  let pick = cand.map(c => c[0])
  if (out.grand != null && raw.length && raw.length <= 12) {
    let best = null
    const walk = (i, acc, sum, derived) => {
      if (i === cand.length) {
        const si = acc.indexOf(SOLVE)
        if (si >= 0) {
          const q = Math.round(((out.grand - sum) / raw[si].price) * 1000) / 1000
          if (!(q > 0 && Number.isInteger(q))) return
          const a2 = acc.slice(); a2[si] = q
          if (!best || derived < best.derived) best = { acc: a2, derived: derived + 1 }
          return
        }
        if (near(sum, out.grand) && (!best || derived < best.derived)) best = { acc: acc.slice(), derived }
        return
      }
      cand[i].forEach((q, k) => { acc.push(q); walk(i + 1, acc, sum + valOf(i, q), derived + (k > 0 ? 1 : 0)); acc.pop() })
    }
    walk(0, [], 0, 0)
    if (best) pick = best.acc
    else pick = raw.map((r, i) => (cand[i][0] === SOLVE ? (raw[i].qtyRead ?? null) : (cand[i].find(q => q != null && near(q * r.price, r.total)) ?? cand[i][0])))
  } else pick = raw.map((r, i) => cand[i].find(q => q != null && near(q * r.price, r.total)) ?? cand[i][0])
  out.lines = raw.map((r, i) => {
    const q = pick[i]
    const ok = q != null && near(q * r.price, r.total)
    return { code: r.code, desc: r.desc, qty: q, unit: r.unit, price: r.price, total: r.total, check: ok ? 'ok' : (q != null && r.qtyRead != null && q === r.qtyRead ? 'read' : 'grand') }
  })
  const sum = out.lines.reduce((a, l) => a + (l.qty || 0) * (l.price || 0), 0)
  out.sumOk = out.grand != null && out.lines.length > 0 && near(sum, out.grand)
  if (!out.po) out.warns.push('讀唔到 PO 編號')
  if (!out.lines.length) out.warns.push('讀唔到貨品行')
  if (out.grand != null && out.lines.length && !out.sumOk) out.warns.push('各行合計同總額對唔上，請逐項核對')
  return out
}

let pdfP
async function pdfLib() {
  if (!pdfP) pdfP = (async () => {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const worker = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
    pdfjs.GlobalWorkerOptions.workerSrc = worker
    return pdfjs
  })()
  return pdfP
}

function rotate(src, deg, maxSide) {
  const s = Math.min(1, maxSide / Math.max(src.width, src.height))
  const w = Math.round(src.width * s), h = Math.round(src.height * s)
  const sw = deg % 180 ? h : w, sh = deg % 180 ? w : h
  const c = document.createElement('canvas'); c.width = sw; c.height = sh
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, sw, sh)
  x.translate(sw / 2, sh / 2); x.rotate(deg * Math.PI / 180); x.drawImage(src, -w / 2, -h / 2, w, h)
  return c
}

// 讀檔，逐頁回報：{ page, method, text, parsed }；onProgress(文字)
export async function scanFile(file, onProgress = () => {}) {
  const pages = []   // { text?, canvas? }
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdfjs = await pdfLib()
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
    for (let p = 1; p <= doc.numPages; p++) {
      onProgress(`讀取 PDF 第 ${p}／${doc.numPages} 頁…`)
      const pg = await doc.getPage(p)
      const tc = await pg.getTextContent()
      if (tc.items.length > 20) {
        let out = '', lastY = null
        for (const it of tc.items) { const y = Math.round(it.transform[5]); if (lastY !== null && Math.abs(y - lastY) > 3) out += '\n'; out += it.str + ' '; lastY = y }
        pages.push({ text: out })
      } else {
        const v1 = pg.getViewport({ scale: 1 })
        const vp = pg.getViewport({ scale: Math.min(4, 3200 / Math.max(v1.width, v1.height)) })
        const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height)
        await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise
        pages.push({ canvas: cv })
      }
    }
  } else if (file.type.startsWith('image/')) {
    const bmp = await createImageBitmap(file)
    const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height; cv.getContext('2d').drawImage(bmp, 0, 0)
    pages.push({ canvas: cv })
  } else throw new Error('只支援 PDF 或相片')

  let worker = null
  const res = []
  try {
    for (let i = 0; i < pages.length; i++) {
      const pg = pages[i]
      if (pg.text != null) { res.push({ page: i + 1, method: '文字版 PDF', text: pg.text, parsed: parsePO(pg.text) }); continue }
      if (!worker) {
        onProgress('首次使用，正在載入識別引擎（約 10 至 20 秒）…')
        const { createWorker } = await import('tesseract.js')
        worker = await createWorker('eng')
      }
      onProgress(`第 ${i + 1}／${pages.length} 頁：判斷方向…`)
      let best = { deg: 0, score: -1 }
      for (const deg of [0, 90, 270, 180]) {
        const { data } = await worker.recognize(rotate(pg.canvas, deg, 1000))
        const score = (data.text.match(KEYS) || []).length
        if (score > best.score) best = { deg, score }
        if (score >= 6) break
      }
      onProgress(`第 ${i + 1}／${pages.length} 頁：識別文字…`)
      const { data } = await worker.recognize(rotate(pg.canvas, best.deg, 3000))
      res.push({ page: i + 1, method: '掃描件（OCR）', text: data.text, parsed: parsePO(data.text) })
    }
  } finally { if (worker) await worker.terminate() }
  return res
}
