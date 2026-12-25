import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppUser, TimelineEncounter, TimelineStudy } from '@/shared/lib/types'
import { CLINICAL_RESTRICTED_MESSAGE } from '../lib/timeline'
import { EncounterCard } from './EncounterCard'

/* Dựng HTML tĩnh của thẻ lần khám — kiểm các câu/trạng thái người dùng nhìn thấy, không cần trình duyệt. */

const user = (role: AppUser['roles'][number]): AppUser => ({
  id: 1, username: 'u', fullName: 'U', email: '', departmentId: null, roles: [role],
})

const study = (over: Partial<TimelineStudy> = {}): TimelineStudy => ({
  studyId: 1, accessionNumber: 'ACC1', modality: 'US', serviceName: 'Siêu âm ổ bụng', status: 'APPROVED',
  hasImage: null, scheduledAt: '2026-09-18T03:10:00', completedAt: '2026-09-18T03:40:00',
  report: {
    version: 1, status: 'APPROVED', technique: 'Kỹ thuật A', findings: 'Mô tả B', diagnosis: null,
    conclusion: 'Sỏi túi mật', recommendation: null, createdAt: '2026-09-18T04:30:00', approvedAt: '2026-09-18T05:10:00',
  },
  ...over,
})

const encounter = (over: Partial<TimelineEncounter> = {}): TimelineEncounter => ({
  orderId: 34, orderCode: 'PH34', visitCode: 'VV34', orderedAt: '2026-09-18T02:30:00', patientClass: 'OUTPATIENT',
  orderingDepartmentName: 'Ngoại tổng hợp', orderingDoctorName: 'BS. A', clinicalDiagnosis: 'Đau hạ sườn phải',
  room: null, bed: null, studies: [study()], clinical: null, clinicalRestricted: false, ...over,
})

const html = (e: TimelineEncounter, opts: { current?: boolean; role?: AppUser['roles'][number] } = {}) =>
  renderToStaticMarkup(
    <EncounterCard encounter={e} current={opts.current ?? false} user={user(opts.role ?? 'RADIOLOGIST')} onViewImage={() => {}} />,
  )

describe('EncounterCard', () => {
  it('hiện loại khám, khoa, bác sĩ, chẩn đoán, ca chụp và kết luận báo cáo', () => {
    const out = html(encounter())
    expect(out).toContain('NGOẠI TRÚ')
    expect(out).toContain('Ngoại tổng hợp')
    expect(out).toContain('BS. A')
    expect(out).toContain('Đau hạ sườn phải')
    expect(out).toContain('Siêu âm ổ bụng')
    expect(out).toContain('Duyệt xong')
    expect(out).toContain('Sỏi túi mật')
    expect(out).toContain('Xem chi tiết báo cáo') // có kỹ thuật/mô tả để mở rộng
    expect(out).not.toContain('Kỹ thuật A') // thu gọn mặc định
    expect(out).not.toContain('ĐANG XEM')
  })

  it('lần khám đang xem được đánh dấu', () => {
    const out = html(encounter(), { current: true })
    expect(out).toContain('ĐANG XEM')
    expect(out).toContain('aria-current="true"')
  })

  it('nội trú hiện buồng/giường', () => {
    const out = html(encounter({ patientClass: 'INPATIENT', room: '204', bed: '204.1' }))
    expect(out).toContain('NỘI TRÚ')
    expect(out).toContain('Buồng 204 · Giường 204.1')
  })

  it('D34: bị hạn chế thì hiện đúng câu thông báo, không phải lỗi', () => {
    const out = html(encounter({ clinicalRestricted: true }), { role: 'CLINICIAN' })
    expect(out).toContain(CLINICAL_RESTRICTED_MESSAGE)
    expect(out).not.toContain('role="alert"')
    expect(out).not.toContain('chưa có dữ liệu lâm sàng')
  })

  it('chưa có snapshot (không hạn chế) thì báo chưa có dữ liệu lâm sàng', () => {
    const out = html(encounter())
    expect(out).toContain('Chỉ định này chưa có dữ liệu lâm sàng.')
    expect(out).not.toContain(CLINICAL_RESTRICTED_MESSAGE)
  })

  it('có lâm sàng: hiện phiên bản, nguồn, người cập nhật và tóm tắt số mục', () => {
    const out = html(encounter({
      clinical: {
        versionNo: 3, source: 'MANUAL', updatedAt: '2026-10-01T01:00:00', updatedBy: 'bslamsang',
        payload: { overview: { 'Lý do khám': 'Đau' }, labs: [{ stt: 1, ten: 'CRP', trang_thai: 'Tăng' }], drugs: [], surgery: [] },
      },
    }))
    expect(out).toContain('Phiên bản 3')
    expect(out).toContain('Nhập tay trong RIS')
    expect(out).toContain('bslamsang')
    expect(out).toContain('Tổng quan 1 mục · Xét nghiệm 1 · Thuốc/vật tư 0 · Phẫu thuật 0')
    expect(out).toContain('Xem thông tin lâm sàng')
  })

  it('ca chưa có ảnh: nút "Xem ảnh" khóa; chưa có báo cáo thì nói rõ', () => {
    const out = html(encounter({ studies: [study({ status: 'SCHEDULED', report: null, completedAt: null })] }))
    expect(out).toContain('disabled=""')
    expect(out).toContain('title="Ca chưa có ảnh trong PACS"')
    expect(out).toContain('Chưa có báo cáo.')
  })

  it('ca đã chụp nhưng PACS không có ảnh (has_image=false): nút khóa kèm lý do riêng', () => {
    const out = html(encounter({ studies: [study({ status: 'APPROVED', hasImage: false })] }))
    expect(out).toContain('disabled=""')
    expect(out).toContain('title="Ca đã chụp nhưng PACS chưa có ảnh (dữ liệu mẫu)"')
  })

  it('has_image=true mở được dù trạng thái nào; null thì dựa vào trạng thái', () => {
    expect(html(encounter({ studies: [study({ hasImage: true })] }))).toContain('title="Xem ảnh trong OHIF"')
    expect(html(encounter({ studies: [study({ hasImage: null })] }))).toContain('title="Xem ảnh trong OHIF"')
  })

  it('ca đã có ảnh: nút "Xem ảnh" mở được với mọi vai trò (study.viewImage)', () => {
    for (const role of ['ADMIN', 'CLINICIAN', 'TECHNICIAN', 'RADIOLOGIST', 'APPROVER'] as const) {
      const out = html(encounter(), { role })
      expect(out).toContain('title="Xem ảnh trong OHIF"')
      expect(out).not.toContain('disabled=""')
    }
  })

  it('lần khám chưa có ca chụp', () => {
    expect(html(encounter({ studies: [] }))).toContain('Lần khám này chưa có ca chụp.')
  })
})

describe('EncounterCard (tương tác)', () => {
  afterEach(() => cleanup())

  const mount = (e: TimelineEncounter, onViewImage = vi.fn()) => {
    render(<EncounterCard encounter={e} current={false} user={user('RADIOLOGIST')} onViewImage={onViewImage} />)
    return onViewImage
  }

  it('mở rộng thông tin lâm sàng: hiện đủ 5 phần kể cả chẩn đoán chức năng và phẫu thuật', () => {
    mount(encounter({
      clinical: {
        versionNo: 1, source: 'SEED', updatedAt: null, updatedBy: null,
        payload: {
          overview: { 'Lý do khám': 'Đau hạ sườn' },
          labs: [{ stt: 1, ten: 'CRP 12 mg/L', trang_thai: 'Tăng' }],
          functional: [{ ten_dich_vu: 'Điện tim', ket_qua: 'Nhịp xoang' }],
          drugs: [{ ten: 'Omeprazol 20 mg', so_luong: 14, don_vi: 'viên' }],
          surgery: [{ ten: 'Cắt ruột thừa', ngay: '2024-05-02' }],
        },
      },
    }))
    expect(screen.getByText('· chưa chỉnh sửa trong RIS')).toBeTruthy()
    const toggle = screen.getByRole('button', { name: 'Xem thông tin lâm sàng' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Thu gọn' }).getAttribute('aria-expanded')).toBe('true')
    for (const t of ['Tổng quan khám', 'Xét nghiệm', 'Chẩn đoán chức năng', 'Đơn thuốc / vật tư', 'Phẫu thuật / thủ thuật']) {
      expect(screen.getAllByText(t).length).toBeGreaterThan(0)
    }
    expect(screen.getByText('Nhịp xoang')).toBeTruthy()
    expect(screen.getByText('02/05/2024')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Thu gọn' }))
    expect(screen.queryByText('Nhịp xoang')).toBeNull()
  })

  it('snapshot rỗng thì không có nút mở rộng', () => {
    mount(encounter({
      clinical: { versionNo: 1, source: 'HIS', updatedAt: null, updatedBy: null, payload: { overview: {}, labs: [], drugs: [], surgery: [] } },
    }))
    expect(screen.getByText('Chưa có nội dung lâm sàng.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Xem thông tin lâm sàng' })).toBeNull()
  })

  it('báo cáo chưa có kết luận thì nói rõ; bấm "Xem ảnh" gọi đúng ca', () => {
    const onViewImage = mount(encounter({
      studies: [study({ report: { ...study().report!, conclusion: '  ', approvedAt: null, status: 'DRAFT' } })],
    }))
    expect(screen.getByText('Chưa có kết luận')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Xem ảnh' }))
    expect(onViewImage).toHaveBeenCalledTimes(1)
  })
})
