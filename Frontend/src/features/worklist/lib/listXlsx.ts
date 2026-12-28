import { buildZip } from '@/shared/lib/zipStore'
import type { WorklistRow } from '@/shared/lib/types'
import { LIST_COLUMNS, type ListPeriod, listScopeLabel, listSummary, type ListScope } from './listColumns'

/*
 * Xuất danh sách ca chụp ra file Excel (.xlsx, Office Open XML) — dựng ngay trong trình duyệt từ đúng các
 * dòng đang xem trước, cùng cột với bản in (`listColumns.ts`). Excel, LibreOffice, Google Sheets đều mở được;
 * chữ tiếng Việt giữ nguyên vì chuỗi ghi dạng UTF-8 trong XML. Mọi ô là chuỗi (inlineStr), nên mã bệnh nhân
 * như `BN2608553` hay số `007` không bị Excel đổi thành số, và ô bắt đầu bằng `=` không chạy như công thức.
 */

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

function xml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Ký tự điều khiển không hợp lệ trong XML 1.0 (trừ tab, xuống dòng).
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '') // eslint-disable-line no-control-regex
}

/** Tên cột kiểu Excel: 0 → A, 25 → Z, 26 → AA. */
function columnName(index: number): string {
  let n = index
  let name = ''
  do {
    name = String.fromCharCode(65 + (n % 26)) + name
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return name
}

/** Kiểu ô: 0 mặc định, 1 tiêu đề lớn, 2 ghi chú xám, 3 đầu cột (đậm, nền xám, viền), 4 ô dữ liệu (viền), 5 dữ liệu đậm, 6 dữ liệu căn giữa, 7 chữ nghiêng căn phải. */
function cell(ref: string, text: string, style: number): string {
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(text)}</t></is></c>`
}

function sheetXml(rows: WorklistRow[], tab: ListScope, exportedBy: string, stamp: string, period?: ListPeriod): string {
  const lastCol = columnName(LIST_COLUMNS.length - 1)
  const summary = listSummary(rows, period)
  const headerRow = 6
  const lines: string[] = []
  lines.push(`<row r="1">${cell('A1', 'VR-RIS PACS — KHOA CHẨN ĐOÁN HÌNH ẢNH', 1)}</row>`)
  lines.push(`<row r="2">${cell('A2', 'DANH SÁCH BỆNH NHÂN / CA CHỤP', 1)}</row>`)
  lines.push(`<row r="3">${cell('A3', `Phạm vi: ${listScopeLabel(tab)} · Tổng số dòng: ${rows.length}`, 2)}</row>`)
  lines.push(`<row r="4">${cell('A4', `Người xuất: ${exportedBy} · Xuất lúc ${stamp} · Đã ghi nhận audit_log action EXPORT`, 2)}</row>`)
  // Trên bảng: bên trái tổng số bệnh nhân, bên phải (chữ nghiêng) khoảng thời gian — giống bản in.
  lines.push(`<row r="5">${cell('A5', `Tổng số bệnh nhân: ${summary.patientCount}`, 0)}${cell(`${lastCol}5`, summary.periodText, 7)}</row>`)
  lines.push(`<row r="${headerRow}">${LIST_COLUMNS.map((c, i) => cell(`${columnName(i)}${headerRow}`, c.header, 3)).join('')}</row>`)

  if (rows.length === 0) {
    const r = headerRow + 1
    lines.push(`<row r="${r}">${cell(`A${r}`, 'Không có ca chụp nào khớp bộ lọc hiện tại.', 2)}</row>`)
  } else {
    rows.forEach((row, idx) => {
      const r = headerRow + 1 + idx
      lines.push(`<row r="${r}">${
        LIST_COLUMNS.map((c, i) => cell(`${columnName(i)}${r}`, c.value(row, idx), c.bold ? 5 : c.center ? 6 : 4)).join('')
      }</row>`)
    })
  }

  // Độ rộng cột theo tỷ lệ của bản in; 1 đơn vị Excel ≈ 1 ký tự, tổng ≈ 190 ký tự cho 100 phần.
  const cols = LIST_COLUMNS.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(6, Math.round(c.width * 1.9))}" customWidth="1"/>`).join('')
  const dataEnd = headerRow + Math.max(rows.length, 1)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${lastCol}${dataEnd}"/>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${cols}</cols>
<sheetData>
${lines.join('\n')}
</sheetData>
<autoFilter ref="A${headerRow}:${lastCol}${dataEnd}"/>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="5">
<font><sz val="10"/><name val="Arial"/></font>
<font><b/><sz val="13"/><color rgb="FF0369A1"/><name val="Arial"/></font>
<font><sz val="9"/><color rgb="FF64748B"/><name val="Arial"/></font>
<font><b/><sz val="10"/><name val="Arial"/></font>
<font><i/><sz val="10"/><color rgb="FF334155"/><name val="Arial"/></font>
</fonts>
<fills count="3">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="8">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="49" fontId="3" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="49" fontId="3" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
<xf numFmtId="49" fontId="4" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyAlignment="1"><alignment horizontal="right"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`

const WORKBOOK = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Danh sách ca chụp" sheetId="1" r:id="rId1"/></sheets>
</workbook>`

const WORKBOOK_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`

/** Dựng file .xlsx (dạng byte) của danh sách. */
export function buildWorklistXlsx(opts: {
  rows: WorklistRow[]
  tab: ListScope
  exportedBy: string
  now?: Date
  period?: ListPeriod
}): Uint8Array<ArrayBuffer> {
  const stamp = (opts.now ?? new Date()).toLocaleString('vi-VN')
  const enc = new TextEncoder()
  return buildZip([
    { name: '[Content_Types].xml', data: enc.encode(CONTENT_TYPES) },
    { name: '_rels/.rels', data: enc.encode(ROOT_RELS) },
    { name: 'xl/workbook.xml', data: enc.encode(WORKBOOK) },
    { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(WORKBOOK_RELS) },
    { name: 'xl/styles.xml', data: enc.encode(STYLES) },
    { name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheetXml(opts.rows, opts.tab, opts.exportedBy, stamp, opts.period)) },
  ])
}

/** Phần "phạm vi" trong tên file, không dấu, theo tab worklist hoặc toàn bộ danh sách. */
const SCOPE_SLUG: Record<ListScope, string> = {
  ALL: 'tat-ca',
  ACTION: 'cho-chup-doc',
  REVIEW: 'dang-duyet',
  APPROVED: 'duyet-xong',
  CANCELLED: 'da-huy',
  EVERYTHING: 'toan-bo',
}

/** Tên file gợi ý: `danh-sach-ca-chup_<phạm vi>_<yyyyMMdd-HHmm>.xlsx`. */
export function worklistXlsxFileName(scope: ListScope, now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `danh-sach-ca-chup_${SCOPE_SLUG[scope]}_${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.xlsx`
}
