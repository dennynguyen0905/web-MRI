import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { createImagingOrder } from '@/features/studies/api/studiesApi'
import { fetchStudy } from '@/features/worklist/api/worklistApi'
import type { WorklistRow } from '@/shared/lib/types'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import { fetchClinicalSnapshot, saveClinicalSnapshot } from '../api/clinicalApi'
import { ClinicalModal } from './ClinicalModal'

/*
 * Modal thông tin lâm sàng (IN-11, V15) dựng thật với mock server:
 * - Ca 5 thuộc chỉ định 4 do `bslamsang` chỉ định → CLINICIAN sửa được.
 * - Ca 2 thuộc chỉ định 1 của bác sĩ khác → nút "Sửa" vẫn mở nhưng backend trả 403 (D34).
 * - Ca 7 chưa có ảnh trong PACS → nút "Xem ảnh" ở tab 3 bị khóa.
 */

const T = { timeout: 3000 }

/** Tải hàng worklist sau khi đã đăng nhập; `newOrder` = tạo chỉ định mới (chưa có snapshot) rồi gắn vào hàng. */
function Harness({ studyId, newOrder, onClose }: { studyId: number; newOrder?: boolean | 'missing'; onClose: () => void }) {
  const [row, setRow] = useState<WorklistRow | null>(null)
  useEffect(() => {
    let alive = true
    void (async () => {
      const r = await fetchStudy(studyId)
      if (newOrder === 'missing') {
        // Chỉ định không có trên máy chủ: GET snapshot trả 404 như chỉ định chưa có dữ liệu.
        if (alive) setRow({ ...r, order: { ...r.order, id: 99999 } })
        return
      }
      if (newOrder) {
        const o = await createImagingOrder({
          patientId: 4, visitCode: null, orderingDepartmentId: 8, orderingDoctorName: 'BS. Lâm Sàng (demo)',
          patientClass: 'OUTPATIENT', room: null, bed: null, clinicalDiagnosis: 'Khám lại', orderedAt: null,
          studies: [{ serviceItemId: 6, deviceId: 4, scheduledAt: '2026-12-20T09:00:00' }],
        })
        if (alive) setRow({ ...r, order: { ...r.order, id: o.id } })
        return
      }
      if (alive) setRow(r)
    })()
    return () => { alive = false }
  }, [studyId, newOrder])
  return <ClinicalModal open row={row} onClose={onClose} />
}

function setup(studyId: number, username: SeedUsername = 'bslamsang', newOrder: boolean | 'missing' = false) {
  const onClose = vi.fn()
  renderWithProviders(<Harness studyId={studyId} newOrder={newOrder} onClose={onClose} />, { username })
  return { onClose }
}

const tabButton = (name: string) => screen.getByRole('button', { name })
const editButton = () => screen.getByRole('button', { name: 'Sửa' })
const saveButton = () => screen.getByRole('button', { name: 'Lưu phiên bản mới' })

describe('ClinicalModal: xem và sửa thông tin lâm sàng', () => {
  beforeEach(() => resetMockState())
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it('hiện thông tin bệnh nhân, nguồn dữ liệu mẫu và phiên bản 1', async () => {
    setup(5)
    expect(await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)).toBeTruthy()
    expect(screen.getByText('THÔNG TIN BỆNH NHÂN')).toBeTruthy()
    expect(screen.getAllByText('Đau hạ sườn phải, theo dõi sỏi túi mật').length).toBeGreaterThan(0)
    expect(screen.getByText('Dữ liệu mẫu')).toBeTruthy()
    expect(screen.getByText('Phiên bản 1')).toBeTruthy()
    expect(screen.getByText('· chưa chỉnh sửa trong RIS')).toBeTruthy()
    expect(screen.getByRole('dialog').getAttribute('aria-modal')).toBe('true')
  })

  it('sửa tab tổng quan: lưu thành phiên bản 2 và máy chủ nhận đúng nội dung', async () => {
    setup(5)
    await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)
    fireEvent.click(editButton())
    fireEvent.change(screen.getByLabelText('Nội dung mục 1'), { target: { value: 'Đau quặn hạ sườn phải' } })
    fireEvent.click(screen.getByRole('button', { name: 'Thêm mục' }))
    const rows = screen.getAllByLabelText(/^Tên mục \d+$/)
    const last = rows.length
    fireEvent.change(screen.getByLabelText(`Tên mục ${last}`), { target: { value: 'Ghi chú thêm' } })
    fireEvent.change(screen.getByLabelText(`Nội dung mục ${last}`), { target: { value: 'Hẹn tái khám 1 tuần' } })
    // Xóa mục "Dị ứng" (mục thứ 4)
    fireEvent.click(screen.getByRole('button', { name: 'Xóa mục 4' }))
    fireEvent.change(screen.getByLabelText('Ghi chú sửa'), { target: { value: 'Cập nhật sau khám lại' } })
    fireEvent.click(saveButton())

    expect(await screen.findByText('Đã lưu phiên bản mới của thông tin lâm sàng', {}, T)).toBeTruthy()
    expect(await screen.findByText('Phiên bản 2', {}, T)).toBeTruthy()
    expect(screen.getByText('Nhập tay trong RIS')).toBeTruthy()
    expect(screen.getByText(/bởi bslamsang/)).toBeTruthy()

    const saved = await fetchClinicalSnapshot(4)
    expect(saved.versionNo).toBe(2)
    expect(saved.overview['Lý do khám']).toBe('Đau quặn hạ sườn phải')
    expect(saved.overview['Ghi chú thêm']).toBe('Hẹn tái khám 1 tuần')
    expect(saved.overview['Dị ứng']).toBeUndefined()
  })

  it('tổng quan có tên mục trùng thì báo lỗi ngay, không gửi lên máy chủ', async () => {
    setup(5)
    await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)
    fireEvent.click(editButton())
    fireEvent.change(screen.getByLabelText('Tên mục 2'), { target: { value: 'Lý do khám' } })
    fireEvent.click(saveButton())
    expect((await screen.findByRole('alert')).textContent).toContain('bị trùng')
    expect((await fetchClinicalSnapshot(4)).versionNo).toBe(1)
  })

  it('bấm Hủy thì thoát chế độ sửa, nội dung đã gõ không được lưu', async () => {
    setup(5)
    await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)
    fireEvent.click(editButton())
    fireEvent.change(screen.getByLabelText('Nội dung mục 1'), { target: { value: 'Không lưu' } })
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(screen.queryByLabelText('Nội dung mục 1')).toBeNull()
    expect(screen.getByText('Đau bụng vùng hạ sườn phải')).toBeTruthy()
  })

  it('sửa tab xét nghiệm: thêm dòng, đổi trạng thái, xóa dòng', async () => {
    setup(5)
    await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)
    fireEvent.click(tabButton('KẾT QUẢ XÉT NGHIỆM'))
    expect(screen.getByText('AST: 31 U/L; ALT: 36 U/L')).toBeTruthy()
    fireEvent.click(editButton())
    fireEvent.click(screen.getByRole('button', { name: 'Xóa xét nghiệm 4' }))
    fireEvent.change(screen.getByLabelText('Trạng thái xét nghiệm 2'), { target: { value: 'Tăng' } })
    fireEvent.click(screen.getByRole('button', { name: 'Thêm xét nghiệm' }))
    fireEvent.change(screen.getByLabelText('Tên xét nghiệm 4'), { target: { value: 'CRP: 12 mg/L' } })
    fireEvent.change(screen.getByLabelText('Trạng thái xét nghiệm 4'), { target: { value: 'Chờ kết quả' } })
    fireEvent.click(saveButton())

    expect(await screen.findByText('Phiên bản 2', {}, T)).toBeTruthy()
    const saved = await fetchClinicalSnapshot(4)
    expect(saved.labs.map(l => [l.ten, l.trang_thai])).toEqual([
      ['Công thức máu: WBC 7,6 G/L; HGB 128 g/L; PLT 268 G/L', 'Bình thường'],
      ['AST: 31 U/L; ALT: 36 U/L', 'Tăng'],
      ['Bilirubin toàn phần: 14 µmol/L', 'Bình thường'],
      ['CRP: 12 mg/L', 'Chờ kết quả'],
    ])
    expect(screen.getByText('CRP: 12 mg/L')).toBeTruthy()
  })

  it('xét nghiệm thiếu tên mà có trạng thái khác mặc định thì báo lỗi', async () => {
    setup(5)
    await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)
    fireEvent.click(tabButton('KẾT QUẢ XÉT NGHIỆM'))
    fireEvent.click(editButton())
    fireEvent.change(screen.getByLabelText('Tên xét nghiệm 1'), { target: { value: '   ' } })
    fireEvent.change(screen.getByLabelText('Trạng thái xét nghiệm 1'), { target: { value: 'Giảm' } })
    fireEvent.click(saveButton())
    expect((await screen.findByRole('alert')).textContent).toContain('Xét nghiệm 1: thiếu tên.')
  })

  it('sửa tab đơn thuốc: số lượng sai thì báo lỗi, sửa lại thì lưu được', async () => {
    setup(5)
    await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)
    fireEvent.click(tabButton('ĐƠN THUỐC/VẬT TƯ TRONG PHIẾU KHÁM'))
    expect(screen.getByText('Drotaverin 40 mg')).toBeTruthy()
    fireEvent.click(editButton())
    fireEvent.click(screen.getByRole('button', { name: 'Thêm thuốc/vật tư' }))
    fireEvent.change(screen.getByLabelText('Tên thuốc 3'), { target: { value: 'Paracetamol 500 mg' } })
    fireEvent.change(screen.getByLabelText('Tên thuốc 3'), { target: { value: ' ' } })
    fireEvent.change(screen.getByLabelText('Số lượng 3'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('Đơn vị 3'), { target: { value: 'gói' } })
    fireEvent.click(saveButton())
    expect((await screen.findByRole('alert')).textContent).toContain('Dòng thuốc 3: thiếu tên.')

    fireEvent.change(screen.getByLabelText('Tên thuốc 3'), { target: { value: 'Paracetamol 500 mg' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xóa dòng thuốc 1' }))
    fireEvent.click(saveButton())
    expect(await screen.findByText('Phiên bản 2', {}, T)).toBeTruthy()
    const saved = await fetchClinicalSnapshot(4)
    expect(saved.drugs).toEqual([
      { ten: 'Omeprazol 20 mg', so_luong: 14, don_vi: 'viên' },
      { ten: 'Paracetamol 500 mg', so_luong: 10, don_vi: 'gói' },
    ])
  })

  it('sửa tab phẫu thuật: đang trống, thêm dòng có ngày và ghi chú, hiện ngày dd/mm/yyyy', async () => {
    setup(5)
    await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)
    fireEvent.click(tabButton('DỮ LIỆU PHẪU THUẬT THỦ THUẬT'))
    expect(screen.getByText('Chưa có dữ liệu phẫu thuật thủ thuật')).toBeTruthy()
    expect(screen.getByText('Bấm "Sửa" để nhập phẫu thuật thủ thuật.')).toBeTruthy()
    fireEvent.click(editButton())
    expect(screen.getByText('Chưa có dòng nào. Bấm "Thêm phẫu thuật/thủ thuật".')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Thêm phẫu thuật/thủ thuật' }))
    fireEvent.click(screen.getByRole('button', { name: 'Thêm phẫu thuật/thủ thuật' }))
    fireEvent.change(screen.getByLabelText('Tên phẫu thuật 1'), { target: { value: 'Cắt ruột thừa nội soi' } })
    fireEvent.change(screen.getByLabelText('Ngày thực hiện 1'), { target: { value: '2024-05-02' } })
    fireEvent.change(screen.getByLabelText('Ghi chú 1'), { target: { value: 'Không biến chứng' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xóa dòng 2' }))
    fireEvent.click(saveButton())

    expect(await screen.findByText('Cắt ruột thừa nội soi', {}, T)).toBeTruthy()
    expect(screen.getByText('02/05/2024')).toBeTruthy()
    expect(screen.getByText('Không biến chứng')).toBeTruthy()
    const saved = await fetchClinicalSnapshot(4)
    expect(saved.surgery).toEqual([{ ten: 'Cắt ruột thừa nội soi', ngay: '2024-05-02', ghi_chu: 'Không biến chứng' }])
  })

  it('tab chẩn đoán chức năng chỉ đọc; "Xem ảnh" gọi deep-link OHIF và mở tab mới', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    setup(5)
    await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)
    fireEvent.click(tabButton('KẾT QUẢ CHẨN ĐOÁN CHỨC NĂNG CHÍNH'))
    expect(screen.queryByRole('button', { name: 'Sửa' })).toBeNull()
    expect(screen.getByText('Chưa có kết luận')).toBeTruthy()
    const view = screen.getByRole('button', { name: 'Xem ảnh' }) as HTMLButtonElement
    expect(view.disabled).toBe(false)
    fireEvent.click(view)
    await waitFor(() => expect(open).toHaveBeenCalled(), T)
    expect(String(open.mock.calls[0][0])).toContain('1.2.826.0.1.3680043.8.498.10000005')
    // window.open trả null (bị chặn popup) → cảnh báo cho người dùng
    expect(await screen.findByText('Trình duyệt chặn cửa sổ xem ảnh', {}, T)).toBeTruthy()
  })

  it('ca chưa có ảnh trong PACS thì nút "Xem ảnh" bị khóa', async () => {
    setup(7)
    await screen.findByText('THÔNG TIN BỆNH NHÂN', {}, T)
    await screen.findByText('Phiên bản 1', {}, T)
    fireEvent.click(tabButton('KẾT QUẢ CHẨN ĐOÁN CHỨC NĂNG CHÍNH'))
    const view = screen.getByRole('button', { name: 'Xem ảnh' }) as HTMLButtonElement
    expect(view.disabled).toBe(true)
    expect(view.title).toBe('Ca chưa có ảnh trong PACS')
  })

  it('ca đã có kết luận báo cáo thì tab chẩn đoán chức năng hiện kết luận', async () => {
    setup(1, 'admin')
    await screen.findByText('Phiên bản 1', {}, T)
    fireEvent.click(tabButton('KẾT QUẢ CHẨN ĐOÁN CHỨC NĂNG CHÍNH'))
    expect(screen.queryByText('Chưa có kết luận')).toBeNull()
  })

  it('BS CĐHA không có quyền sửa: nút "Sửa" bị khóa và gợi ý nguồn dữ liệu', async () => {
    setup(5, 'bscdha')
    await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)
    const btn = editButton() as HTMLButtonElement
    expect(btn.disabled).toBe(true)
    expect(btn.title).toMatch(/Cần vai trò/)
    fireEvent.click(tabButton('DỮ LIỆU PHẪU THUẬT THỦ THUẬT'))
    expect(screen.getByText('Dữ liệu này do HIS đẩy sang hoặc bác sĩ lâm sàng nhập trong RIS.')).toBeTruthy()
  })

  it('CLINICIAN sửa chỉ định của bác sĩ khác: máy chủ trả 403, lỗi hiện dưới form', async () => {
    setup(2)
    await screen.findByText('Đau đầu đột ngột kèm buồn nôn', {}, T)
    fireEvent.click(editButton())
    fireEvent.click(saveButton())
    const alert = await screen.findByRole('alert', {}, T)
    expect(alert.textContent).toContain('không thuộc phạm vi của CLINICIAN')
    // Vẫn ở chế độ sửa để người dùng không mất nội dung
    expect(saveButton()).toBeTruthy()
  })

  it('người khác vừa lưu phiên bản mới (409) thì báo và tải lại bản mới nhất', async () => {
    setup(5)
    await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)
    fireEvent.click(editButton())
    // Một phiên khác ghi đè trước
    const current = await fetchClinicalSnapshot(4)
    await saveClinicalSnapshot(4, current, { overview: { 'Lý do khám': 'Bản của người khác' } }, 'Song song')
    fireEvent.click(saveButton())

    expect(await screen.findByText('Thông tin lâm sàng vừa được người khác sửa', {}, T)).toBeTruthy()
    expect(await screen.findByText('Bản của người khác', {}, T)).toBeTruthy()
    expect(screen.getByText('Phiên bản 2')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Lưu phiên bản mới' })).toBeNull()
  })

  it('lịch sử phiên bản: xem phiên bản cũ rồi khôi phục thành phiên bản mới', async () => {
    setup(5)
    await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)
    // Tạo phiên bản 2
    fireEvent.click(editButton())
    fireEvent.change(screen.getByLabelText('Nội dung mục 1'), { target: { value: 'Nội dung phiên bản hai' } })
    fireEvent.click(saveButton())
    await screen.findByText('Phiên bản 2', {}, T)

    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử phiên bản' }))
    expect(await screen.findByText('LỊCH SỬ PHIÊN BẢN', {}, T)).toBeTruthy()
    const items = await screen.findAllByRole('listitem', {}, T)
    expect(items).toHaveLength(2)
    expect(within(items[0]).getByText('HIỆN HÀNH')).toBeTruthy()
    expect(within(items[1]).getByText('— Bản gốc')).toBeTruthy()

    // Phiên bản hiện hành không có nút khôi phục
    fireEvent.click(within(items[0]).getByRole('button', { name: 'Xem' }))
    expect(await screen.findByText('TỔNG QUAN KHÁM', {}, T)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Khôi phục phiên bản này' })).toBeNull()
    fireEvent.click(within(items[0]).getByRole('button', { name: 'Ẩn' }))
    expect(screen.queryByText('TỔNG QUAN KHÁM')).toBeNull()

    fireEvent.click(within(items[1]).getByRole('button', { name: 'Xem' }))
    expect(await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)).toBeTruthy()
    expect(screen.getByText('XÉT NGHIỆM')).toBeTruthy()
    expect(screen.getByText('Drotaverin 40 mg')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Khôi phục phiên bản này' }))
    expect(screen.getByText(/Ghi nội dung này thành một phiên bản mới/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    fireEvent.click(screen.getByRole('button', { name: 'Khôi phục phiên bản này' }))
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận khôi phục' }))

    expect(await screen.findByText('Đã khôi phục phiên bản 1 thành phiên bản mới', {}, T)).toBeTruthy()
    await waitFor(async () => {
      const saved = await fetchClinicalSnapshot(4)
      expect(saved.versionNo).toBe(3)
      expect(saved.overview['Lý do khám']).toBe('Đau bụng vùng hạ sườn phải')
    }, T)
    expect(await screen.findByText('Phiên bản 3', {}, T)).toBeTruthy()
    expect(await screen.findByText('— Khôi phục phiên bản 1', {}, T)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Đóng lịch sử' }))
    expect(screen.queryByText('LỊCH SỬ PHIÊN BẢN')).toBeNull()
  })

  it('BS CĐHA xem lịch sử được nhưng không có nút khôi phục; nút "Ẩn lịch sử" đóng panel', async () => {
    setup(5, 'bscdha')
    await screen.findByText('Phiên bản 1', {}, T)
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử phiên bản' }))
    const items = await screen.findAllByRole('listitem', {}, T)
    // Phiên bản 1 là hiện hành nên dù sao cũng không khôi phục được; kiểm tra thêm là không có
    fireEvent.click(within(items[0]).getByRole('button', { name: 'Xem' }))
    await screen.findByText('TỔNG QUAN KHÁM', {}, T)
    expect(screen.queryByRole('button', { name: 'Khôi phục phiên bản này' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ẩn lịch sử' }))
    expect(screen.queryByText('LỊCH SỬ PHIÊN BẢN')).toBeNull()
  })

  it('chỉ định chưa có dữ liệu lâm sàng: nhập mới, hủy, rồi lưu thành phiên bản 1', async () => {
    setup(5, 'bslamsang', true)
    expect(await screen.findByText('Chỉ định này chưa có dữ liệu lâm sàng', {}, T)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Nhập thông tin lâm sàng' }))
    expect(screen.getByText(/Bạn đang nhập mới/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(screen.getByRole('button', { name: 'Nhập thông tin lâm sàng' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Nhập thông tin lâm sàng' }))
    fireEvent.change(screen.getByLabelText('Tên mục 1'), { target: { value: 'Lý do khám' } })
    fireEvent.change(screen.getByLabelText('Nội dung mục 1'), { target: { value: 'Tái khám định kỳ' } })
    fireEvent.click(saveButton())
    expect(await screen.findByText('Phiên bản 1', {}, T)).toBeTruthy()
    expect(screen.getByText('Tái khám định kỳ').tagName).not.toBe('TEXTAREA')
    expect(screen.getByText('Nhập tay trong RIS')).toBeTruthy()
  })

  it('chỉ định chưa có dữ liệu: đang ở tab chỉ đọc mà bấm nhập thì chỉ hiện bản trống, chưa mở trình sửa', async () => {
    setup(5, 'bslamsang', true)
    await screen.findByText('Chỉ định này chưa có dữ liệu lâm sàng', {}, T)
    fireEvent.click(tabButton('KẾT QUẢ CHẨN ĐOÁN CHỨC NĂNG CHÍNH'))
    fireEvent.click(screen.getByRole('button', { name: 'Nhập thông tin lâm sàng' }))
    expect(screen.getByText(/Bạn đang nhập mới/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Lưu phiên bản mới' })).toBeNull()
    // Sang tab tổng quan thì có nút "Sửa" cho bản trống
    fireEvent.click(tabButton('KẾT QUẢ TỔNG QUAN KHÁM'))
    expect(screen.getByText('Chưa có dữ liệu tổng quan khám')).toBeTruthy()
    expect((editButton() as HTMLButtonElement).disabled).toBe(false)
  })

  it('chỉ định chưa có dữ liệu: BS CĐHA chỉ thấy thông báo, không có nút nhập', async () => {
    setup(5, 'bscdha', 'missing')
    expect(await screen.findByText('Chỉ định này chưa có dữ liệu lâm sàng', {}, T)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Nhập thông tin lâm sàng' })).toBeNull()
  })

  it('đổi tab khi đang sửa thì bỏ chế độ sửa', async () => {
    setup(5)
    await screen.findByText('Đau bụng vùng hạ sườn phải', {}, T)
    fireEvent.click(editButton())
    expect(saveButton()).toBeTruthy()
    fireEvent.click(tabButton('KẾT QUẢ XÉT NGHIỆM'))
    expect(screen.queryByRole('button', { name: 'Lưu phiên bản mới' })).toBeNull()
    fireEvent.click(tabButton('KẾT QUẢ TỔNG QUAN KHÁM'))
    expect(screen.getByText('Đau bụng vùng hạ sườn phải')).toBeTruthy()
  })

  it('đóng bằng nút X, phím Esc và bấm ra nền tối', async () => {
    const { onClose } = setup(5)
    await screen.findByText('Phiên bản 1', {}, T)
    fireEvent.click(screen.getByRole('button', { name: 'Đóng hộp thoại' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.mouseDown(screen.getByRole('presentation'))
    // Bấm bên trong hộp thoại thì không đóng
    fireEvent.mouseDown(screen.getByRole('dialog'))
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('bẫy focus: Tab ở phần tử cuối quay về đầu, Shift+Tab ở đầu sang cuối', async () => {
    setup(5)
    await screen.findByText('Phiên bản 1', {}, T)
    const dialog = screen.getByRole('dialog')
    const focusable = dialog.querySelectorAll<HTMLElement>('button:not([disabled])')
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    last.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(first)
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last)
    // Focus ra ngoài hộp thoại thì kéo về phần tử đầu
    ;(document.activeElement as HTMLElement).blur()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(first)
    // Phím khác Tab không làm gì
    fireEvent.keyDown(document, { key: 'a' })
    expect(document.activeElement).toBe(first)
  })
})
