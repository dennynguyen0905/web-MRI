import { describe, expect, it } from 'vitest'
import type { WorklistRow } from '@/shared/lib/types'
import { buildWorklistPrintHtml } from './listPrintSheet'

function row(over: { name?: string; dob?: string | null; precision?: 'DAY' | 'YEAR'; conclusion?: string | null; diagnosis?: string | null; status?: string } = {}): WorklistRow {
  return {
    study: { id: 1, accessionNumber: 'A1', status: over.status ?? 'APPROVED', scheduledAt: '2026-11-01T02:00:00Z' },
    order: { orderCode: 'PH-1', orderingDoctorName: 'BS & Cộng sự', clinicalDiagnosis: over.diagnosis ?? null },
    patient: {
      id: 1, patientCode: 'BN-1', fullName: over.name ?? 'Bệnh nhân <script>', dateOfBirth: over.dob === undefined ? '1958-01-01' : over.dob,
      dobPrecision: over.precision ?? 'YEAR', age: over.dob === null ? null : 68, ageApproximate: (over.precision ?? 'YEAR') !== 'DAY', gender: 'M',
    },
    service: { name: 'Chụp "CT" ngực', bodyPart: 'Ngực' },
    reportSummary: over.conclusion ? { conclusion: over.conclusion } : null,
  } as unknown as WorklistRow
}

describe('buildWorklistPrintHtml', () => {
  it('một dòng cho mỗi ca, escape HTML, tuổi xấp xỉ "~", kết luận ưu tiên hơn chẩn đoán', () => {
    const html = buildWorklistPrintHtml({
      rows: [row({ conclusion: 'Bình thường' }), row({ name: 'B', dob: null, diagnosis: 'Theo dõi u', status: 'WEIRD' })],
      tab: 'APPROVED',
      printedBy: 'KTV <A>',
    })
    expect(html).toContain('Tab Duyệt xong')
    expect(html).toContain('Tổng số dòng: 2')
    expect(html).toContain('Bệnh nhân &lt;script&gt;')
    expect(html).not.toContain('<script>')
    expect(html).toContain('Chụp &quot;CT&quot; ngực')
    expect(html).toContain('BS &amp; Cộng sự')
    expect(html).toContain('~68')
    expect(html).toContain('Bình thường')
    expect(html).toContain('Theo dõi u')
    expect(html).toContain('Duyệt xong')
    // Trạng thái lạ (không có trong STATUS_META) thì in nguyên mã
    expect(html).toContain('<td>WEIRD</td>')
    expect(html).toContain('Người in: KTV &lt;A&gt;')
    expect(html).toContain('audit_log action PRINT')
  })

  it('phía trên bảng: trái là tổng số bệnh nhân, phải là dòng chữ nghiêng khoảng thời gian', () => {
    // Hai ca cùng một bệnh nhân (id 1) chỉ tính một bệnh nhân.
    const html = buildWorklistPrintHtml({
      rows: [row(), row()], tab: 'REVIEW', printedBy: 'x',
      period: { dateFrom: '2026-12-01', dateTo: '2026-12-27' },
    })
    expect(html).toContain('Tổng số bệnh nhân: <strong>1</strong>')
    expect(html).toContain('<span class="period">Thời gian chụp từ 01/12/2026 00:00 đến 27/12/2026 23:59</span>')
    expect(html).toContain('.meta .period { font-style: italic;')
    expect(html.indexOf('Tổng số bệnh nhân')).toBeGreaterThan(html.indexOf('<h1>'))
    expect(html.indexOf('Tổng số bệnh nhân')).toBeLessThan(html.indexOf('<table>'))
  })

  it('bộ lọc ngày để trống thì lấy giờ phút của ca sớm nhất/muộn nhất; ô còn lại theo bộ lọc; không có ca nào thì ghi —', () => {
    const a = row(); (a.study as { scheduledAt: string }).scheduledAt = '2026-11-05T09:00:00'
    const b = row(); (b.study as { scheduledAt: string }).scheduledAt = '2026-11-20T09:00:00'; (b.patient as { id: number }).id = 2
    const open = buildWorklistPrintHtml({ rows: [b, a], tab: 'ALL', printedBy: 'x' })
    expect(open).toContain('Thời gian chụp từ 05/11/2026 09:00 đến 20/11/2026 09:00')
    expect(open).toContain('Tổng số bệnh nhân: <strong>2</strong>')
    const half = buildWorklistPrintHtml({
      rows: [a, b], tab: 'ALL', printedBy: 'x', period: { dateFrom: '', dateTo: '2026-12-31' },
    })
    expect(half).toContain('Thời gian chụp từ 05/11/2026 09:00 đến 31/12/2026 23:59')
    const empty = buildWorklistPrintHtml({
      rows: [], tab: 'ALL', printedBy: 'x', period: { dateFrom: '', dateTo: '' },
    })
    expect(empty).toContain('Thời gian chụp từ — đến —')
    expect(empty).toContain('Tổng số bệnh nhân: <strong>0</strong>')
  })

  it('không có ca nào thì in một dòng thông báo; nhãn phạm vi theo tab', () => {
    const pending = buildWorklistPrintHtml({ rows: [], tab: 'ACTION', printedBy: 'X' })
    expect(pending).toContain('Tab Chờ chụp / Chờ đọc')
    expect(pending).toContain('Không có ca chụp nào khớp bộ lọc hiện tại.')
    expect(pending).toContain('Tổng số dòng: 0')
    const all = buildWorklistPrintHtml({ rows: [row({ conclusion: null, diagnosis: null })], tab: 'EVERYTHING', printedBy: '' })
    expect(all).toContain('Toàn bộ danh sách')
    // Không có kết luận lẫn chẩn đoán, người in trống → gạch ngang
    expect(all).toContain('Người in: —')
  })
})
