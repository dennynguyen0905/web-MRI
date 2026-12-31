import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCurrentUser } from '@/features/auth/hooks/useAuth'
import { fetchStudy } from '@/features/worklist/api/worklistApi'
import { api } from '@/shared/api/client'
import { ApiError, type HttpRequest } from '@/shared/api/http'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { WorklistRow } from '@/shared/lib/types'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import { UpdateStudyModal } from './UpdateStudyModal'

/*
 * "Cập nhật ca chụp" (IN-04): bảng so sánh hiện tại ↔ cập nhật, chỉ gửi trường đã đổi tới đúng
 * endpoint (`PATCH /patients`, `/imaging-orders`, `/studies`), khóa trường theo vai trò (D24) và
 * chọn buồng/giường từ danh mục khoa chỉ định (`doc/17`).
 */

const STUDY_OUTPATIENT = 7   // chỉ định 6, bệnh nhân 5, ngoại trú, máy 1
const STUDY_INPATIENT = 4    // chỉ định 3, bệnh nhân 3, nội trú buồng 202 giường 202.1, khoa 7

async function loadRow(id: number): Promise<WorklistRow> {
  await api.request({ method: 'POST', path: '/auth/login', body: { username: 'admin', password: DEMO_PASSWORD } })
  return fetchStudy(id)
}

function Harness({ row, open, onClose, onSaved }: {
  row: WorklistRow | null; open: boolean; onClose: () => void; onSaved: () => void
}) {
  const user = useCurrentUser()
  return <UpdateStudyModal open={open} onClose={onClose} row={row} user={user} onSaved={onSaved} />
}

async function renderModal(username: SeedUsername, row: WorklistRow | null, open = true) {
  const onClose = vi.fn()
  const onSaved = vi.fn()
  renderWithProviders(<Harness row={row} open={open} onClose={onClose} onSaved={onSaved} />, { username })
  if (open && row) {
    await screen.findByText('Cập nhật ca chụp', {}, { timeout: 3000 })
    // Chờ danh mục máy chụp tải xong (ô "Máy chụp" có lựa chọn).
    await waitFor(() => expect((field('Máy chụp') as HTMLSelectElement).options.length).toBeGreaterThan(1), { timeout: 3000 })
  }
  return { onClose, onSaved }
}

/** Ô nhập của một trường trong bảng chính (cột "Thông tin cập nhật"). */
function field(label: string): HTMLInputElement | HTMLSelectElement {
  const table = document.querySelector('[role="dialog"] table')!
  const td = [...table.querySelectorAll('tbody td')].find(c => c.childNodes[0]?.textContent === label)
  if (!td) throw new Error(`Không thấy trường ${label}`)
  return td.closest('tr')!.querySelector('input, select') as HTMLInputElement | HTMLSelectElement
}

const saveButton = () => screen.getByRole('button', { name: /^(Lưu|Đang lưu…)$/ }) as HTMLButtonElement

/** Cho mọi request đi qua mock như thường, trừ request khớp `match` thì ném `error`. */
function failRequest(match: (req: HttpRequest) => boolean, error: unknown) {
  const original = api.request.bind(api)
  return vi.spyOn(api, 'request').mockImplementation(((req: HttpRequest) => {
    if (match(req)) return Promise.reject(error)
    return original(req)
  }) as typeof api.request)
}

describe('UpdateStudyModal', () => {
  beforeEach(() => resetMockState())
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('đóng hoặc không có ca thì không hiển thị', async () => {
    const row = await loadRow(STUDY_OUTPATIENT)
    await renderModal('ktv', row, false)
    await renderModal('ktv', null, true)
    await new Promise(r => setTimeout(r, 300))
    expect(screen.queryByText('Cập nhật ca chụp')).toBeNull()
  })

  it('KTV: sửa được trường định danh (trừ mã bệnh nhân), không chọn được buồng/giường', async () => {
    const row = await loadRow(STUDY_OUTPATIENT)
    await renderModal('ktv', row)
    expect(field('Họ tên').disabled).toBe(false)
    expect(field('Mã BHXH').disabled).toBe(false)
    expect(field('StudyInstanceUID').disabled).toBe(false)
    expect(field('Mã bệnh nhân').disabled).toBe(true)
    expect(field('Mã bệnh nhân').title).toBe('Mã bệnh nhân là khóa đối chiếu, không đổi được sau khi tạo')
    expect(field('Buồng').disabled).toBe(true)
    expect(field('Giường').disabled).toBe(true)
    expect(field('Máy chụp').title).toContain('PATCH /studies/{id}')
    expect(screen.getByText('Chưa có thay đổi nào')).toBeTruthy()
    expect(saveButton().disabled).toBe(true)
    expect(screen.getByText(new RegExp(`Mã hồ sơ ${row.study.accessionNumber}`))).toBeTruthy()
  })

  it('KTV đổi họ tên và giới tính: bảng so sánh liệt kê đúng, lưu gọi PATCH /patients rồi đóng', async () => {
    const row = await loadRow(STUDY_OUTPATIENT)   // bệnh nhân 5: Nam
    const { onClose, onSaved } = await renderModal('ktv', row)
    fireEvent.change(field('Họ tên'), { target: { value: 'Tên Đã Sửa' } })
    fireEvent.change(field('Giới tính'), { target: { value: 'F' } })
    expect(screen.getByText('2 trường đã đổi')).toBeTruthy()
    expect(screen.getByText('Những thay đổi sẽ lưu (2)')).toBeTruthy()
    expect(screen.getByText('Tên Đã Sửa')).toBeTruthy()
    expect(screen.getAllByText('Nữ').length).toBeGreaterThan(0)

    fireEvent.click(saveButton())
    expect(await screen.findByText('Đã cập nhật thông tin', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText(/Đã đổi: Họ tên, Giới tính/)).toBeTruthy()
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
    const patient = mockDbForTests.patients.find(p => p.id === row.patient.id)!
    expect(patient.full_name).toBe('Tên Đã Sửa')
    expect(patient.gender).toBe('F')
  })

  it('ô Giới tính chỉ có Nam / Nữ (2026-12-23); hồ sơ cũ mang "Khác" vẫn hiện đúng nhãn ở cột hiện tại', async () => {
    mockDbForTests.patients.find(p => p.id === 5)!.gender = 'O'
    const row = await loadRow(STUDY_OUTPATIENT)
    await renderModal('ktv', row)
    const select = field('Giới tính') as HTMLSelectElement
    const offered = Array.from(select.options).filter(o => o.value !== '').map(o => [o.value, o.text])
    expect(offered).toEqual([['M', 'Nam'], ['F', 'Nữ']])
    // Cột "Thông tin hiện tại" vẫn đọc được giá trị cũ.
    const tr = select.closest('tr')!
    expect(tr.textContent).toContain('Khác')
  })

  it('xóa trắng Mã BHXH thì chặn lưu, báo lý do, không gọi PATCH /patients', async () => {
    const row = await loadRow(STUDY_INPATIENT)   // bệnh nhân 3 đã có Mã BHXH
    const before = mockDbForTests.patients.find(p => p.id === row.patient.id)!.social_insurance_no
    expect(before).toBeTruthy()
    const { onSaved, onClose } = await renderModal('ktv', row)
    const spy = vi.spyOn(api, 'request')
    fireEvent.change(field('Mã BHXH'), { target: { value: '   ' } })
    expect(saveButton().disabled).toBe(false)
    fireEvent.click(saveButton())
    expect((await screen.findAllByText('Mã BHXH không được để trống.', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
    expect(spy.mock.calls.some(([req]) => req.method === 'PATCH' && req.path.startsWith('/patients/'))).toBe(false)
    expect(onSaved).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(mockDbForTests.patients.find(p => p.id === row.patient.id)!.social_insurance_no).toBe(before)
  })

  it('xóa trắng họ tên thì chặn lưu, báo lý do', async () => {
    const row = await loadRow(STUDY_OUTPATIENT)
    const { onSaved } = await renderModal('ktv', row)
    fireEvent.change(field('Họ tên'), { target: { value: '' } })
    fireEvent.click(saveButton())
    expect((await screen.findAllByText('Họ tên không được để trống.', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('KTV đặt StudyInstanceUID và đổi máy chụp: lưu qua PATCH /studies, trường bệnh nhân không đổi', async () => {
    const row = await loadRow(STUDY_OUTPATIENT)
    const { onSaved } = await renderModal('ktv', row)
    const uid = '1.2.826.0.1.3680043.10.1338.321.1'
    fireEvent.change(field('StudyInstanceUID'), { target: { value: uid } })
    fireEvent.change(field('Máy chụp'), { target: { value: '2' } })
    expect(screen.getAllByText('Máy CT 64 dãy 01').length).toBeGreaterThan(0)
    fireEvent.click(saveButton())
    await waitFor(() => expect(onSaved).toHaveBeenCalled(), { timeout: 3000 })
    const study = mockDbForTests.studies.find(s => s.id === STUDY_OUTPATIENT)!
    expect(study.study_instance_uid).toBe(uid)
    expect(study.device_id).toBe(2)
  })

  it('PATCH /studies trả 404 (backend chưa cài) thì báo đã lưu một phần, giữ hộp thoại mở', async () => {
    const row = await loadRow(STUDY_OUTPATIENT)
    const { onSaved, onClose } = await renderModal('ktv', row)
    failRequest(r => r.method === 'PATCH' && r.path.startsWith('/studies/'), new ApiError(404, 'HTTP_404', 'Not Found'))
    fireEvent.change(field('Điện thoại'), { target: { value: '0912345678' } })
    fireEvent.change(field('Máy chụp'), { target: { value: '3' } })
    fireEvent.click(saveButton())
    expect(await screen.findByText(/Đã lưu thông tin bệnh nhân và chỉ định\. Chưa lưu được Máy chụp/, {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText('Đã lưu một phần')).toBeTruthy()
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
    expect(mockDbForTests.patients.find(p => p.id === row.patient.id)!.phone).toBe('0912345678')
  })

  it('PATCH /studies lỗi khác 404/405 thì báo lỗi, không gọi onSaved', async () => {
    const row = await loadRow(STUDY_OUTPATIENT)
    const { onSaved } = await renderModal('ktv', row)
    failRequest(r => r.method === 'PATCH' && r.path.startsWith('/studies/'), new ApiError(500, 'INTERNAL', 'Lỗi máy chủ thử'))
    fireEvent.change(field('Máy chụp'), { target: { value: '3' } })
    fireEvent.click(saveButton())
    expect((await screen.findAllByText('Lỗi máy chủ thử', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
    expect(screen.getByText('Không lưu được thay đổi')).toBeTruthy()
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('lỗi mạng (không phải ApiError) thì hiện thông điệp chung', async () => {
    const row = await loadRow(STUDY_OUTPATIENT)
    await renderModal('ktv', row)
    failRequest(r => r.method === 'PATCH', new TypeError('Failed to fetch'))
    fireEvent.change(field('Địa chỉ'), { target: { value: 'Địa chỉ mới' } })
    fireEvent.click(saveButton())
    expect((await screen.findAllByText('Không gọi được máy chủ, thử lại.', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
  })

  it('Bác sĩ lâm sàng: trường định danh bị khóa kèm lý do; sửa chỉ định và lưu qua PATCH /imaging-orders', async () => {
    const row = await loadRow(STUDY_OUTPATIENT)
    const { onSaved } = await renderModal('bslamsang', row)
    expect(field('Họ tên').disabled).toBe(true)
    expect(field('Họ tên').title).toBe('Chỉ KTV hoặc Admin được sửa trường này')
    expect(field('StudyInstanceUID').disabled).toBe(true)
    expect(field('Buồng').title).toBe('Chỉ bệnh nhân nội trú mới có buồng/giường')

    fireEvent.change(field('Chẩn đoán ban đầu'), { target: { value: 'Chẩn đoán sửa' } })
    fireEvent.change(field('Mã LSVV'), { target: { value: '' } })
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
    fireEvent.click(saveButton())
    await waitFor(() => expect(onSaved).toHaveBeenCalled(), { timeout: 3000 })
    const page = await api.request<{ items: { id: number; clinical_diagnosis: string; visit_code: string | null }[] }>({
      method: 'GET', path: '/imaging-orders', query: { order_code: row.order.orderCode },
    })
    const order = page.items.find(o => o.id === row.order.id)!
    expect(order.clinical_diagnosis).toBe('Chẩn đoán sửa')
  })

  it('Bác sĩ lâm sàng chỉ đổi được bác sĩ chỉ định trên ca của mình; KTV đổi được mọi ca (D34)', async () => {
    const row = await loadRow(STUDY_OUTPATIENT)
    const cuaMinh = { ...row, order: { ...row.order, orderingDoctorName: 'BS. Lâm Sàng (demo)' } }

    await renderModal('bslamsang', { ...row, order: { ...row.order, orderingDoctorName: 'BS. Người Khác' } })
    expect(field('Bác sĩ chỉ định').disabled).toBe(true)
    expect(field('Bác sĩ chỉ định').title).toMatch(/bác sĩ đang đứng tên hoặc kỹ thuật viên/)
    cleanup()

    await renderModal('bslamsang', cuaMinh)
    expect(field('Bác sĩ chỉ định').disabled).toBe(false)
    cleanup()

    await renderModal('ktv', row)
    expect(field('Bác sĩ chỉ định').disabled).toBe(false)
  })

  it('BS CĐHA không có quyền sửa: chỉ xem, mọi ô khóa, nút Lưu khóa kèm lý do', async () => {
    const row = await loadRow(STUDY_OUTPATIENT)
    await renderModal('bscdha', row)
    expect(screen.getByText(/Bạn chỉ xem được màn này\./)).toBeTruthy()
    expect(field('Điện thoại').disabled).toBe(true)
    expect(field('Điện thoại').title.length).toBeGreaterThan(0)
    expect(saveButton().disabled).toBe(true)
    expect(saveButton().title.length).toBeGreaterThan(0)
  })

  it('nội trú: đổi buồng thì bỏ giường và bắt chọn lại giường trước khi lưu; chọn giường rồi lưu được', async () => {
    const row = await loadRow(STUDY_INPATIENT)
    const { onSaved } = await renderModal('bslamsang', row)
    const room = field('Buồng') as HTMLSelectElement
    await waitFor(() => expect(room.disabled).toBe(false), { timeout: 3000 })
    await waitFor(() => expect([...room.options].map(o => o.value)).toContain('203'), { timeout: 3000 })
    expect(room.value).toBe('202')
    expect(field('Giường').value).toBe('202.1')

    fireEvent.change(room, { target: { value: '203' } })
    expect(field('Giường').value).toBe('')
    fireEvent.click(saveButton())
    expect((await screen.findAllByText('Đã đổi buồng nên phải chọn giường trong buồng mới.')).length).toBeGreaterThan(0)
    expect(screen.getByText('Chưa lưu được')).toBeTruthy()
    expect(onSaved).not.toHaveBeenCalled()

    const bed = field('Giường') as HTMLSelectElement
    await waitFor(() => expect([...bed.options].map(o => o.value)).toContain('203.2'), { timeout: 3000 })
    fireEvent.change(bed, { target: { value: '203.2' } })
    fireEvent.click(saveButton())
    await waitFor(() => expect(onSaved).toHaveBeenCalled(), { timeout: 3000 })
    const active = mockDbForTests.bedAssignments.filter(a => a.patient_id === row.patient.id && !a.released_at)
    expect(active.map(a => a.bed_code)).toEqual(['203.2'])
  })

  it('nội trú → ngoại trú xóa buồng/giường; quay lại nội trú khôi phục vị trí ban đầu', async () => {
    const row = await loadRow(STUDY_INPATIENT)
    await renderModal('bslamsang', row)
    fireEvent.change(field('Loại bệnh nhân'), { target: { value: 'OUTPATIENT' } })
    expect(field('Buồng').value).toBe('')
    expect(field('Giường').value).toBe('')
    expect(field('Buồng').disabled).toBe(true)
    fireEvent.change(field('Loại bệnh nhân'), { target: { value: 'INPATIENT' } })
    expect(field('Buồng').value).toBe('202')
    expect(field('Giường').value).toBe('202.1')
    expect(screen.getByText('Chưa có thay đổi nào')).toBeTruthy()
  })

  it('KTV mở ca nội trú: buồng/giường khóa vì không có quyền xếp giường', async () => {
    const row = await loadRow(STUDY_INPATIENT)
    await renderModal('ktv', row)
    expect(field('Buồng').disabled).toBe(true)
    expect(field('Buồng').title).not.toBe('Chỉ bệnh nhân nội trú mới có buồng/giường')
    expect(field('Buồng').title.length).toBeGreaterThan(0)
  })

  it('giường vừa bị người khác xếp (409) thì báo lỗi theo mã và tải lại danh mục', async () => {
    const row = await loadRow(STUDY_INPATIENT)
    await renderModal('bslamsang', row)
    const room = field('Buồng') as HTMLSelectElement
    await waitFor(() => expect([...room.options].map(o => o.value)).toContain('203'), { timeout: 3000 })
    fireEvent.change(room, { target: { value: '203' } })
    const bed = field('Giường') as HTMLSelectElement
    await waitFor(() => expect([...bed.options].map(o => o.value)).toContain('203.1'), { timeout: 3000 })
    fireEvent.change(bed, { target: { value: '203.1' } })
    failRequest(r => r.method === 'PATCH' && r.path.startsWith('/imaging-orders/'), new ApiError(409, 'BED_OCCUPIED', 'occupied'))
    fireEvent.click(saveButton())
    expect((await screen.findAllByText('Giường này vừa có bệnh nhân khác nằm. Chọn giường khác.', {}, { timeout: 3000 })).length)
      .toBeGreaterThan(0)
  })

  it('đã sửa mà bấm Hủy thì hỏi lại; chưa sửa thì đóng ngay', async () => {
    const row = await loadRow(STUDY_OUTPATIENT)
    const { onClose } = await renderModal('ktv', row)
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.change(field('Địa chỉ'), { target: { value: 'Nơi khác' } })
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(await screen.findByText('Thoát mà không lưu?')).toBeTruthy()
    expect(screen.getByText(/Bạn đã sửa 1 trường nhưng chưa bấm Lưu/)).toBeTruthy()
  })
})
