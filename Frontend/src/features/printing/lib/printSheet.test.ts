import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClinicalSnapshot } from '@/features/clinical/api/clinicalApi'
import type { Report, WorklistRow } from '@/shared/lib/types'
import { buildPrintHtml, printHtml } from './printSheet'

function makeRow(over: Partial<WorklistRow> = {}): WorklistRow {
  return {
    study: {
      id: 11, accessionNumber: 'ACC-0001', orderId: 21, serviceItemId: 1, deviceId: 1, status: 'APPROVED',
      studyInstanceUid: '1.2.3', scheduledAt: '2026-11-01T02:00:00Z', startedAt: null, completedAt: null, dueAt: null,
      performedBy: null, readingUser: null, approvingUser: null,
    },
    order: {
      id: 21, orderCode: 'PCD-01', patientId: 31, visitCode: 'LSVV-9', source: 'RIS', hisOrderId: null,
      syncStatus: 'NOT_APPLICABLE', orderingDepartmentId: 7, orderingDoctorName: 'BS. Giả Định', patientClass: 'OUTPATIENT',
      room: null, bed: null, clinicalDiagnosis: 'Đau đầu kéo dài', orderedAt: '2026-11-01T01:00:00Z',
    },
    patient: {
      id: 31, patientCode: 'BN-GIA-01', hisPatientId: null, fullName: 'Bệnh Nhân <Giả>', dateOfBirth: '1980-05-02',
      dobPrecision: 'DAY', age: 46, ageApproximate: false, gender: 'M', socialInsuranceNo: null, phone: null,
      address: null, healthCheckCode: null,
    },
    service: { id: 1, code: 'MR-SN', name: 'Chụp MRI sọ não', modality: 'MR', bodyPart: 'Sọ não' },
    device: { id: 1, code: 'MR-01', name: 'Máy MRI 01', modality: 'MR', departmentId: 4, aeTitle: null },
    department: { id: 7, code: 'NOI', name: 'Nội tổng hợp', parentId: null, type: 'KHOA', sortOrder: 1 },
    reportSummary: { version: 1, status: 'FINAL', technique: 'T1, T2 (tóm tắt)', conclusion: 'KL tóm tắt' },
    ...over,
  } as unknown as WorklistRow
}

const snapshot = {
  orderId: 21, source: 'HIS', fetchedAt: '', versionNo: 1, updatedAt: null, updatedBy: null,
  overview: { 'Mạch': '80 l/p', 'Huyết áp': '120/80' },
  labs: [{ stt: 1, ten: 'Công thức máu', trang_thai: 'Đã có KQ' }],
  functional: [],
  drugs: [{ ten: 'Paracetamol', so_luong: 10, don_vi: 'viên' }],
  surgery: [],
} as unknown as ClinicalSnapshot

const report: Report = {
  id: 1, studyId: 11, version: 2, status: 'FINAL', origin: 'MANUAL',
  technique: 'Kỹ thuật đầy đủ', findings: 'Mô tả "đầy đủ"', diagnosis: 'Chẩn đoán BC', conclusion: 'Kết luận BC',
  recommendation: 'Tái khám', createdBy: { id: 4, fullName: 'BS Đọc' }, createdAt: '2026-11-01T03:00:00Z',
  approvedBy: { id: 5, fullName: 'BS Duyệt Ký' }, approvedAt: '2026-11-01T04:00:00Z',
} as Report

describe('buildPrintHtml', () => {
  it('mỗi phần là một tờ riêng, có thông tin bệnh nhân và đã escape ký tự HTML', () => {
    const html = buildPrintHtml({
      row: makeRow(), snapshot, report, sections: ['OVERVIEW', 'LABS', 'FUNCTIONAL', 'DRUGS', 'SURGERY'], printedBy: 'KTV A',
    })
    expect(html.match(/class="sheet"/g)).toHaveLength(5)
    expect(html).toContain('Bệnh Nhân &lt;Giả&gt;')
    expect(html).not.toContain('<Giả>')
    expect(html).toContain('BN-GIA-01')
    expect(html).toContain('Nội tổng hợp')
    expect(html).toContain('Người in: KTV A')
    expect(html).toContain('Mã hồ sơ ACC-0001')
    // OVERVIEW
    expect(html).toContain('Huyết áp')
    expect(html).toContain('120/80')
    // LABS + DRUGS dạng bảng
    expect(html).toContain('<td>Công thức máu</td>')
    expect(html).toContain('<td>Paracetamol</td><td>10</td><td>viên</td>')
    // FUNCTIONAL lấy từ báo cáo hiện hành, người ký là người duyệt
    expect(html).toContain('Kỹ thuật đầy đủ')
    expect(html).toContain('Mô tả &quot;đầy đủ&quot;')
    expect(html).toContain('Tái khám')
    expect(html).toContain('<div class="sign-name">BS Duyệt Ký</div>')
    // SURGERY luôn rỗng — chờ tích hợp HIS
    expect(html).toContain('Chưa có dữ liệu — chờ tích hợp HIS.')
  })

  it('không có snapshot / báo cáo thì dùng tóm tắt báo cáo của hàng và báo chưa có dữ liệu', () => {
    const html = buildPrintHtml({
      row: makeRow({ device: null, department: null }), snapshot: null, report: null,
      sections: ['OVERVIEW', 'LABS', 'FUNCTIONAL'], printedBy: 'X',
    })
    expect(html).toContain('Chỉ định này chưa có dữ liệu tổng quan khám.')
    expect(html).toContain('Chưa có dữ liệu — chờ tích hợp HIS.')
    expect(html).toContain('T1, T2 (tóm tắt)')
    expect(html).toContain('KL tóm tắt')
    expect(html).toContain('Đau đầu kéo dài')
    expect(html).toContain('<div class="sign-name"></div>')
  })

  it('báo cáo chưa duyệt thì người ký là người viết báo cáo; thiếu mọi nguồn thì hiện gạch', () => {
    const html = buildPrintHtml({
      row: makeRow({ reportSummary: null, order: { ...makeRow().order, clinicalDiagnosis: null } }),
      snapshot: null,
      report: { ...report, approvedBy: null, technique: null, conclusion: null, diagnosis: null, findings: null, recommendation: null },
      sections: ['FUNCTIONAL'],
      printedBy: 'X',
    })
    expect(html).toContain('<div class="sign-name">BS Đọc</div>')
    expect(html).toContain('<span class="pt-key">Kết luận</span><span>—</span>')
  })
})

describe('printHtml', () => {
  const fakeWin = { focus: vi.fn(), print: vi.fn() }
  const winDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
  const docDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentDocument')!

  beforeEach(() => {
    vi.useFakeTimers()
    fakeWin.focus.mockClear()
    fakeWin.print.mockClear()
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { configurable: true, get: () => fakeWin })
  })
  afterEach(() => {
    vi.useRealTimers()
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', winDesc)
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentDocument', docDesc)
    document.body.innerHTML = ''
  })

  it('đưa HTML vào iframe ẩn, gọi print() ngay khi tài liệu sẵn sàng rồi gỡ iframe sau 1 giây', () => {
    printHtml('<!doctype html><html><body><p id="x">Nội dung in</p></body></html>')
    const frame = document.querySelector('iframe')!
    expect(frame.getAttribute('aria-hidden')).toBe('true')
    expect(frame.style.width).toBe('0px')
    expect(frame.contentDocument?.getElementById('x')?.textContent).toBe('Nội dung in')
    expect(fakeWin.focus).toHaveBeenCalledTimes(1)
    expect(fakeWin.print).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(999)
    expect(document.body.contains(frame)).toBe(true)
    vi.advanceTimersByTime(1)
    expect(document.body.contains(frame)).toBe(false)
  })

  it('tài liệu chưa tải xong thì chờ sự kiện load mới gọi print()', () => {
    const written: string[] = []
    const fakeDoc = { readyState: 'loading', open: vi.fn(), write: (h: string) => written.push(h), close: vi.fn() }
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentDocument', { configurable: true, get: () => fakeDoc })
    printHtml('<p>chờ tải</p>')
    expect(written).toEqual(['<p>chờ tải</p>'])
    expect(fakeWin.print).not.toHaveBeenCalled()
    const frame = document.querySelector('iframe')!
    ;(frame.onload as unknown as () => void)()
    expect(fakeWin.print).toHaveBeenCalledTimes(1)
  })

  it('không lấy được contentDocument thì gỡ iframe và không in', () => {
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentDocument', { configurable: true, get: () => null })
    printHtml('<p>x</p>')
    expect(document.querySelector('iframe')).toBeNull()
    expect(fakeWin.print).not.toHaveBeenCalled()
  })
})
