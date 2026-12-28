import { describe, expect, it } from 'vitest'
import type { WorklistRow } from '@/shared/lib/types'
import { readStoredZip } from '@/test/zipReader'
import { LIST_COLUMNS, listScopeLabel } from './listColumns'
import { buildWorklistPrintHtml } from './listPrintSheet'
import { buildWorklistXlsx, worklistXlsxFileName } from './listXlsx'

const row = (over: Partial<{ code: string; name: string; conclusion: string | null; diagnosis: string | null }> = {}) => ({
  study: { id: 1, status: 'UNREAD', scheduledAt: '2026-12-23T08:30:00' },
  patient: {
    id: 1, patientCode: over.code ?? 'BN2612230001', fullName: over.name ?? 'Nguyễn Văn A',
    dateOfBirth: '1980-05-06', dobPrecision: 'DAY', gender: 'M',
  },
  order: { orderCode: 'PH20261223001', orderingDoctorName: 'BS. Trần B', clinicalDiagnosis: over.diagnosis ?? 'Đau đầu' },
  service: { name: 'Chụp MRI sọ não', bodyPart: 'Sọ não' },
  reportSummary: over.conclusion === undefined ? null : { conclusion: over.conclusion },
}) as unknown as WorklistRow

const sheetOf = (bytes: Uint8Array) => readStoredZip(bytes)['xl/worksheets/sheet1.xml']

describe('listXlsx — xuất danh sách ra Excel', () => {
  it('là gói Office Open XML hợp lệ: đủ các phần, khai báo đúng kiểu nội dung và quan hệ', () => {
    const files = readStoredZip(buildWorklistXlsx({ rows: [row()], tab: 'REVIEW', exportedBy: 'KTV A' }))
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml',
    ])
    expect(files['[Content_Types].xml']).toContain('/xl/worksheets/sheet1.xml')
    expect(files['[Content_Types].xml']).toContain('/xl/styles.xml')
    expect(files['_rels/.rels']).toContain('Target="xl/workbook.xml"')
    expect(files['xl/_rels/workbook.xml.rels']).toContain('Target="worksheets/sheet1.xml"')
    expect(files['xl/_rels/workbook.xml.rels']).toContain('Target="styles.xml"')
    expect(files['xl/worksheets/sheet1.xml']).toMatch(/^<\?xml version="1.0" encoding="UTF-8"/)
  })

  it('có tiêu đề, phạm vi, đủ cột như bản in, mỗi ca một dòng, người xuất và thời điểm', () => {
    const now = new Date(2026, 11, 23, 9, 5)
    const xml = sheetOf(buildWorklistXlsx({
      rows: [row(), row({ code: 'BN2612230002', name: 'Trần Thị C', conclusion: 'Bình thường' })],
      tab: 'ACTION', exportedBy: 'KTV. Kỹ Thuật', now,
    }))
    expect(xml).toContain('DANH SÁCH BỆNH NHÂN / CA CHỤP')
    expect(xml).toContain('Phạm vi: Tab Chờ chụp / Chờ đọc · Tổng số dòng: 2')
    for (const c of LIST_COLUMNS) expect(xml).toContain(`>${c.header}</t>`)
    expect(xml).toContain('>Nguyễn Văn A</t>')
    expect(xml).toContain('>Trần Thị C</t>')
    // Có kết luận thì hiện kết luận, chưa có thì hiện chẩn đoán ban đầu.
    expect(xml).toContain('>Bình thường</t>')
    expect(xml).toContain('>Đau đầu</t>')
    expect(xml).toContain('Người xuất: KTV. Kỹ Thuật')
    expect(xml).toContain(now.toLocaleString('vi-VN'))
    // 5 dòng tiêu đề/ghi chú/tóm tắt + 1 dòng đầu cột + 2 dòng dữ liệu; đầu cột ở dòng 6, cố định khi cuộn.
    expect(xml.match(/<row /g)).toHaveLength(8)
    expect(xml).toContain('<pane ySplit="6"')
    expect(xml).toContain(`<autoFilter ref="A6:M8"/>`)
    expect(xml).toContain('<c r="C7" s="5" t="inlineStr">')
    // A4 nằm ngang.
    expect(xml).toContain('orientation="landscape"')
  })

  it('trên bảng có tổng số bệnh nhân (bên trái) và khoảng thời gian chữ nghiêng (bên phải)', () => {
    const two = [row(), row({ code: 'BN2612230002', name: 'Trần Thị C' })] // cùng patient.id = 1 → một bệnh nhân
    const xml = sheetOf(buildWorklistXlsx({
      rows: two, tab: 'REVIEW', exportedBy: 'a',
      period: { dateFrom: '2026-12-01', dateTo: '2026-12-27' },
    }))
    expect(xml).toContain('<c r="A5" s="0" t="inlineStr"><is><t xml:space="preserve">Tổng số bệnh nhân: 1</t>')
    expect(xml).toContain('<c r="M5" s="7" t="inlineStr"><is><t xml:space="preserve">Thời gian chụp từ 01/12/2026 00:00 đến 27/12/2026 23:59</t>')
    const styles = readStoredZip(buildWorklistXlsx({ rows: [], tab: 'EVERYTHING', exportedBy: 'a' }))['xl/styles.xml']
    expect(styles).toContain('<i/>')
  })

  it('mọi ô là chuỗi: công thức và mã dạng số không bị Excel diễn giải', () => {
    const xml = sheetOf(buildWorklistXlsx({
      rows: [row({ name: '=HYPERLINK("http://x")', code: '007' })], tab: 'EVERYTHING', exportedBy: 'admin',
    }))
    expect(xml).not.toMatch(/<f>/)
    expect(xml).toContain('>=HYPERLINK(&quot;http://x&quot;)</t>')
    expect(xml).toContain('>007</t>')
    const styles = readStoredZip(buildWorklistXlsx({ rows: [], tab: 'EVERYTHING', exportedBy: 'a' }))['xl/styles.xml']
    // numFmtId 49 = văn bản ("@") cho ô đầu cột và ô dữ liệu.
    expect(styles.match(/numFmtId="49"/g)!.length).toBeGreaterThanOrEqual(4)
  })

  it('thoát ký tự đặc biệt của XML và bỏ ký tự điều khiển', () => {
    const xml = sheetOf(buildWorklistXlsx({
      rows: [row({ name: 'A & B <x> "y"\u0007' })], tab: 'EVERYTHING', exportedBy: 'admin',
    }))
    expect(xml).toContain('>A &amp; B &lt;x&gt; &quot;y&quot;</t>')
    expect(xml).not.toContain('\u0007')
  })

  it('không có ca nào thì ghi rõ, không để bảng trống trơn', () => {
    const xml = sheetOf(buildWorklistXlsx({ rows: [], tab: 'EVERYTHING', exportedBy: 'admin' }))
    expect(xml).toContain('Không có ca chụp nào khớp bộ lọc hiện tại.')
    expect(xml).toContain('Tổng số dòng: 0')
    expect(xml).toContain('<autoFilter ref="A6:M7"/>')
  })

  it('tên file theo phạm vi và thời điểm xuất', () => {
    const now = new Date(2026, 0, 5, 7, 3)
    expect(worklistXlsxFileName('ALL', now)).toBe('danh-sach-ca-chup_tat-ca_20260105-0703.xlsx')
    expect(worklistXlsxFileName('ACTION', now)).toBe('danh-sach-ca-chup_cho-chup-doc_20260105-0703.xlsx')
    expect(worklistXlsxFileName('REVIEW', now)).toBe('danh-sach-ca-chup_dang-duyet_20260105-0703.xlsx')
    expect(worklistXlsxFileName('APPROVED', now)).toBe('danh-sach-ca-chup_duyet-xong_20260105-0703.xlsx')
    expect(worklistXlsxFileName('CANCELLED', now)).toBe('danh-sach-ca-chup_da-huy_20260105-0703.xlsx')
    expect(worklistXlsxFileName('EVERYTHING', now)).toBe('danh-sach-ca-chup_toan-bo_20260105-0703.xlsx')
    expect(worklistXlsxFileName('EVERYTHING')).toMatch(/^danh-sach-ca-chup_toan-bo_\d{8}-\d{4}\.xlsx$/)
  })

  it('nhãn phạm vi theo 5 tab và "Toàn bộ danh sách"', () => {
    expect(listScopeLabel('ALL')).toBe('Tab Tất cả')
    expect(listScopeLabel('ACTION')).toBe('Tab Chờ chụp / Chờ đọc')
    expect(listScopeLabel('REVIEW')).toBe('Tab Đang duyệt')
    expect(listScopeLabel('APPROVED')).toBe('Tab Duyệt xong')
    expect(listScopeLabel('CANCELLED')).toBe('Tab Đã hủy')
    expect(listScopeLabel('EVERYTHING')).toBe('Toàn bộ danh sách')
  })

  it('bản in và file Excel cùng một bộ cột', () => {
    const html = buildWorklistPrintHtml({ rows: [row()], tab: 'REVIEW', printedBy: 'x' })
    for (const c of LIST_COLUMNS) expect(html).toContain(`>${c.header}</th>`)
    expect(html).toContain('<strong>Nguyễn Văn A</strong>')
  })
})
