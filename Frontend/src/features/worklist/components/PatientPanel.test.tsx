import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { deniedReason } from '@/shared/lib/auth'
import type { AppUser, Report, RoleCode, StudyStatus, UserRef, WorklistRow } from '@/shared/lib/types'
import { PatientPanel } from './PatientPanel'

const neuroview = vi.hoisted(() => ({ blocked: false }))
vi.mock('@/features/studies/api/neuroviewApi', () => ({ isNeuroViewBlockedByHttps: () => neuroview.blocked }))

const mkUser = (id: number, role: RoleCode, fullName: string): AppUser => ({
  id, username: `u${id}`, fullName, email: '', departmentId: 1, roles: [role],
})
const ADMIN = mkUser(1, 'ADMIN', 'Quản trị')
const CLINICIAN = mkUser(2, 'CLINICIAN', 'BS Lâm Sàng')
const KTV = mkUser(3, 'TECHNICIAN', 'KTV')
const RAD = mkUser(4, 'RADIOLOGIST', 'BS Đọc 1')
const RAD2 = mkUser(6, 'RADIOLOGIST', 'BS Đọc 2')
const APPROVER = mkUser(5, 'APPROVER', 'BS Duyệt 1')
const APPROVER2 = mkUser(7, 'APPROVER', 'BS Duyệt 2')
const ref = (u: AppUser): UserRef => ({ id: u.id, fullName: u.fullName })

function makeRow(status: StudyStatus, over: {
  uid?: string | null
  reading?: AppUser | null
  approving?: AppUser | null
  summary?: { technique: string | null; conclusion: string | null } | null
} = {}): WorklistRow {
  return {
    study: {
      id: 50, accessionNumber: 'ACC-50', orderId: 60, serviceItemId: 1, deviceId: 1, status,
      studyInstanceUid: over.uid === undefined ? (status === 'SCHEDULED' ? null : '1.2.840.50') : over.uid,
      scheduledAt: '2026-11-01T02:00:00Z', startedAt: null, completedAt: null, dueAt: null, performedBy: null,
      readingUser: over.reading ? ref(over.reading) : null,
      approvingUser: over.approving ? ref(over.approving) : null,
    },
    order: {
      id: 60, orderCode: 'PCD-60', patientId: 70, visitCode: 'LSVV-60', source: 'RIS', hisOrderId: null,
      syncStatus: 'NOT_APPLICABLE', orderingDepartmentId: 7, orderingDoctorName: 'BS Chỉ Định', patientClass: 'INPATIENT',
      room: null, bed: null, clinicalDiagnosis: 'Chẩn đoán lâm sàng giả', orderedAt: '2026-11-01T01:00:00Z',
    },
    patient: {
      id: 70, patientCode: 'BN-70', hisPatientId: null, fullName: 'Bệnh Nhân Giả', dateOfBirth: '1960-01-01',
      dobPrecision: 'YEAR', age: 66, ageApproximate: true, gender: 'M', socialInsuranceNo: 'XX-123',
      phone: null, address: null, healthCheckCode: null,
    },
    service: { id: 1, code: 'MR-SN', name: 'Chụp MRI sọ não', modality: 'MR', bodyPart: 'Sọ não' },
    device: null,
    department: null,
    reportSummary: over.summary === undefined ? null : over.summary
      ? { version: 1, status: 'DRAFT', ...over.summary }
      : null,
  } as unknown as WorklistRow
}

const fullReport = (author: AppUser): Report => ({
  id: 1, studyId: 50, version: 1, status: 'DRAFT', origin: 'MANUAL',
  technique: 'Kỹ thuật từ báo cáo', findings: 'Mô tả từ báo cáo', diagnosis: 'Chẩn đoán từ báo cáo',
  conclusion: 'Kết luận từ báo cáo', recommendation: 'Khuyến nghị từ báo cáo', createdBy: ref(author),
  createdAt: '2026-11-01T03:00:00Z', approvedBy: null, approvedAt: null,
} as Report)

function renderPanel(row: WorklistRow, user: AppUser, report: Report | null = null) {
  const handlers = {
    onClose: vi.fn(), onUpdate: vi.fn(), onUpdateFromHis: vi.fn(), onAddOrder: vi.fn(), onClinical: vi.fn(),
    onHistory: vi.fn(), onIngestImage: vi.fn(), onViewImage: vi.fn(), onReport: vi.fn(), onPrint: vi.fn(),
    onUploadImages: vi.fn(), onMarkReceived: vi.fn(), onCancelStudy: vi.fn(), onStartReading: vi.fn(),
    onAbandonReading: vi.fn(), onFinishReading: vi.fn(), onStartApproving: vi.fn(), onApproveStudy: vi.fn(),
    onReturnForRevision: vi.fn(), onReopenStudy: vi.fn(),
  }
  render(<PatientPanel row={row} user={user} report={report} {...handlers} />)
  return handlers
}

const btn = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
const maybeBtn = (name: string) => screen.queryByRole('button', { name }) as HTMLButtonElement | null
const field = (label: string) => document.querySelector(`[data-field="${label}"]`)!.textContent!.replace(label, '')

describe('PatientPanel', () => {
  afterEach(() => cleanup())

  it('hiển thị thông tin bệnh nhân, chỉ định và ảnh; thiếu dữ liệu thì hiện gạch', () => {
    renderPanel(makeRow('UNREAD'), RAD)
    expect(field('Họ tên')).toBe('Bệnh Nhân Giả')
    expect(field('Mã bệnh nhân')).toBe('BN-70')
    expect(field('Mã BHXH')).toBe('XX-123')
    expect(field('Địa chỉ')).toBe('—')
    expect(field('Mã phiếu')).toBe('PCD-60')
    expect(field('Khoa chỉ định')).toBe('—')
    expect(field('Máy chụp')).toBe('—')
    expect(field('Trạng thái ảnh')).toBe('Đã nạp ảnh vào hồ sơ')
    expect(field('Chẩn đoán')).toBe('Chẩn đoán lâm sàng giả')
    expect(field('Kỹ thuật')).toBe('—')
    expect(document.querySelector('[data-field="Tuổi"] [title]')!.getAttribute('title')).toBe('Xấp xỉ vì ngày sinh chỉ có năm hoặc tháng')
    expect(screen.getByText('Người thực hiện')).toBeTruthy()
  })

  it('báo cáo hiện hành được ưu tiên hơn tóm tắt của hàng', () => {
    renderPanel(makeRow('READING', { reading: RAD, summary: { technique: 'KT tóm tắt', conclusion: 'KL tóm tắt' } }), RAD, fullReport(RAD))
    expect(field('Kỹ thuật')).toBe('Kỹ thuật từ báo cáo')
    expect(field('Mô tả')).toBe('Mô tả từ báo cáo')
    expect(field('Chẩn đoán')).toBe('Chẩn đoán từ báo cáo')
    expect(field('Kết luận')).toBe('Kết luận từ báo cáo')
    expect(field('Khuyến nghị')).toBe('Khuyến nghị từ báo cáo')
    expect(screen.getAllByText('BS Đọc 1').length).toBeGreaterThanOrEqual(1)
  })

  it('nút đóng gọi onClose; các nút nhóm quyền gọi đúng callback khi được phép', () => {
    const h = renderPanel(makeRow('SCHEDULED'), KTV)
    fireEvent.click(screen.getByTitle('Đóng panel, trả lại chiều ngang cho danh sách'))
    fireEvent.click(btn('Cập nhật'))
    fireEvent.click(btn('Cập nhật từ HIS'))
    fireEvent.click(btn('Thêm chỉ định'))
    fireEvent.click(btn('Lâm sàng'))
    fireEvent.click(btn('Lịch sử khám'))
    fireEvent.click(btn('In'))
    expect(h.onClose).toHaveBeenCalled()
    expect(h.onUpdate).toHaveBeenCalled()
    expect(h.onUpdateFromHis).toHaveBeenCalled()
    expect(h.onAddOrder).toHaveBeenCalled()
    expect(h.onClinical).toHaveBeenCalled()
    expect(h.onHistory).toHaveBeenCalled()
    expect(h.onPrint).toHaveBeenCalled()
  })

  it('bác sĩ CĐHA: nút Cập nhật / Cập nhật từ HIS / Thêm chỉ định bị khóa kèm lý do vai trò', () => {
    renderPanel(makeRow('UNREAD'), RAD)
    expect(btn('Cập nhật').disabled).toBe(true)
    expect(btn('Cập nhật').title).toBe(deniedReason('patient.update'))
    expect(btn('Cập nhật từ HIS').disabled).toBe(true)
    expect(btn('Thêm chỉ định').disabled).toBe(true)
    expect(btn('Lâm sàng').disabled).toBe(false)
  })

  describe('ca SCHEDULED', () => {
    it('KTV, ca chưa có ảnh: Tải ảnh lên + Nạp ảnh chụp mở, Đánh dấu đã có ảnh khóa, Hủy ca mở', () => {
      const h = renderPanel(makeRow('SCHEDULED'), KTV)
      expect(btn('Tải ảnh lên').disabled).toBe(false)
      expect(btn('Tải ảnh lên').title).toBe('Đưa file DICOM của ca này vào PACS')
      expect(btn('Đánh dấu đã có ảnh').disabled).toBe(true)
      expect(btn('Đánh dấu đã có ảnh').title).toContain('chưa có ảnh trong PACS')
      expect(btn('Hủy ca').disabled).toBe(false)
      expect(maybeBtn('Xem ảnh chụp')).toBeNull()
      expect(field('Trạng thái ảnh')).toBe('Chưa nạp ảnh chụp')
      fireEvent.click(btn('Tải ảnh lên'))
      fireEvent.click(btn('Nạp ảnh chụp'))
      fireEvent.click(btn('Hủy ca'))
      expect(h.onUploadImages).toHaveBeenCalled()
      expect(h.onIngestImage).toHaveBeenCalled()
      expect(h.onCancelStudy).toHaveBeenCalled()
    })

    it('KTV, ca đã có ảnh: Đánh dấu đã có ảnh mở, Hủy ca khóa vì đã có ảnh, nút tải đổi thành "Tải thêm ảnh"', () => {
      const h = renderPanel(makeRow('SCHEDULED', { uid: '1.2.3' }), KTV)
      expect(btn('Tải thêm ảnh').title).toBe('Tải thêm ảnh/chuỗi vào study đã có trong PACS')
      expect(btn('Đánh dấu đã có ảnh').disabled).toBe(false)
      fireEvent.click(btn('Đánh dấu đã có ảnh'))
      expect(h.onMarkReceived).toHaveBeenCalled()
      expect(btn('Hủy ca').disabled).toBe(true)
      expect(btn('Hủy ca').title).toBe('Ca đã có ảnh trong PACS nên không hủy được')
    })

    it('ADMIN: không có nút tải ảnh / nạp ảnh (không phải nghiệp vụ T2) nhưng hủy được ca chưa có ảnh', () => {
      renderPanel(makeRow('SCHEDULED'), ADMIN)
      expect(maybeBtn('Tải ảnh lên')).toBeNull()
      expect(maybeBtn('Nạp ảnh chụp')).toBeNull()
      expect(maybeBtn('Đánh dấu đã có ảnh')).toBeNull()
      expect(btn('Hủy ca').disabled).toBe(false)
    })

    it('BS lâm sàng: không thấy nút nạp ảnh hay hủy ca', () => {
      renderPanel(makeRow('SCHEDULED'), CLINICIAN)
      expect(maybeBtn('Nạp ảnh chụp')).toBeNull()
      expect(maybeBtn('Hủy ca')).toBeNull()
    })
  })

  describe('luồng đọc', () => {
    it('mở RIS từ xa: ẩn nút nạp từ thư mục máy chủ, vẫn tải được ảnh từ máy người dùng', () => {
      neuroview.blocked = true
      try {
        renderPanel(makeRow('SCHEDULED'), KTV)
        expect(maybeBtn('Nạp ảnh chụp')).toBeNull()
        expect((btn('Tải ảnh lên') as HTMLButtonElement).disabled).toBe(false)
        cleanup()
        renderPanel(makeRow('UNREAD'), KTV)
        expect(maybeBtn('Nạp lại ảnh')).toBeNull()
        expect((btn('Tải thêm ảnh') as HTMLButtonElement).disabled).toBe(false)
      } finally {
        neuroview.blocked = false
      }
    })

    it('UNREAD + KTV: có Nạp lại ảnh, không có Mở ca để đọc; Xem ảnh chụp mở', () => {
      const h = renderPanel(makeRow('UNREAD'), KTV)
      fireEvent.click(btn('Nạp lại ảnh'))
      fireEvent.click(btn('Xem ảnh chụp'))
      fireEvent.click(btn('Báo cáo'))
      expect(h.onIngestImage).toHaveBeenCalled()
      expect(h.onViewImage).toHaveBeenCalled()
      expect(h.onReport).toHaveBeenCalled()
      expect(maybeBtn('Mở ca để đọc')).toBeNull()
    })

    it('UNREAD + BS CĐHA: Mở ca để đọc gọi T3', () => {
      const h = renderPanel(makeRow('UNREAD'), RAD)
      fireEvent.click(btn('Mở ca để đọc'))
      expect(h.onStartReading).toHaveBeenCalled()
      expect(maybeBtn('Nạp lại ảnh')).toBeNull()
    })

    it('ca chưa có ảnh (không phải SCHEDULED) thì Xem ảnh chụp khóa với lý do "Chưa có ảnh chụp"', () => {
      renderPanel(makeRow('UNREAD', { uid: null }), RAD)
      expect(btn('Xem ảnh chụp').disabled).toBe(true)
      expect(btn('Xem ảnh chụp').title).toBe('Chưa có ảnh chụp')
    })

    it('READING do chính mình giữ, báo cáo đủ kỹ thuật + kết luận: Chốt đọc và Bỏ dở đều mở', () => {
      const h = renderPanel(makeRow('READING', { reading: RAD }), RAD, fullReport(RAD))
      expect(btn('Chốt đọc').disabled).toBe(false)
      expect(btn('Bỏ dở').disabled).toBe(false)
      fireEvent.click(btn('Chốt đọc'))
      fireEvent.click(btn('Bỏ dở'))
      expect(h.onFinishReading).toHaveBeenCalled()
      expect(h.onAbandonReading).toHaveBeenCalled()
      expect(document.querySelector('[data-field="Đang đọc"] [title]')!.getAttribute('title')).toBe('BS Đọc 1')
    })

    it('READING do chính mình giữ nhưng thiếu kết luận: Chốt đọc khóa kèm hướng dẫn', () => {
      renderPanel(makeRow('READING', { reading: RAD, summary: { technique: 'KT', conclusion: '  ' } }), RAD)
      expect(btn('Chốt đọc').disabled).toBe(true)
      expect(btn('Chốt đọc').title).toBe('Cần nhập Kỹ thuật và Kết luận trong mục Báo cáo trước khi chốt đọc')
    })

    it('READING do đồng nghiệp giữ: Chốt đọc / Bỏ dở khóa, panel nói rõ ai đang đọc', () => {
      renderPanel(makeRow('READING', { reading: RAD2 }), RAD, fullReport(RAD2))
      expect(btn('Chốt đọc').disabled).toBe(true)
      expect(btn('Chốt đọc').title).toBe('Ca đang do BS Đọc 2 đọc — chỉ người đang giữ ca mới chốt đọc được')
      expect(btn('Bỏ dở').title).toBe('Ca đang do BS Đọc 2 đọc — chỉ người đang giữ ca mới bỏ dở được')
      expect(field('Đang đọc')).toBe('BS Đọc 2')
      expect(document.querySelector('[data-field="Đang đọc"] [title]')!.getAttribute('title'))
        .toBe('Chỉ người đang giữ ca mới chốt đọc hoặc bỏ dở được')
    })

    it('READING + ADMIN: chỉ có nút Giải phóng khóa (study.release)', () => {
      const h = renderPanel(makeRow('READING', { reading: RAD }), ADMIN)
      expect(maybeBtn('Chốt đọc')).toBeNull()
      fireEvent.click(btn('Giải phóng khóa'))
      expect(h.onAbandonReading).toHaveBeenCalled()
    })
  })

  describe('luồng duyệt', () => {
    it('READ + BS duyệt khác người đọc: Mở ca để duyệt mở và gọi T6', () => {
      const h = renderPanel(makeRow('READ', { reading: RAD }), APPROVER, fullReport(RAD))
      expect(btn('Mở ca để duyệt').disabled).toBe(false)
      fireEvent.click(btn('Mở ca để duyệt'))
      expect(h.onStartApproving).toHaveBeenCalled()
    })

    it('READ + BS duyệt chính là người viết báo cáo: Mở ca để duyệt khóa', () => {
      renderPanel(makeRow('READ', { reading: RAD }), APPROVER, fullReport(APPROVER))
      expect(btn('Mở ca để duyệt').disabled).toBe(true)
      expect(btn('Mở ca để duyệt').title).toBe('Bạn là người đọc ca này — người duyệt phải khác người đọc')
    })

    it('APPROVING do chính mình mở duyệt: Duyệt + Trả lại để sửa mở', () => {
      const h = renderPanel(makeRow('APPROVING', { reading: RAD, approving: APPROVER }), APPROVER, fullReport(RAD))
      fireEvent.click(btn('Duyệt'))
      fireEvent.click(btn('Trả lại để sửa'))
      expect(h.onApproveStudy).toHaveBeenCalled()
      expect(h.onReturnForRevision).toHaveBeenCalled()
      expect(field('Đã đọc')).toBe('BS Đọc 1')
      expect(field('Đang duyệt')).toBe('BS Duyệt 1')
    })

    it('APPROVING do đồng nghiệp mở duyệt: Duyệt / Trả lại khóa với tên người đang duyệt', () => {
      renderPanel(makeRow('APPROVING', { reading: RAD, approving: APPROVER2 }), APPROVER, fullReport(RAD))
      expect(btn('Duyệt').disabled).toBe(true)
      expect(btn('Duyệt').title).toBe('BS Duyệt 2 đang mở duyệt ca này — chỉ người đã mở duyệt mới duyệt được')
      expect(btn('Trả lại để sửa').disabled).toBe(true)
      expect(document.querySelector('[data-field="Đang duyệt"] [title]')!.getAttribute('title'))
        .toBe('Chỉ người đã mở duyệt mới duyệt hoặc trả lại được')
    })

    it('APPROVED + BS duyệt: Mở lại ca gọi T9; KTV thấy nút Tải thêm ảnh bị khóa', () => {
      const h = renderPanel(makeRow('APPROVED'), APPROVER)
      fireEvent.click(btn('Mở lại ca'))
      expect(h.onReopenStudy).toHaveBeenCalled()
      cleanup()
      renderPanel(makeRow('APPROVED'), KTV)
      expect(btn('Tải thêm ảnh').disabled).toBe(true)
      expect(btn('Tải thêm ảnh').title).toBe('Ca đã duyệt xong — mở lại ca (T9) trước khi bổ sung ảnh')
      expect(maybeBtn('Mở lại ca')).toBeNull()
    })

    it('CANCELLED + KTV: nút tải ảnh khóa vì ca đã hủy', () => {
      renderPanel(makeRow('CANCELLED', { uid: null }), KTV)
      expect(btn('Tải ảnh lên').disabled).toBe(true)
      expect(btn('Tải ảnh lên').title).toBe('Ca chụp đã hủy nên không nhận thêm ảnh')
    })
  })
})
