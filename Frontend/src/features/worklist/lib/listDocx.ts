import { buildZip } from '@/shared/lib/zipStore'
import type { WorklistRow } from '@/shared/lib/types'
import { LIST_COLUMNS, listScopeLabel, type ListScope } from './listColumns'

/*
 * Tải danh sách ca chụp ra file Word (.docx, Office Open XML) — dựng ngay trong trình duyệt từ đúng các
 * dòng đang lọc, cùng cột với bản in (`listColumns.ts`). Word, LibreOffice, Google Docs đều mở được; chữ
 * tiếng Việt giữ nguyên vì Word tự dùng font hệ thống. Trang A4 nằm ngang.
 */

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

function xml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // Ký tự điều khiển không hợp lệ trong XML 1.0 (trừ tab, xuống dòng).
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '') // eslint-disable-line no-control-regex
}

/** Một đoạn văn (paragraph) với tùy chọn in đậm, cỡ chữ (nửa point), căn lề. */
function para(text: string, opts: { bold?: boolean; size?: number; align?: 'left' | 'center' | 'right'; color?: string } = {}): string {
  const ppr = opts.align && opts.align !== 'left' ? `<w:pPr><w:jc w:val="${opts.align}"/></w:pPr>` : ''
  const rpr = [
    opts.bold ? '<w:b/>' : '',
    opts.color ? `<w:color w:val="${opts.color}"/>` : '',
    opts.size ? `<w:sz w:val="${opts.size}"/><w:szCs w:val="${opts.size}"/>` : '',
  ].join('')
  return `<w:p>${ppr}<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`
}

/** Bề rộng vùng in của A4 ngang, lề 12 mm: (297 − 24) mm ≈ 15477 twip. */
const TABLE_WIDTH = 15477

function cell(text: string, widthTwip: number, opts: { bold?: boolean; center?: boolean; header?: boolean } = {}): string {
  const shade = opts.header ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>' : ''
  return `<w:tc><w:tcPr><w:tcW w:w="${widthTwip}" w:type="dxa"/>${shade}</w:tcPr>${
    para(text, { bold: opts.bold || opts.header, size: 18, align: opts.center ? 'center' : 'left' })
  }</w:tc>`
}

function documentXml(rows: WorklistRow[], tab: ListScope, exportedBy: string, stamp: string): string {
  const widths = LIST_COLUMNS.map(c => Math.round((TABLE_WIDTH * c.width) / 100))
  const grid = widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')
  const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>`
  const header = `<w:tr><w:trPr><w:tblHeader/></w:trPr>${
    LIST_COLUMNS.map((c, i) => cell(c.header, widths[i], { header: true, center: c.center })).join('')
  }</w:tr>`
  const body = rows.length
    ? rows.map((r, idx) => `<w:tr>${
      LIST_COLUMNS.map((c, i) => cell(c.value(r, idx), widths[i], { bold: c.bold, center: c.center })).join('')
    }</w:tr>`).join('')
    : `<w:tr><w:tc><w:tcPr><w:tcW w:w="${TABLE_WIDTH}" w:type="dxa"/><w:gridSpan w:val="${LIST_COLUMNS.length}"/></w:tcPr>${
      para('Không có ca chụp nào khớp bộ lọc hiện tại.', { align: 'center', color: '64748B', size: 18 })
    }</w:tc></w:tr>`

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
${para('VR-RIS PACS — KHOA CHẨN ĐOÁN HÌNH ẢNH', { bold: true, size: 22, color: '0369A1' })}
${para('Hệ thống RIS tích hợp PACS (dữ liệu giả phục vụ đồ án — R-03)', { size: 18, color: '64748B' })}
${para('DANH SÁCH BỆNH NHÂN / CA CHỤP', { bold: true, size: 28, align: 'center' })}
${para(`Phạm vi: ${listScopeLabel(tab)} · Tổng số dòng: ${rows.length}`, { size: 18, align: 'center', color: '64748B' })}
<w:tbl>
<w:tblPr><w:tblW w:w="${TABLE_WIDTH}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblBorders>${
  ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')
}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>
<w:tblGrid>${grid}</w:tblGrid>
${header}
${body}
</w:tbl>
${para(`Người tải: ${exportedBy} · Tải lúc ${stamp} · Đã ghi nhận audit_log action EXPORT`, { size: 16, color: '64748B' })}
<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="680" w:right="680" w:bottom="680" w:left="680" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr>
</w:body>
</w:document>`
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`

/** Dựng file .docx (dạng byte) của danh sách. */
export function buildWorklistDocx(opts: {
  rows: WorklistRow[]
  tab: ListScope
  exportedBy: string
  now?: Date
}): Uint8Array<ArrayBuffer> {
  const stamp = (opts.now ?? new Date()).toLocaleString('vi-VN')
  const enc = new TextEncoder()
  return buildZip([
    { name: '[Content_Types].xml', data: enc.encode(CONTENT_TYPES) },
    { name: '_rels/.rels', data: enc.encode(ROOT_RELS) },
    { name: 'word/document.xml', data: enc.encode(documentXml(opts.rows, opts.tab, opts.exportedBy, stamp)) },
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

/** Tên file gợi ý: `danh-sach-ca-chup_<phạm vi>_<yyyyMMdd-HHmm>.docx`. */
export function worklistDocxFileName(scope: ListScope, now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const slug = SCOPE_SLUG[scope]
  return `danh-sach-ca-chup_${slug}_${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.docx`
}
