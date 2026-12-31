import qrcode from 'qrcode-generator'
import { code128Bars } from './code128'
import {
  BARCODE_HEIGHT, BARCODE_MAX_WIDTH, BAR_MODULE, BODY_BOTTOM, FOOTER_TEXT_TOP, FOOTER_TOP, HAIRLINE, HEADER_HEIGHT,
  HEADER_RULE_TOP, HEADER_TOP, LOGO_SIZE, MM, NEXT_BODY_TOP, PATIENT_TOP, QR_SIZE, RULE, SIGN_HEIGHT, SIGN_RESERVE,
  SIGN_TOP, STYLES, type StyleName, TITLE_TOP, type TextStyle, WIDTH,
} from './metrics'
import { type FlowRow, type Slice, paginate, rowHeight } from './paginate'
import { type Field, NO_DATA, PATIENT_HEADING, type PrintSheet, type SheetSection } from './sheet'
import { wrapText } from './text'

/**
 * Vẽ phiếu in thành HTML, mỗi trang A4 là một `.page` riêng: khung dùng chung (đầu trang, tiêu đề, bảng bệnh nhân,
 * khối in và ký, chân trang) cùng các trang nội dung.
 *
 * Chữ được ngắt dòng và chia trang ở đây chứ không để trình duyệt tự làm, vì CSS in không đánh được số trang riêng
 * cho từng phần và mỗi trình duyệt ngắt một kiểu. Hình thức khớp `PdfPrintRenderer.java` và `PdfSheetBody.java`.
 */

/** Bề rộng một ký tự theo phần nghìn cỡ chữ, đo bằng font thật của phiếu. */
export type MeasureChar = (char: string, weight: TextStyle['weight'], italic: boolean) => number

export const FONT_FAMILY = '"VR-RIS Print", "VR-RIS Print Symbols", sans-serif'

/** Mọi giá trị đều phải đi qua đây trước khi ghép vào HTML. */
export const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

/** Trình duyệt làm tròn viền 0,7pt lên 1px (0,75pt); trừ phần dôi vào khoảng đệm để chiều cao hàng khớp với cách chia trang. */
const DRAWN_BORDER = 0.75
const BORDER_EXCESS = (DRAWN_BORDER - HAIRLINE) / 2

const pt = (value: number) => `${Number(value.toFixed(3))}pt`

interface Line {
  text: string
  style: StyleName
}

interface Cell {
  lines: Line[]
  width: number
  padding: number
  centered: boolean
  span: number
}

/** Một hàng để chia trang và vẽ; các hàng cùng `table` liền nhau nằm chung một bảng. */
interface Block {
  row: FlowRow
  cells: Cell[]
  padY: number
  kind: 'heading' | 'columns' | 'row'
  table: number
}

class BodyBuilder {
  readonly blocks: Block[] = []
  private tables = 0
  private readonly measure: MeasureChar

  constructor(measure: MeasureChar) {
    this.measure = measure
  }

  wrap(text: string, name: StyleName, maxWidth: number): Line[] {
    const style: TextStyle = STYLES[name]
    const width = (char: string) =>
      this.measure(char, style.weight, style.italic ?? false) * style.size / 1000 + (style.spacing ?? 0) * style.size
    return wrapText(text, maxWidth, width).map(line => ({ text: line, style: name }))
  }

  /** Tiêu đề và bảng THÔNG TIN BỆNH NHÂN, chỉ có ở trang đầu và không bao giờ tách. */
  patient(fields: Field[]) {
    this.heading(PATIENT_HEADING, 0)
    const left = 34 * MM
    const right = 36 * MM
    const value = (WIDTH - left - right) / 2
    const padding = 2.4 * MM
    const table = ++this.tables
    for (let i = 0; i + 1 < fields.length; i += 2) {
      this.row(table, [
        this.cell(fields[i][0], 'patientLabel', left, padding),
        this.cell(fields[i][1], i === 0 ? 'name' : 'bold', value, padding),
        this.cell(fields[i + 1][0], 'patientLabel', right, padding),
        this.cell(fields[i + 1][1], 'bold', value, padding),
      ], 1.2 * MM, { line: i === 0 ? STYLES.name.line : STYLES.text.line })
    }
    const [label, service] = fields[fields.length - 1]
    this.row(table, [
      this.cell(label, 'patientLabel', left, padding),
      this.cell(service, 'bold', WIDTH - left, padding, false, 3),
    ], 1.2 * MM)
  }

  section(section: SheetSection) {
    this.heading(section.heading, this.blocks.length === 0 ? 3 * MM : 3.5 * MM)
    switch (section.kind) {
      case 'VITALS': return this.vitals(section.cells)
      case 'FIELDS': return this.fields(section.rows)
      case 'TABLE': return this.table(section)
      case 'BOXES': return this.boxes(section.boxes)
      case 'EMPTY':
        return this.row(++this.tables, [this.cell(NO_DATA, 'text', WIDTH, 4 * MM, true)], 9 * MM)
    }
  }

  private heading(text: string, gap: number, below = 1.8 * MM) {
    this.blocks.push({
      row: { gap, base: below, minHeight: 0, lines: [STYLES.heading.line], keepWithNext: true, header: -1 },
      cells: [{ lines: [{ text, style: 'heading' }], width: WIDTH, padding: 0, centered: false, span: 1 }],
      padY: 0,
      kind: 'heading',
      table: 0,
    })
  }

  private fields(rows: Field[]) {
    const table = ++this.tables
    const label = 38 * MM
    for (const [name, value] of rows) {
      this.row(table, [
        this.cell(name, 'fieldLabel', label, 2.4 * MM),
        this.cell(value, 'text', WIDTH - label, 2.4 * MM),
      ], 1.5 * MM)
    }
  }

  private vitals(fields: Field[]) {
    const width = WIDTH / fields.length
    const padding = 1.2 * MM
    const labels = fields.map(([label]) => this.wrap(label, 'vitalLabel', width - 2 * padding))
    const labelLines = Math.max(...labels.map(l => l.length))
    const cells = fields.map(([, value], i): Cell => ({
      lines: [
        ...labels[i],
        // Nhãn ngắn hơn thì chèn dòng trống để các giá trị thẳng hàng với nhau.
        ...Array.from({ length: labelLines - labels[i].length }, (): Line => ({ text: '', style: 'vitalLabel' })),
        ...this.wrap(value, 'vitalValue', width - 2 * padding),
      ],
      width, padding, centered: true, span: 1,
    }))
    const total = Math.max(...cells.map(c => c.lines.length))
    const lines = Array.from({ length: total }, (_, i) =>
      (i < labelLines ? STYLES.vitalLabel : STYLES.vitalValue).line)
    this.add(++this.tables, cells, 1.4 * MM, lines, {})
  }

  private table(section: Extract<SheetSection, { kind: 'TABLE' }>) {
    const table = ++this.tables
    const fixed = section.columns.reduce((sum, [, width]) => sum + (width ?? 0) * MM, 0)
    const widths = section.columns.map(([, width]) => (width == null ? WIDTH - fixed : width * MM))
    const padding = 2.6 * MM
    const header = this.blocks.length
    this.row(table, section.columns.map(([title], i) => this.cell(title, 'fieldLabel', widths[i], padding, true)),
      2.2 * MM, { kind: 'columns' })
    for (const values of section.rows) {
      this.row(table, section.columns.map(([, , centered], i) =>
        this.cell(values[i], 'text', widths[i], padding, centered)), 2.4 * MM, { header })
    }
  }

  private boxes(boxes: Field[]) {
    boxes.forEach(([title, text], i) => {
      this.heading(title, i === 0 ? 0 : 2.6 * MM, MM)
      this.row(++this.tables, [this.cell(text, 'text', WIDTH, 3 * MM)], 1.8 * MM, { minHeight: 9 * MM })
    })
  }

  private cell(text: string, style: StyleName, width: number, padding: number, centered = false, span = 1): Cell {
    return { lines: this.wrap(text, style, width - 2 * padding), width, padding, centered, span }
  }

  private row(table: number, cells: Cell[], padY: number, options: RowOptions = {}) {
    const count = Math.max(...cells.map(c => c.lines.length))
    this.add(table, cells, padY, Array.from({ length: count }, () => options.line ?? STYLES.text.line), options)
  }

  private add(table: number, cells: Cell[], padY: number, lines: number[], options: RowOptions) {
    const kind = options.kind ?? 'row'
    this.blocks.push({
      row: {
        gap: 0, base: 2 * padY + HAIRLINE, minHeight: options.minHeight ?? 0, lines,
        keepWithNext: kind === 'columns', header: options.header ?? -1,
      },
      cells, padY, kind, table,
    })
  }
}

interface RowOptions {
  line?: number
  minHeight?: number
  kind?: Block['kind']
  header?: number
}

/* ------------------------------------------------------------- Nội dung */

const lineHtml = (line: Line | undefined, height: number) => {
  const own = line ? STYLES[line.style].line : 0
  const fit = own === height ? '' : ` style="height:${pt(height)};line-height:${pt(height)}"`
  return `<div class="${line?.style ?? 'text'}"${fit}>${escapeHtml(line?.text ?? '')}</div>`
}

function rowHtml(block: Block, { from, to }: Slice): string {
  const tag = block.kind === 'columns' ? 'th' : 'td'
  const { lines, minHeight } = block.row
  const whole = from === 0 && to === lines.length
  const height = whole && minHeight > 0 ? `height:${pt(minHeight)};` : ''
  const cells = block.cells.map(cell => {
    const content = lines.slice(from, to).map((h, i) => lineHtml(cell.lines[from + i], h)).join('')
    const span = cell.span > 1 ? ` colspan="${cell.span}"` : ''
    const align = cell.centered ? ' class="c"' : ''
    return `<${tag}${span}${align} style="${height}padding:${pt(block.padY - BORDER_EXCESS)} ${pt(cell.padding)}">${content}</${tag}>`
  })
  return `<tr>${cells.join('')}</tr>`
}

/** Nội dung một trang: tiêu đề mục là `h2`, các hàng cùng bảng liền nhau gộp vào một `table`. */
function flowHtml(blocks: Block[], slices: Slice[], continued: boolean): string {
  const out: string[] = []
  for (let i = 0; i < slices.length;) {
    const block = blocks[slices[i].row]
    const gap = slices[i].from > 0 || (continued && i === 0) ? 0 : block.row.gap
    if (block.kind === 'heading') {
      out.push(`<h2 class="heading" style="margin:${pt(gap)} 0 ${pt(block.row.base)}">${escapeHtml(block.cells[0].lines[0].text)}</h2>`)
      i++
      continue
    }
    const columns = block.cells.map(c => `<col style="width:${pt(c.width)}">`).join('')
    const head: string[] = []
    const body: string[] = []
    for (; i < slices.length && blocks[slices[i].row].table === block.table; i++) {
      const row = blocks[slices[i].row]
      ;(row.kind === 'columns' ? head : body).push(rowHtml(row, slices[i]))
    }
    out.push(`<table><colgroup>${columns}</colgroup>${head.length ? `<thead>${head.join('')}</thead>` : ''}<tbody>${body.join('')}</tbody></table>`)
  }
  return out.join('')
}

/* ------------------------------------------------------ Khung dùng chung */

const textAt = (style: StyleName, top: number, text: string, extra = '') =>
  `<div class="abs ${style}" style="top:${pt(top)};${extra}">${escapeHtml(text)}</div>`

/** Đường kẻ ngang vẽ bằng SVG: viền CSS bị trình duyệt làm tròn về số điểm ảnh nguyên nên không ra đúng độ dày. */
const ruleHtml = (top: number, thickness: number) =>
  `<svg class="abs" style="top:${pt(top)}" width="${pt(WIDTH)}" height="${pt(thickness)}" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0h1v1H0z"/></svg>`

const LOGO = `<svg class="abs" style="top:${pt((HEADER_HEIGHT - LOGO_SIZE) / 2)}" width="${pt(LOGO_SIZE)}" height="${pt(LOGO_SIZE)}" viewBox="0 0 34 34" aria-hidden="true"><path fill-rule="evenodd" d="M0 0h34v34H0zM14 7h6v7h7v6h-7v7h-6v-7H7v-6h7z"/></svg>`

/** Mã vạch Code 128 dạng SVG nội tuyến; mã có ký tự không mã hóa được thì chỉ còn dòng chữ bên dưới. */
export function barcodeSvg(code: string): string {
  const bars = code128Bars(code)
  if (!bars) return ''
  const modules = bars.reduce((sum, bar) => sum + bar, 0)
  let x = 0
  const path = bars.map((bar, i) => {
    const piece = i % 2 === 0 ? `M${x} 0h${bar}v1h-${bar}z` : ''
    x += bar
    return piece
  }).join('')
  const width = Math.min(BARCODE_MAX_WIDTH, modules * BAR_MODULE)
  return `<svg class="barcode" width="${pt(width)}" height="${pt(BARCODE_HEIGHT)}" viewBox="0 0 ${modules} 1" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"/></svg>`
}

/** Mã QR dạng SVG nội tuyến, mức sửa lỗi M. */
export function qrSvg(text: string): string {
  const qr = qrcode(0, 'M')
  // Thư viện lấy byte thấp của từng ký tự: đổi sang UTF-8 trước để mã có dấu vẫn đọc đúng.
  qr.addData(String.fromCharCode(...new TextEncoder().encode(text)), 'Byte')
  qr.make()
  const count = qr.getModuleCount()
  let path = ''
  for (let row = 0; row < count; row++) {
    // Gom mỗi dải ô đen liền nhau trên một hàng thành một hình chữ nhật, rồi nhảy qua ô sáng ngay sau dải.
    let col = 0
    while (col < count) {
      let end = col
      while (end < count && qr.isDark(row, end)) end++
      if (end > col) path += `M${col} ${row}h${end - col}v1h-${end - col}z`
      col = end + 1
    }
  }
  return `<svg class="abs qr" width="${pt(QR_SIZE)}" height="${pt(QR_SIZE)}" viewBox="0 0 ${count} ${count}" aria-hidden="true"><path d="${path}"/></svg>`
}

function headerHtml(sheet: PrintSheet): string {
  const textLeft = `left:${pt(LOGO_SIZE + 3 * MM)}`
  const textTop = HEADER_HEIGHT / 2 - (STYLES.brand.line + STYLES.brandNote.line) / 2
  const code = (label: string, value: string) =>
    `<div>${barcodeSvg(value)}<div class="code">${escapeHtml(`${label}: ${value}`)}</div></div>`
  return `<header>${LOGO}${textAt('brand', textTop, 'VR-RIS PACS', textLeft)}${
    textAt('brandNote', textTop + STYLES.brand.line, 'Hệ thống thông tin chẩn đoán hình ảnh', textLeft)
  }<div class="codes">${code('Mã hồ sơ', sheet.accession_number)}${code('Mã bệnh nhân', sheet.patient_code)}</div></header>${
    ruleHtml(HEADER_RULE_TOP, RULE)}`
}

const titleHtml = (sheet: PrintSheet) =>
  `<h1 class="abs title full" style="top:${pt(TITLE_TOP)}">${escapeHtml(sheet.title)}</h1>${
    textAt('form', TITLE_TOP + STYLES.title.line + MM, `Mẫu ${sheet.form_code} · PHIẾU KẾT QUẢ`, `width:${pt(WIDTH)};text-align:center`)}`

/** Khối in và ký: trái là mã QR đối chiếu và thông tin lần in, phải là chỗ ký. */
function signHtml(sheet: PrintSheet, builder: BodyBuilder): string {
  const leftWidth = (WIDTH - 10 * MM) * 1.15 / 2.15
  const textLeft = QR_SIZE + 3.5 * MM
  const signLeft = leftWidth + 10 * MM
  const lines = (items: Line[]) => items.map(line => lineHtml(line, STYLES[line.style].line)).join('')
  const printed = [`In bởi: ${sheet.printed_by}`, `In lúc: ${sheet.printed_at}`, `Mã đối chiếu: ${sheet.accession_number}`]
    .flatMap(item => builder.wrap(item, 'printed', leftWidth - textLeft))
  const note = builder.wrap('Quét mã QR để đối chiếu phiếu với hồ sơ trên hệ thống.', 'printedNote', leftWidth - textLeft)
  const { date, role, name } = sheet.signature
  return `${ruleHtml(SIGN_TOP - HAIRLINE / 2, HAIRLINE)}<section class="sign abs" style="top:${pt(SIGN_TOP + 3 * MM)};width:${pt(WIDTH)};height:${pt(SIGN_HEIGHT - 3 * MM)}">${
    qrSvg(sheet.qr)}<div class="abs" style="left:${pt(textLeft)}">${lines(printed)}<div style="height:${pt(1.2 * MM)}"></div>${lines(note)
  }</div><div class="abs c" style="left:${pt(signLeft)};width:${pt(WIDTH - signLeft)};height:100%"><div class="signDate" style="margin-bottom:${pt(MM)}">${
    escapeHtml(date)}</div><div class="signRole">${escapeHtml(role)}</div><div class="signNote">(Ký, ghi rõ họ tên)</div><div class="signer">${
    lines(builder.wrap(name, 'signName', WIDTH - signLeft))}</div></div></section>`
}

const footerHtml = (page: number, total: number) =>
  `<footer>${ruleHtml(FOOTER_TOP, RULE)}${
    textAt('footer', FOOTER_TEXT_TOP, 'Dữ liệu giả phục vụ đồ án, không dùng cho mục đích lâm sàng.')
  }${textAt('pageNumber', FOOTER_TEXT_TOP, `Trang ${page}/${total}`, `width:${pt(WIDTH)};text-align:right`)}</footer>`

/** Toàn bộ các trang của một phần in, số trang đánh riêng cho phần đó. */
export function sheetPagesHtml(sheet: PrintSheet, measure: MeasureChar): string[] {
  const patient = new BodyBuilder(measure)
  patient.patient(sheet.patient)
  const body = new BodyBuilder(measure)
  sheet.sections.forEach(section => body.section(section))

  const bodyTop = PATIENT_TOP + patient.blocks.reduce((sum, b) => sum + rowHeight(b.row), 0)
  const pages = paginate(body.blocks.map(b => b.row), {
    first: BODY_BOTTOM - bodyTop, next: BODY_BOTTOM - NEXT_BODY_TOP, sign: SIGN_RESERVE,
  })
  const all = (blocks: Block[]) => blocks.map((b, row): Slice => ({ row, from: 0, to: b.row.lines.length, repeated: false }))
  const flow = (top: number, html: string) => `<div class="abs flow" style="top:${pt(top)}">${html}</div>`

  return pages.map((slices, i) => [
    '<section class="page"><div class="sheet">',
    headerHtml(sheet),
    i === 0 ? titleHtml(sheet) + flow(PATIENT_TOP, flowHtml(patient.blocks, all(patient.blocks), false)) : '',
    flow(i === 0 ? bodyTop : NEXT_BODY_TOP, flowHtml(body.blocks, slices, i > 0)),
    i === pages.length - 1 ? signHtml(sheet, body) : '',
    footerHtml(i + 1, pages.length),
    '</div></section>',
  ].join(''))
}

const styleRules = (Object.entries(STYLES) as [StyleName, TextStyle][]).map(([name, s]) =>
  `.${name}{font:${s.italic ? 'italic ' : ''}${s.weight} ${pt(s.size)}/${pt(s.line)} ${FONT_FAMILY};height:${pt(s.line)};letter-spacing:${s.spacing ?? 0}em;white-space:pre}`)

/** CSS của phiếu. Chỉ nền trắng, chữ đen, đường kẻ đen. */
export const SHEET_CSS = `
@page { size: A4; margin: 0; }
* { box-sizing: border-box; margin: 0; padding: 0; }
html, body { background: #fff; color: #000; }
body { font-family: ${FONT_FAMILY}; font-kerning: none; font-variant-ligatures: none; font-synthesis: none; text-rendering: geometricPrecision; }
.page { position: relative; width: 210mm; height: 297mm; break-after: page; }
.page:last-child { break-after: auto; }
.sheet { position: absolute; left: 15mm; top: 0; width: 180mm; }
.abs { position: absolute; }
.full { width: 100%; text-align: center; }
.c { text-align: center; }
header { position: absolute; top: ${pt(HEADER_TOP)}; width: 100%; height: ${pt(HEADER_HEIGHT)}; }
.codes { position: absolute; right: 0; top: 0; display: flex; gap: 6mm; }
.codes > div { display: flex; flex-direction: column; align-items: center; }
.codes .code { margin-top: auto; }
.codes .barcode { margin-bottom: 0.6mm; }
.flow { width: 100%; }
/* Viền ngoài nằm giữa ranh giới hàng như trong PDF: không trừ thì mỗi bảng đẩy phần dưới xuống thêm một nét. */
table { width: 100%; border-collapse: collapse; table-layout: fixed; margin: -${DRAWN_BORDER / 2}pt 0; }
td, th { border: ${HAIRLINE}pt solid #000; vertical-align: top; text-align: left; font-weight: inherit; }
td.c, th.c { text-align: center; }
.signer { position: absolute; bottom: 0; width: 100%; }
${styleRules.join('\n')}
`
