import boldUrl from '../assets/fonts/OpenSans-Bold.ttf?url'
import italicUrl from '../assets/fonts/OpenSans-Italic.ttf?url'
import regularUrl from '../assets/fonts/OpenSans-Regular.ttf?url'
import symbolsUrl from '../assets/fonts/PrintSymbols.ttf?url'
import type { PrintSheet } from './sheet'
import { FONT_FAMILY, type MeasureChar, SHEET_CSS, sheetPagesHtml } from './sheetHtml'

/**
 * Đưa phiếu vào một iframe ẩn rồi gọi `print()` của trình duyệt: người dùng chọn máy in **hoặc** "Save as PDF" ngay
 * trong hộp thoại. Mỗi phần được chọn là một tờ riêng, đánh số trang riêng.
 *
 * Font là bộ Open Sans đóng gói cùng ứng dụng, cùng file với máy chủ (`Backend/src/main/resources/fonts/print`),
 * không tải từ CDN và không dùng font của máy người in.
 */

const FONTS = [
  { family: 'VR-RIS Print', url: regularUrl, weight: 400, style: 'normal', sample: 'a' },
  { family: 'VR-RIS Print', url: boldUrl, weight: 700, style: 'normal', sample: 'a' },
  { family: 'VR-RIS Print', url: italicUrl, weight: 400, style: 'italic', sample: 'a' },
  { family: 'VR-RIS Print Symbols', url: symbolsUrl, weight: 400, style: 'normal', sample: '→' },
]

const fontFaces = () => FONTS.map(f =>
  `@font-face { font-family: "${f.family}"; font-weight: ${f.weight}; font-style: ${f.style}; font-display: block; src: url("${new URL(f.url, document.baseURI).href}") format("truetype"); }`,
).join('\n')

function hiddenFrame(): HTMLIFrameElement {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.position = 'fixed'
  frame.style.right = '0'
  frame.style.bottom = '0'
  frame.style.width = '0'
  frame.style.height = '0'
  frame.style.border = '0'
  document.body.appendChild(frame)
  return frame
}

/** Phiếu đã dựng xong trong iframe, chờ lệnh in. */
export interface PreparedPrint {
  print: () => void
  /** Bỏ phiếu mà không in (ví dụ máy chủ từ chối ghi nhận lần in). */
  dispose: () => void
}

/**
 * Dựng sẵn các tờ phiếu và đợi font nạp xong. Tách khỏi lệnh in để nơi gọi ghi nhận lần in với máy chủ ở giữa: chỉ
 * mở hộp thoại khi phiếu đã sẵn sàng **và** máy chủ đã chấp nhận.
 */
export async function preparePrint(sheets: PrintSheet[]): Promise<PreparedPrint> {
  const frame = hiddenFrame()
  const dispose = () => frame.remove()
  try {
    const doc = frame.contentDocument
    const win = frame.contentWindow
    if (!doc || !win) throw new Error('Trình duyệt không mở được khung in.')
    doc.open()
    doc.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu kết quả</title><style>${fontFaces()}${SHEET_CSS}</style></head><body></body></html>`)
    doc.close()
    await loadFonts(doc)
    const measure = createMeasure(doc)
    doc.body.innerHTML = sheets.flatMap(sheet => sheetPagesHtml(sheet, measure)).join('')
    await doc.fonts.ready
    return {
      dispose,
      print: () => {
        // Gỡ iframe khi hộp thoại in đã đóng; hẹn giờ chỉ để phòng trình duyệt không báo `afterprint`.
        win.addEventListener('afterprint', () => setTimeout(dispose, 1000), { once: true })
        setTimeout(dispose, 10 * 60_000)
        win.focus()
        win.print()
      },
    }
  } catch (err) {
    dispose()
    throw err
  }
}

/** Thiếu font thì dừng hẳn, không in bằng font khác: phiếu sai dấu tiếng Việt là sai nội dung y tế. */
async function loadFonts(doc: Document): Promise<void> {
  try {
    const loaded = await Promise.all(FONTS.map(f =>
      doc.fonts.load(`${f.style} ${f.weight} 10pt "${f.family}"`, f.sample)))
    if (loaded.some(faces => faces.length === 0)) throw new Error('font not matched')
  } catch (cause) {
    throw new Error('Không nạp được font của phiếu in, chưa in. Tải lại trang rồi thử lại.', { cause })
  }
}

/** Đo bề rộng ký tự bằng font thật, làm tròn xuống phần nghìn cỡ chữ đúng như bảng bề rộng trong file PDF. */
function createMeasure(doc: Document): MeasureChar {
  const context = doc.createElement('canvas').getContext('2d')
  if (!context) throw new Error('Trình duyệt không đo được chữ để dựng phiếu.')
  // 2048 là số đơn vị trên một cỡ chữ của cả hai font, nên số đo ra đúng số nguyên ghi trong font.
  const unitsPerEm = 2048
  const cache = new Map<string, number>()
  return (char, weight, italic) => {
    const font = `${italic ? 'italic ' : ''}${weight} ${unitsPerEm}px ${FONT_FAMILY}`
    const key = `${font}|${char}`
    let width = cache.get(key)
    if (width == null) {
      context.font = font
      width = Math.floor(Math.round(context.measureText(char).width) * 1000 / unitsPerEm)
      cache.set(key, width)
    }
    return width
  }
}

/** Mở hộp thoại in của trình duyệt với HTML đã dựng sẵn (dùng cho "In danh sách" của worklist). */
export function printHtml(html: string): void {
  const frame = hiddenFrame()
  const doc = frame.contentDocument
  if (!doc) {
    frame.remove()
    return
  }
  doc.open()
  doc.write(html)
  doc.close()

  const run = () => {
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
    // Giữ iframe đủ lâu cho hộp thoại in đọc xong nội dung rồi mới gỡ.
    setTimeout(() => frame.remove(), 1000)
  }

  if (doc.readyState === 'complete') run()
  else frame.onload = run
}
