import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCurrentUser } from '@/features/auth/hooks/useAuth'
import { api } from '@/shared/api/client'
import { ApiError, type HttpRequest } from '@/shared/api/http'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { Patient } from '@/shared/lib/types'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import { fetchPatient } from '../api/studiesApi'
import { AddStudyModal, messageFor } from './AddStudyModal'

/*
 * "THÊM CA CHỤP" (IN-01/02/03): khai báo bệnh nhân mới hoặc dùng hồ sơ đã có, lấy người chỉ định từ
 * phiên đăng nhập, chọn buồng/giường trong danh mục khoa (`doc/17`), rồi gửi `POST /patients` +
 * `POST /imaging-orders` lên mock server. Thiếu trường thì toast nói rõ, không khóa nút.
 */

function Harness({ open, onClose, onCreated, patient, visitCode }: {
  open: boolean; onClose: () => void; onCreated: () => void; patient?: Patient | null; visitCode?: string | null
}) {
  const user = useCurrentUser()
  return <AddStudyModal open={open} onClose={onClose} user={user} patient={patient} visitCode={visitCode} onCreated={onCreated} />
}

async function renderModal(username: SeedUsername, opts: { open?: boolean; patient?: Patient | null; visitCode?: string | null } = {}) {
  const { open = true, patient = null, visitCode = null } = opts
  const onClose = vi.fn()
  const onCreated = vi.fn()
  renderWithProviders(
    <Harness open={open} onClose={onClose} onCreated={onCreated} patient={patient} visitCode={visitCode} />,
    { username },
  )
  if (open) {
    await screen.findByText('THÊM CA CHỤP', {}, { timeout: 3000 })
    // Chờ danh mục dịch vụ tải xong.
    await waitFor(() => expect((screen.getByLabelText('Dịch vụ chụp *') as HTMLSelectElement).options.length).toBeGreaterThan(1), { timeout: 3000 })
  }
  return { onClose, onCreated }
}

async function loadPatient(id: number): Promise<Patient> {
  await api.request({ method: 'POST', path: '/auth/login', body: { username: 'bslamsang', password: DEMO_PASSWORD } })
  return fetchPatient(id)
}

/** Khung cảnh báo mềm trùng số điện thoại (toast cũng có role="alert" nên lọc theo nội dung). */
const phoneAlert = () => waitFor(() => {
  const el = screen.getAllByRole('alert').find(a => a.textContent?.includes('Số điện thoại này đang gắn'))
  if (!el) throw new Error('chưa có cảnh báo trùng số điện thoại')
  return el
}, { timeout: 3000 })

const createButton = () => screen.getByRole('button', { name: /^(Tạo mới|Đang tạo…)$/ }) as HTMLButtonElement
/**
 * Ô theo nhãn. `Field` bọc ô trong `<label>` nên khi ô bị tô đỏ, chữ lỗi ("bắt buộc"…) dính vào nhãn —
 * khớp theo tiền tố nhãn để vẫn tìm được ô sau khi đã bấm "Tạo mới" một lần.
 */
const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const byLabel = (label: string) => screen.getByLabelText(new RegExp(`^${escapeRe(label)}`))
const change = (label: string, value: string) => fireEvent.change(byLabel(label), { target: { value } })
const pickService = () => change('Dịch vụ chụp *', '1')
/** Chữ lỗi hiện dưới ô (nằm trong cùng `<label>` của `Field`). */
const fieldError = (label: string) => byLabel(label).closest('label')!.lastElementChild!.textContent

let bhxhSeq = 0
/** Khai báo đủ phần bắt buộc của bệnh nhân mới (Họ tên, Giới tính, Mã BHXH — mỗi lần một mã khác nhau). */
function fillNewPatient(fullName: string, gender: 'M' | 'F' = 'M') {
  change('Họ tên *', fullName)
  change('Giới tính *', gender)
  change('Mã BHXH *', `BHXH-TEST-${String(++bhxhSeq).padStart(4, '0')}`)
}

/** Request đã gửi lên mock (qua `spy` của `api.request`) có khớp method + path không. */
const sent = (spy: { mock: { calls: [HttpRequest, ...unknown[]][] } }, method: string, path: string) =>
  spy.mock.calls.some(([r]) => r.method === method && r.path === path)

function failRequest(match: (req: HttpRequest) => boolean, error: unknown) {
  const original = api.request.bind(api)
  return vi.spyOn(api, 'request').mockImplementation(((req: HttpRequest) => {
    if (match(req)) return Promise.reject(error)
    return original(req)
  }) as typeof api.request)
}

describe('AddStudyModal', () => {
  beforeEach(() => resetMockState())
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('đóng thì không hiển thị', async () => {
    await renderModal('bslamsang', { open: false })
    await new Promise(r => setTimeout(r, 300))
    expect(screen.queryByText('THÊM CA CHỤP')).toBeNull()
  })

  it('người chỉ định lấy từ phiên đăng nhập, mã bệnh nhân và mã LSVV do hệ thống tự cấp', async () => {
    await renderModal('bslamsang')
    const prescriber = screen.getByTestId('prescriber-readonly')
    expect(within(prescriber).getByText('BS. Lâm Sàng (demo)')).toBeTruthy()
    await waitFor(() => expect(within(prescriber).getByText('Nội tổng hợp')).toBeTruthy())
    expect(screen.getByTestId('patient-code-box').textContent).toContain('Tự cấp khi lưu')
    expect(screen.getByTestId('visit-code-box').textContent).toContain('Hệ thống tự cấp khi tạo')
    expect(screen.getByTestId('location-hint').textContent).toMatch(/chỉ dành cho bệnh nhân nội trú/)
  })

  it('bấm Tạo mới khi thiếu trường: toast liệt kê trường thiếu và tô đỏ ô họ tên, không gọi API', async () => {
    const { onCreated } = await renderModal('bslamsang')
    const before = mockDbForTests.patients.length
    fireEvent.click(createButton())
    expect(await screen.findByText('Chưa hoàn thành được chỉ định')).toBeTruthy()
    expect(screen.getByText('• Các trường bắt buộc sau còn trống:')).toBeTruthy()
    expect(screen.getByText('• Họ tên')).toBeTruthy()
    expect(screen.getByText('• Giới tính')).toBeTruthy()
    expect(screen.getByText('• Mã BHXH')).toBeTruthy()
    expect(screen.getByText('• Dịch vụ chụp')).toBeTruthy()
    for (const label of ['Họ tên *', 'Giới tính *', 'Mã BHXH *', 'Dịch vụ chụp *']) {
      expect(fieldError(label)).toBe('bắt buộc')
    }
    expect(onCreated).not.toHaveBeenCalled()
    expect(mockDbForTests.patients.length).toBe(before)
  })

  it('ô Giới tính bắt đầu trống, chỉ có Nam / Nữ; Mã BHXH có dấu bắt buộc', async () => {
    await renderModal('bslamsang')
    const gender = byLabel('Giới tính *') as HTMLSelectElement
    expect(gender.value).toBe('')
    expect(gender.options[0].textContent).toBe('Chọn giới tính')
    expect([...gender.options].filter(o => o.value !== '').map(o => [o.value, o.textContent])).toEqual([['M', 'Nam'], ['F', 'Nữ']])
    expect(byLabel('Mã BHXH *')).toBeTruthy()
  })

  it('bệnh nhân mới thiếu Giới tính và Mã BHXH (chỉ khoảng trắng): không gửi API, liệt kê và tô đỏ đúng hai ô', async () => {
    const { onCreated } = await renderModal('bslamsang')
    change('Họ tên *', 'Bệnh Nhân Thiếu')
    change('Mã BHXH *', '   ')
    pickService()
    const before = mockDbForTests.patients.length
    const spy = vi.spyOn(api, 'request')
    fireEvent.click(createButton())
    expect(await screen.findByText('Chưa hoàn thành được chỉ định')).toBeTruthy()
    expect(screen.getByText('• Giới tính')).toBeTruthy()
    expect(screen.getByText('• Mã BHXH')).toBeTruthy()
    expect(screen.queryByText('• Họ tên')).toBeNull()
    expect(screen.queryByText('• Dịch vụ chụp')).toBeNull()
    expect(fieldError('Giới tính *')).toBe('bắt buộc')
    expect(fieldError('Mã BHXH *')).toBe('bắt buộc')
    expect(sent(spy, 'POST', '/patients')).toBe(false)
    expect(sent(spy, 'POST', '/imaging-orders')).toBe(false)
    expect(mockDbForTests.patients.length).toBe(before)
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('bệnh nhân mới chỉ thiếu Mã BHXH (đã chọn giới tính): vẫn chặn, chỉ liệt kê Mã BHXH', async () => {
    const { onCreated } = await renderModal('bslamsang')
    change('Họ tên *', 'Bệnh Nhân Thiếu BHXH')
    change('Giới tính *', 'F')
    pickService()
    const spy = vi.spyOn(api, 'request')
    fireEvent.click(createButton())
    expect(await screen.findByText('• Mã BHXH')).toBeTruthy()
    expect(screen.queryByText('• Giới tính')).toBeNull()
    expect(sent(spy, 'POST', '/patients')).toBe(false)
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('hồ sơ đã có nhưng chưa có Mã BHXH: không tạo chỉ định, nhắc bổ sung; KTV bổ sung qua "Sửa thông tin bệnh nhân" rồi tạo được', async () => {
    const patient = await loadPatient(4)   // seed: bệnh nhân 4 chưa có Mã BHXH
    expect(patient.socialInsuranceNo ?? '').toBe('')
    const { onCreated } = await renderModal('ktv', { patient })
    pickService()
    const spy = vi.spyOn(api, 'request')
    fireEvent.click(createButton())
    expect(await screen.findByText('• Mã BHXH (hồ sơ chưa có — bổ sung qua "Sửa thông tin bệnh nhân")')).toBeTruthy()
    expect(sent(spy, 'POST', '/imaging-orders')).toBe(false)
    expect(onCreated).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /Sửa thông tin bệnh nhân/ }))
    change('Mã BHXH *', 'BHXH-BO-SUNG-01')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin bệnh nhân' }))
    expect(await screen.findByText('Đã lưu thông tin bệnh nhân', {}, { timeout: 3000 })).toBeTruthy()
    expect(mockDbForTests.patients.find(p => p.id === 4)!.social_insurance_no).toBe('BHXH-BO-SUNG-01')

    fireEvent.click(createButton())
    expect(await screen.findByText('Đã tạo chỉ định và ca chụp', {}, { timeout: 3000 })).toBeTruthy()
    expect(onCreated).toHaveBeenCalledTimes(1)
  })

  it('lưu hồ sơ khi xóa trắng Mã BHXH thì chặn, tô đỏ ô, không gửi PATCH', async () => {
    const patient = await loadPatient(2)
    await renderModal('ktv', { patient })
    fireEvent.click(screen.getByRole('button', { name: /Sửa thông tin bệnh nhân/ }))
    const spy = vi.spyOn(api, 'request')
    change('Mã BHXH *', '  ')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin bệnh nhân' }))
    expect(await screen.findByText('Chưa lưu được hồ sơ bệnh nhân')).toBeTruthy()
    expect(screen.getByText(/Mã BHXH không được để trống\./)).toBeTruthy()
    expect(fieldError('Mã BHXH *')).toBe('bắt buộc')
    expect(spy.mock.calls.some(([r]) => r.method === 'PATCH')).toBe(false)
    expect(mockDbForTests.patients.find(p => p.id === 2)!.social_insurance_no).toBe(patient.socialInsuranceNo)
  })

  it('hồ sơ cũ mang giới tính "Khác": lưu sửa hồ sơ bị chặn cho tới khi chọn Nam/Nữ', async () => {
    mockDbForTests.patients.find(p => p.id === 2)!.gender = 'O'
    const patient = await loadPatient(2)
    await renderModal('ktv', { patient })
    fireEvent.click(screen.getByRole('button', { name: /Sửa thông tin bệnh nhân/ }))
    const spy = vi.spyOn(api, 'request')
    change('Địa chỉ', 'Địa chỉ mới')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin bệnh nhân' }))
    expect(await screen.findByText(/Giới tính chỉ chọn Nam hoặc Nữ\./)).toBeTruthy()
    expect(fieldError('Giới tính *')).toBe('bắt buộc')
    expect(spy.mock.calls.some(([r]) => r.method === 'PATCH')).toBe(false)

    change('Giới tính *', 'F')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin bệnh nhân' }))
    expect(await screen.findByText('Đã lưu thông tin bệnh nhân', {}, { timeout: 3000 })).toBeTruthy()
    const saved = mockDbForTests.patients.find(p => p.id === 2)!
    expect(saved.gender).toBe('F')
    expect(saved.address).toBe('Địa chỉ mới')
  })

  it('lịch hẹn ở quá khứ thì báo lỗi, không tạo', async () => {
    await renderModal('bslamsang')
    fillNewPatient('Bệnh Nhân Thử')
    pickService()
    change('Thời gian chụp dự kiến *', '2020-01-01T08:00')
    fireEvent.click(createButton())
    expect(await screen.findByText('Thời gian chụp dự kiến không hợp lệ')).toBeTruthy()
    expect(screen.getByText('không được ở quá khứ')).toBeTruthy()
  })

  it('khai báo bệnh nhân mới đủ trường: tạo hồ sơ + chỉ định, báo mã hệ thống cấp, gọi onCreated và đóng', async () => {
    const { onCreated, onClose } = await renderModal('bslamsang')
    change('Họ tên *', '  Bệnh Nhân Mới Thử  ')
    change('Điện thoại', '0900111222')
    change('Giới tính *', 'F')
    change('Mã BHXH *', 'BHXH-THU-01')
    change('Ngày sinh', '1990-05-06')
    change('Độ chính xác ngày sinh', 'MONTH')
    change('Địa chỉ', 'Địa chỉ thử')
    change('Chẩn đoán ban đầu', 'Đau đầu')
    pickService()
    change('Máy chụp', '3')
    fireEvent.click(createButton())
    expect(await screen.findByText('Đã tạo chỉ định và ca chụp', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText(/Mã bệnh nhân hệ thống cấp: BN/)).toBeTruthy()
    expect(onCreated).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
    const created = mockDbForTests.patients.find(p => p.full_name === 'Bệnh Nhân Mới Thử')!
    expect(created).toBeTruthy()
    expect(created.gender).toBe('F')
    expect(created.dob_precision).toBe('MONTH')
    expect(created.social_insurance_no).toBe('BHXH-THU-01')
    const study = mockDbForTests.studies[mockDbForTests.studies.length - 1]
    expect(study.service_item_id).toBe(1)
    expect(study.device_id).toBe(3)
    expect(study.status).toBe('SCHEDULED')
  })

  it('tìm bệnh nhân đã có theo họ tên rồi chọn: hiện thẻ chỉ đọc và tạo chỉ định cho hồ sơ đó', async () => {
    const { onCreated } = await renderModal('bslamsang')
    fireEvent.click(screen.getByRole('button', { name: /Tìm bệnh nhân đã có/ }))
    // Chưa chọn hồ sơ mà bấm tạo thì báo thiếu bệnh nhân.
    fireEvent.click(createButton())
    expect(await screen.findByText('• Bệnh nhân (chưa chọn hồ sơ nào)')).toBeTruthy()

    const search = screen.getByPlaceholderText('Nhập mã bệnh nhân, họ tên hoặc mã BHXH')
    fireEvent.change(search, { target: { value: 'Nguyễn Văn Hùng' } })
    fireEvent.keyDown(search, { key: 'Enter' })
    const name = await screen.findByText('Nguyễn Văn Hùng', {}, { timeout: 3000 })
    fireEvent.click(within(name.closest('label')!).getByRole('radio'))
    const card = await screen.findByTestId('patient-card')
    expect(within(card).getByText('BN2608436')).toBeTruthy()
    expect(within(card).getByText('0335356056')).toBeTruthy()

    const before = mockDbForTests.patients.length
    pickService()
    fireEvent.click(createButton())
    expect(await screen.findByText('Đã tạo chỉ định và ca chụp', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.queryByText(/Mã bệnh nhân hệ thống cấp/)).toBeNull()
    expect(mockDbForTests.patients.length).toBe(before)
    expect(onCreated).toHaveBeenCalled()
  })

  it('tìm không ra thì cảnh báo; lỗi máy chủ thì báo lỗi; "Khai báo bệnh nhân mới" quay lại form trống', async () => {
    await renderModal('bslamsang')
    fireEvent.click(screen.getByRole('button', { name: /Tìm bệnh nhân đã có/ }))
    const search = screen.getByPlaceholderText('Nhập mã bệnh nhân, họ tên hoặc mã BHXH')
    fireEvent.change(search, { target: { value: 'KHONG-CO-AI-TEN-NAY' } })
    fireEvent.click(screen.getByRole('button', { name: /Tìm kiếm/ }))
    expect(await screen.findByText('Không tìm thấy bệnh nhân nào', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText('Không tìm thấy bệnh nhân nào khớp từ khóa đã nhập.')).toBeTruthy()

    failRequest(r => r.method === 'GET' && r.path === '/patients', new ApiError(500, 'INTERNAL', 'Máy chủ lỗi tìm kiếm'))
    fireEvent.keyDown(search, { key: 'Enter' })
    expect((await screen.findAllByText('Máy chủ lỗi tìm kiếm', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
    vi.restoreAllMocks()

    failRequest(r => r.method === 'GET' && r.path === '/patients', new TypeError('Failed to fetch'))
    fireEvent.keyDown(search, { key: 'Enter' })
    expect((await screen.findAllByText('Không tìm được bệnh nhân.', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
    fireEvent.keyDown(search, { key: 'x' })

    fireEvent.click(screen.getByRole('button', { name: /Khai báo bệnh nhân mới/ }))
    expect((screen.getByLabelText('Họ tên *') as HTMLInputElement).value).toBe('')
  })

  it('KTV mở với bệnh nhân đã biết: thẻ chỉ đọc, dùng lại mã LSVV; sửa hồ sơ rồi lưu qua PATCH /patients', async () => {
    const patient = await loadPatient(1)
    await renderModal('ktv', { patient, visitCode: 'VV261029001' })
    expect(screen.getByTestId('patient-card')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Tìm bệnh nhân đã có/ })).toBeNull()
    expect(screen.getByTestId('visit-code-box').textContent).toBe('VV261029001')

    fireEvent.click(screen.getByRole('button', { name: /Sửa thông tin bệnh nhân/ }))
    expect(screen.getByTestId('patient-code-box').textContent).toBe('BN2608436')
    // Đang sửa hồ sơ mà bấm tạo chỉ định thì nhắc lưu/hủy trước.
    pickService()
    fireEvent.click(createButton())
    expect(await screen.findByText('Đang sửa thông tin bệnh nhân')).toBeTruthy()

    // Họ tên trống thì không lưu.
    change('Họ tên *', '   ')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin bệnh nhân' }))
    expect(await screen.findByText('Chưa lưu được hồ sơ bệnh nhân')).toBeTruthy()

    // "Thôi sửa" trả lại giá trị cũ.
    fireEvent.click(screen.getByRole('button', { name: /Thôi sửa/ }))
    expect(within(screen.getByTestId('patient-card')).getByText('Nguyễn Văn Hùng')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Sửa thông tin bệnh nhân/ }))
    change('Địa chỉ', 'Địa chỉ đã sửa')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin bệnh nhân' }))
    expect(await screen.findByText('Đã lưu thông tin bệnh nhân', {}, { timeout: 3000 })).toBeTruthy()
    expect(within(screen.getByTestId('patient-card')).getByText('Địa chỉ đã sửa')).toBeTruthy()
    expect(mockDbForTests.patients.find(p => p.id === 1)!.address).toBe('Địa chỉ đã sửa')

    fireEvent.click(createButton())
    expect(await screen.findByText('Đã tạo chỉ định và ca chụp', {}, { timeout: 3000 })).toBeTruthy()
    const orders = await api.request<{ items: { visit_code: string | null; patient_id: number }[] }>({
      method: 'GET', path: '/imaging-orders', query: { patient_code: 'BN2608436' },
    })
    expect(orders.items.filter(o => o.visit_code === 'VV261029001').length).toBeGreaterThanOrEqual(2)
  })

  it('BS lâm sàng sửa riêng địa chỉ của hồ sơ đã biết thì lưu được', async () => {
    const patient = await loadPatient(1)
    await renderModal('bslamsang', { patient })
    fireEvent.click(screen.getByRole('button', { name: /Sửa thông tin bệnh nhân/ }))
    change('Địa chỉ', 'Địa chỉ đã sửa')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin bệnh nhân' }))
    expect(await screen.findByText('Đã lưu thông tin bệnh nhân', {}, { timeout: 3000 })).toBeTruthy()
  })

  it('lưu hồ sơ bị chặn vì trùng người theo số điện thoại thì báo lỗi và hiện hồ sơ trùng', async () => {
    const patient = await loadPatient(2)
    await renderModal('bslamsang', { patient })
    fireEvent.click(screen.getByRole('button', { name: /Sửa thông tin bệnh nhân/ }))
    failRequest(r => r.method === 'PATCH', new ApiError(409, 'PATIENT_SUSPECTED_DUPLICATE_PHONE', 'trùng'))
    change('Điện thoại', '0335356056')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin bệnh nhân' }))
    expect((await screen.findAllByText(/nhiều khả năng là cùng một người/, {}, { timeout: 3000 })).length).toBeGreaterThan(0)
    const alert = await phoneAlert()
    expect(alert.textContent).toContain('Nguyễn Văn Hùng')
    // Đang sửa hồ sơ đã có: không có nút "Dùng hồ sơ này", câu cuối nói "lưu".
    expect(within(alert).queryByRole('button', { name: 'Dùng hồ sơ này' })).toBeNull()
    expect(alert.textContent).toMatch(/không cho lưu/)
  })

  it('lưu hồ sơ lỗi mạng thì hiện thông điệp chung', async () => {
    const patient = await loadPatient(2)
    await renderModal('bslamsang', { patient })
    fireEvent.click(screen.getByRole('button', { name: /Sửa thông tin bệnh nhân/ }))
    failRequest(r => r.method === 'PATCH', new TypeError('Failed to fetch'))
    change('Địa chỉ', 'Địa chỉ mới')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin bệnh nhân' }))
    expect((await screen.findAllByText('Không gọi được máy chủ, thử lại.', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
  })

  it('KTV sửa trường định danh: chỉ gửi đúng các trường đã đổi và lưu vào hồ sơ', async () => {
    const patient = await loadPatient(2)
    await renderModal('ktv', { patient })
    fireEvent.click(screen.getByRole('button', { name: /Sửa thông tin bệnh nhân/ }))
    const spy = vi.spyOn(api, 'request')
    change('Họ tên *', 'Tên Đã Sửa')
    change('Ngày sinh', '1991-02-03')
    change('Giới tính *', patient.gender === 'F' ? 'M' : 'F')
    change('Mã BHXH *', 'BHXH-SUA-01')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin bệnh nhân' }))
    expect(await screen.findByText('Đã lưu thông tin bệnh nhân', {}, { timeout: 3000 })).toBeTruthy()

    const patch = spy.mock.calls.map(([r]) => r).find(r => r.method === 'PATCH')!
    const body = JSON.parse(JSON.stringify(patch.body)) as Record<string, unknown>
    expect(Object.keys(body).sort()).toEqual(
      ['date_of_birth', 'dob_precision', 'full_name', 'gender', 'social_insurance_no'])
    const saved = mockDbForTests.patients.find(p => p.id === 2)!
    expect(saved.full_name).toBe('Tên Đã Sửa')
    expect(saved.date_of_birth).toBe('1991-02-03')
    expect(saved.social_insurance_no).toBe('BHXH-SUA-01')
    // Trường không đổi thì giữ nguyên, không bị xóa.
    expect(saved.phone).toBe(patient.phone)
    expect(saved.address).toBe(patient.address)
  })

  it('bấm lưu hồ sơ mà không đổi gì thì không gửi PATCH, chỉ báo không có thay đổi', async () => {
    const patient = await loadPatient(2)
    await renderModal('bslamsang', { patient })
    fireEvent.click(screen.getByRole('button', { name: /Sửa thông tin bệnh nhân/ }))
    const patch = vi.spyOn(api, 'request')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thông tin bệnh nhân' }))
    expect(await screen.findByText('Không có thay đổi nào để lưu', {}, { timeout: 3000 })).toBeTruthy()
    expect(patch.mock.calls.some(([r]) => r.method === 'PATCH')).toBe(false)
  })

  it('tạo hồ sơ trùng cả số điện thoại, họ tên, ngày sinh: backend chặn 409 và hiện hồ sơ cũ để dùng lại', async () => {
    await renderModal('bslamsang')
    fillNewPatient('Nguyễn Văn Hùng')
    change('Điện thoại', '0335356056')
    change('Ngày sinh', '1958-03-15')
    pickService()
    fireEvent.click(createButton())
    expect((await screen.findAllByText(/nhiều khả năng là cùng một người/, {}, { timeout: 3000 })).length).toBeGreaterThan(0)
    const alert = await phoneAlert()
    expect(alert.textContent).toContain('BN2608436')
    fireEvent.click(within(alert).getByRole('button', { name: 'Dùng hồ sơ này' }))
    expect(await screen.findByTestId('patient-card')).toBeTruthy()
  })

  it('đổi người chỉ định (nhập hộ) rồi "Dùng lại thông tin của tôi" trả về tên và khoa của phiên đăng nhập', async () => {
    await renderModal('bslamsang')
    fireEvent.click(screen.getByRole('button', { name: /Đổi/ }))
    const doctor = screen.getByLabelText('Bác sĩ chỉ định *') as HTMLInputElement
    expect(doctor.value).toBe('BS. Lâm Sàng (demo)')
    fireEvent.change(doctor, { target: { value: '' } })
    change('Khoa chỉ định *', '6')
    change('Họ tên *', 'Bệnh Nhân Thử')
    pickService()
    fireEvent.click(createButton())
    expect(await screen.findByText('• Bác sĩ chỉ định')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Dùng lại thông tin của tôi' }))
    const prescriber = screen.getByTestId('prescriber-readonly')
    expect(within(prescriber).getByText('BS. Lâm Sàng (demo)')).toBeTruthy()
    expect(within(prescriber).getByText('Nội tổng hợp')).toBeTruthy()
  })

  it('nội trú: chọn buồng rồi giường trong danh mục khoa, tạo chỉ định thì giường có người', async () => {
    const { onCreated } = await renderModal('bslamsang')
    fillNewPatient('Bệnh Nhân Nội Trú', 'F')
    pickService()
    change('Loại bệnh nhân', 'INPATIENT')
    const room = screen.getByTestId('room-select') as HTMLSelectElement
    await waitFor(() => expect([...room.options].map(o => o.value)).toContain('203'), { timeout: 3000 })
    expect(screen.queryByTestId('location-hint')).toBeNull()
    fireEvent.change(room, { target: { value: '203' } })

    // Có buồng mà chưa có giường thì báo thiếu giường.
    fireEvent.click(createButton())
    expect(await screen.findByText('• Giường (đã chọn buồng nhưng chưa chọn giường)')).toBeTruthy()

    const bed = screen.getByTestId('bed-select') as HTMLSelectElement
    await waitFor(() => expect([...bed.options].map(o => o.value)).toContain('203.4'), { timeout: 3000 })
    fireEvent.change(bed, { target: { value: '203.4' } })
    fireEvent.click(createButton())
    await waitFor(() => expect(onCreated).toHaveBeenCalled(), { timeout: 3000 })
    expect(mockDbForTests.beds.find(b => b.code === '203.4')!.is_occupied).toBe(true)
  })

  it('đổi về ngoại trú thì bỏ buồng/giường đã chọn', async () => {
    await renderModal('bslamsang')
    change('Loại bệnh nhân', 'INPATIENT')
    const room = screen.getByTestId('room-select') as HTMLSelectElement
    await waitFor(() => expect([...room.options].map(o => o.value)).toContain('203'), { timeout: 3000 })
    fireEvent.change(room, { target: { value: '203' } })
    change('Loại bệnh nhân', 'OUTPATIENT')
    expect(room.value).toBe('')
    expect(room.disabled).toBe(true)
  })

  it('giường vừa bị người khác xếp (BED_OCCUPIED) thì báo theo mã và bỏ chọn giường', async () => {
    await renderModal('bslamsang')
    fillNewPatient('Bệnh Nhân Thử Giường')
    pickService()
    change('Loại bệnh nhân', 'INPATIENT')
    const room = screen.getByTestId('room-select') as HTMLSelectElement
    await waitFor(() => expect([...room.options].map(o => o.value)).toContain('203'), { timeout: 3000 })
    fireEvent.change(room, { target: { value: '203' } })
    const bed = screen.getByTestId('bed-select') as HTMLSelectElement
    await waitFor(() => expect([...bed.options].map(o => o.value)).toContain('203.1'), { timeout: 3000 })
    fireEvent.change(bed, { target: { value: '203.1' } })
    failRequest(r => r.method === 'POST' && r.path === '/imaging-orders', new ApiError(409, 'BED_OCCUPIED', 'occupied'))
    fireEvent.click(createButton())
    expect((await screen.findAllByText('Giường này vừa có bệnh nhân khác nằm. Chọn giường khác.', {}, { timeout: 3000 })).length)
      .toBeGreaterThan(0)
    expect((screen.getByTestId('bed-select') as HTMLSelectElement).value).toBe('')
  })

  it('lỗi kiểm dữ liệu từ backend thì tô đỏ đúng trường theo details; lỗi mạng thì thông điệp chung', async () => {
    await renderModal('bslamsang')
    fillNewPatient('Bệnh Nhân Thử')
    pickService()
    failRequest(r => r.method === 'POST' && r.path === '/patients', new ApiError(400, 'VALIDATION_ERROR', 'invalid', [
      { field: 'full_name', issue: 'quá dài' }, { issue: 'không có field' },
    ]))
    fireEvent.click(createButton())
    expect((await screen.findAllByText(/Dữ liệu chưa hợp lệ\. full_name: quá dài/, {}, { timeout: 3000 })).length).toBeGreaterThan(0)
    expect(screen.getByText('quá dài')).toBeTruthy()
    vi.restoreAllMocks()

    failRequest(r => r.method === 'POST' && r.path === '/patients', new TypeError('Failed to fetch'))
    fireEvent.click(createButton())
    expect((await screen.findAllByText('Không gọi được máy chủ, thử lại.', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
  })

  it('Quản trị (có quyền xếp giường, khoa CĐHA không có buồng): gợi ý khoa nào có buồng, nhưng không được tạo', async () => {
    await renderModal('admin')
    expect(screen.getByText(/Bạn chỉ xem được form này\./)).toBeTruthy()
    expect(createButton().disabled).toBe(true)
    change('Loại bệnh nhân', 'INPATIENT')
    const hint = await screen.findByText(/chưa khai báo buồng nào/, {}, { timeout: 3000 })
    await waitFor(() => expect(hint.textContent).toMatch(/Khoa có buồng: Cấp cứu, Nội tổng hợp, Ngoại tổng hợp/), { timeout: 3000 })
    expect((screen.getByTestId('room-select') as HTMLSelectElement).options[0].textContent).toBe('Khoa chưa có buồng')
  })

  it('KTV không có quyền xếp giường: ô buồng/giường khóa kèm lý do', async () => {
    await renderModal('ktv')
    change('Loại bệnh nhân', 'INPATIENT')
    const room = screen.getByTestId('room-select') as HTMLSelectElement
    expect(room.disabled).toBe(true)
    expect(room.title.length).toBeGreaterThan(0)
    expect(room.options[0].textContent).toBe('Không đủ quyền chọn')
    expect(screen.getByTestId('location-hint').textContent).toMatch(/không gõ tay/)
  })

  it('đã nhập mà bấm Hủy thì hỏi lại trước khi thoát; chưa nhập thì đóng ngay', async () => {
    const { onClose } = await renderModal('bslamsang')
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    change('Họ tên *', 'Đang nhập dở')
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(await screen.findByText('Thoát mà không tạo chỉ định?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Thoát' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('messageFor', () => {
  const m = (code: string, status = 409, message = 'gốc') => messageFor(new ApiError(status, code, message))

  it('mỗi mã lỗi buồng/giường/bệnh nhân có thông điệp hướng dẫn riêng', () => {
    expect(m('BED_OCCUPIED')).toMatch(/Giường này vừa có bệnh nhân khác/)
    expect(m('BED_ASSIGNMENT_CONFLICT')).toMatch(/vừa bị người khác thay đổi/)
    expect(m('RESOURCE_BUSY')).toMatch(/đang được người khác cập nhật/)
    expect(m('BED_INACTIVE')).toMatch(/ngừng sử dụng/)
    expect(m('ROOM_NOT_IN_DEPARTMENT')).toMatch(/không thuộc khoa chỉ định/)
    expect(m('ORDER_LOCATION_ONLY_INPATIENT')).toMatch(/Chỉ bệnh nhân nội trú/)
    expect(m('ORDER_LOCATION_INCOMPLETE')).toBe('Phải chọn đủ cả buồng và giường.')
    for (const code of ['ROOM_CODE_INVALID', 'BED_CODE_INVALID', 'BED_NOT_IN_ROOM', 'ROOM_NOT_FOUND', 'BED_NOT_FOUND']) {
      expect(m(code, 422, 'chi tiết')).toBe('Buồng/giường không hợp lệ. chi tiết')
    }
    expect(m('PATIENT_DUPLICATE_CODE')).toMatch(/Mã bệnh nhân đã tồn tại/)
    expect(m('PATIENT_SUSPECTED_DUPLICATE')).toMatch(/Mã BHXH này đã gắn/)
    expect(m('PATIENT_SUSPECTED_DUPLICATE_PHONE')).toMatch(/cùng số điện thoại, họ tên và ngày sinh/)
    expect(m('FORBIDDEN', 403, 'Sai vai trò')).toBe('Bạn không đủ quyền thực hiện thao tác này. Sai vai trò')
    expect(m('KHAC', 500, 'Thông điệp gốc')).toBe('Thông điệp gốc')
  })
})
