import { describe, expect, it } from 'vitest'
import type { WorklistRow } from '@/shared/lib/types'
import { readStoredZip } from '@/test/zipReader'
import { LIST_COLUMNS, listScopeLabel } from './listColumns'
import { buildWorklistDocx, worklistDocxFileName } from './listDocx'
import { buildWorklistPrintHtml } from './listPrintSheet'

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

const docOf = (bytes: Uint8Array) => readStoredZip(bytes)['word/document.xml']

describe('listDocx — tải danh sách ra Word', () => {
  it('là gói Office Open XML hợp lệ: đủ 3 phần, khai báo đúng kiểu nội dung', () => {
    const files = readStoredZip(buildWorklistDocx({ rows: [row()], tab: 'REVIEW', exportedBy: 'KTV A' }))
    expect(Object.keys(files).sort()).toEqual(['[Content_Types].xml', '_rels/.rels', 'word/document.xml'])
    expect(files['[Content_Types].xml']).toContain('/word/document.xml')
    expect(files['_rels/.rels']).toContain('Target="word/document.xml"')
    expect(files['word/document.xml']).toMatch(/^<\?xml version="1.0" encoding="UTF-8"/)
  })

  it('có tiêu đề, phạm vi, đủ cột như bản in, mỗi ca một dòng, người tải và thời điểm', () => {
    const now = new Date(2026, 11, 23, 9, 5)
    const xml = docOf(buildWorklistDocx({
      rows: [row(), row({ code: 'BN2612230002', name: 'Trần Thị C', conclusion: 'Bình thường' })],
      tab: 'ACTION', exportedBy: 'KTV. Kỹ Thuật', now,
    }))
    expect(xml).toContain('DANH SÁCH BỆNH NHÂN / CA CHỤP')
    expect(xml).toContain('Phạm vi: Tab Chờ chụp / Chờ đọc · Tổng số dòng: 2')
    for (const c of LIST_COLUMNS) expect(xml).toContain(`>${c.header}<`)
    expect(xml).toContain('>Nguyễn Văn A<')
    expect(xml).toContain('>Trần Thị C<')
    // Có kết luận thì hiện kết luận, chưa có thì hiện chẩn đoán ban đầu.
    expect(xml).toContain('>Bình thường<')
    expect(xml).toContain('>Đau đầu<')
    expect(xml).toContain('Người tải: KTV. Kỹ Thuật')
    expect(xml).toContain(now.toLocaleString('vi-VN'))
    // Một hàng tiêu đề (lặp lại mỗi trang) + 2 hàng dữ liệu.
    expect(xml.match(/<w:tr>/g)).toHaveLength(3)
    expect(xml).toContain('<w:tblHeader/>')
    // A4 nằm ngang.
    expect(xml).toContain('w:orient="landscape"')
  })

  it('thoát ký tự đặc biệt của XML và bỏ ký tự điều khiển', () => {
    const xml = docOf(buildWorklistDocx({
      rows: [row({ name: 'A & B <x> "y"\u0007' })], tab: 'EVERYTHING', exportedBy: 'admin',
    }))
    expect(xml).toContain('>A &amp; B &lt;x&gt; &quot;y&quot;<')
    expect(xml).not.toContain('\u0007')
  })

  it('không có ca nào thì ghi rõ, không để bảng trống trơn', () => {
    const xml = docOf(buildWorklistDocx({ rows: [], tab: 'EVERYTHING', exportedBy: 'admin' }))
    expect(xml).toContain('Không có ca chụp nào khớp bộ lọc hiện tại.')
    expect(xml).toContain(`<w:gridSpan w:val="${LIST_COLUMNS.length}"/>`)
    expect(xml).toContain('Tổng số dòng: 0')
  })

  it('tên file theo phạm vi và thời điểm tải', () => {
    const now = new Date(2026, 0, 5, 7, 3)
    expect(worklistDocxFileName('ALL', now)).toBe('danh-sach-ca-chup_tat-ca_20260105-0703.docx')
    expect(worklistDocxFileName('ACTION', now)).toBe('danh-sach-ca-chup_cho-chup-doc_20260105-0703.docx')
    expect(worklistDocxFileName('REVIEW', now)).toBe('danh-sach-ca-chup_dang-duyet_20260105-0703.docx')
    expect(worklistDocxFileName('APPROVED', now)).toBe('danh-sach-ca-chup_duyet-xong_20260105-0703.docx')
    expect(worklistDocxFileName('CANCELLED', now)).toBe('danh-sach-ca-chup_da-huy_20260105-0703.docx')
    expect(worklistDocxFileName('EVERYTHING', now)).toBe('danh-sach-ca-chup_toan-bo_20260105-0703.docx')
    expect(worklistDocxFileName('EVERYTHING')).toMatch(/^danh-sach-ca-chup_toan-bo_\d{8}-\d{4}\.docx$/)
  })

  it('nhãn phạm vi theo 5 tab mới và "Toàn bộ danh sách"', () => {
    expect(listScopeLabel('ALL')).toBe('Tab Tất cả')
    expect(listScopeLabel('ACTION')).toBe('Tab Chờ chụp / Chờ đọc')
    expect(listScopeLabel('REVIEW')).toBe('Tab Đang duyệt')
    expect(listScopeLabel('APPROVED')).toBe('Tab Duyệt xong')
    expect(listScopeLabel('CANCELLED')).toBe('Tab Đã hủy')
    expect(listScopeLabel('EVERYTHING')).toBe('Toàn bộ danh sách')
  })

  it('bản in và file Word cùng một bộ cột', () => {
    const html = buildWorklistPrintHtml({ rows: [row()], tab: 'APPROVED', printedBy: 'x' })
    for (const c of LIST_COLUMNS) expect(html).toContain(`>${c.header}</th>`)
    expect(html).toContain('<strong>Nguyễn Văn A</strong>')
  })
})
