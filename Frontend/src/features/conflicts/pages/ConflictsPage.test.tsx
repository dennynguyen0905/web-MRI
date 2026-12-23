import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/shared/api/client'
import { ApiError, type HttpRequest } from '@/shared/api/http'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import { resolveConflict } from '../api/conflictsApi'
import { ConflictsPage } from './ConflictsPage'

/*
 * Màn "Danh sách lệch dữ liệu HIS ↔ RIS" dựng thật với mock server (seed: 3 dòng PENDING —
 * #1 ngày sinh của BN 2, #2 họ tên của BN 3, #3 giới tính của BN 7).
 * Kiểm cả ba cách xử lý (doc/04 mục 2), quyền `conflict.resolve` và các lỗi backend trả về.
 */

const T = { timeout: 3000 }

function setup(username: SeedUsername = 'ktv') {
  return renderWithProviders(<ConflictsPage />, { username, route: '/conflicts' })
}

/** Dòng bảng chứa `text` (cột "Trường lệch"). */
async function rowOf(text: string) {
  const cell = await screen.findByText(text, { selector: 'td' }, T)
  return cell.closest('tr') as HTMLTableRowElement
}

const confirmButton = () => screen.getByRole('button', { name: 'Xác nhận' }) as HTMLButtonElement

/** Gọi `api.request` thật, trừ những yêu cầu `match` trả `true` thì ném `error`. */
function failRequests(match: (req: HttpRequest) => boolean, error: unknown) {
  const original = api.request.bind(api)
  return vi.spyOn(api, 'request').mockImplementation(((req: HttpRequest) =>
    match(req) ? Promise.reject(error) : original(req)) as typeof api.request)
}

describe('ConflictsPage: xử lý lệch dữ liệu HIS ↔ RIS', () => {
  beforeEach(() => resetMockState())
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it('KTV thấy 3 dòng đang chờ xử lý, giới tính hiện bằng chữ', async () => {
    setup()
    const row = await rowOf('Giới tính')
    expect(within(row).getByText('Nam')).toBeTruthy()
    expect(within(row).getByText('Nữ')).toBeTruthy()
    expect(within(row).getByText(/Bệnh nhân #7/)).toBeTruthy()
    expect(within(row).getByText(/Chỉ định #8/)).toBeTruthy()
    expect(screen.getByText('3 bản ghi')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Xử lý' })).toHaveLength(3)
  })

  it('TAKE_HIS: ghi họ tên bên HIS vào hồ sơ bệnh nhân, báo thành công và tải lại danh sách', async () => {
    setup()
    const row = await rowOf('Họ tên')
    fireEvent.click(within(row).getByRole('button', { name: 'Xử lý' }))
    expect(await screen.findByText('Lệch dữ liệu #2 — Họ tên', {}, T)).toBeTruthy()
    // Hồ sơ bệnh nhân được tải để người dùng đối chiếu
    expect(await screen.findByText(/Trần Quốc Thành · Nam/, {}, T)).toBeTruthy()
    expect(screen.getByText('#3')).toBeTruthy()

    fireEvent.click(within(screen.getByRole('dialog')).getByText('Lấy dữ liệu HIS'))
    fireEvent.change(screen.getByPlaceholderText(/Vì sao chọn cách xử lý này/), { target: { value: 'HIS đúng theo CCCD' } })
    fireEvent.click(confirmButton())

    expect(await screen.findByText('Đã xử lý lệch dữ liệu #2', {}, T)).toBeTruthy()
    expect(screen.getByText('• Hồ sơ bệnh nhân đã được cập nhật và ghi audit log.')).toBeTruthy()
    expect(mockDbForTests.patients.find(p => p.id === 3)?.full_name).toBe('Trần Quốc Thanh')
    expect(mockDbForTests.conflicts.find(c => c.id === 2)?.resolution).toBe('TAKE_HIS')
    await waitFor(() => expect(screen.getByText('2 bản ghi')).toBeTruthy(), T)
    expect(screen.queryByText('Lệch dữ liệu #2 — Họ tên')).toBeNull()
  })

  it('KEEP_RIS là mặc định: xác nhận ngay thì không đổi dữ liệu bệnh nhân', async () => {
    setup()
    const before = mockDbForTests.patients.find(p => p.id === 2)?.date_of_birth
    const row = await rowOf('Ngày sinh')
    fireEvent.click(within(row).getByRole('button', { name: 'Xử lý' }))
    await screen.findByText('Lệch dữ liệu #1 — Ngày sinh', {}, T)
    const radios = screen.getAllByRole('radio') as HTMLInputElement[]
    expect(radios[0].checked).toBe(true)
    fireEvent.click(confirmButton())
    expect(await screen.findByText('• Dữ liệu bệnh nhân không thay đổi.', {}, T)).toBeTruthy()
    expect(mockDbForTests.conflicts.find(c => c.id === 1)?.resolution).toBe('KEEP_RIS')
    expect(mockDbForTests.patients.find(p => p.id === 2)?.date_of_birth).toBe(before)
  })

  it('MANUAL_EDIT giới tính: chỉ có Nam / Nữ; chưa chọn giá trị thì khóa nút, chọn "Nữ" thì lưu vào hồ sơ', async () => {
    setup()
    const row = await rowOf('Giới tính')
    fireEvent.click(within(row).getByRole('button', { name: 'Xử lý' }))
    await screen.findByText('Lệch dữ liệu #3 — Giới tính', {}, T)
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Nhập tay'))
    const select = screen.getByDisplayValue('Nữ') as HTMLSelectElement
    // Quyết định của nhóm (2026-12-23): hồ sơ chỉ ghi Nam hoặc Nữ — không còn "Khác" / "Không rõ".
    const offered = Array.from(select.options).filter(o => o.value !== '').map(o => [o.value, o.text])
    expect(offered).toEqual([['M', 'Nam'], ['F', 'Nữ']])
    expect(within(select).queryByText('Khác')).toBeNull()
    expect(within(select).queryByText('Không rõ')).toBeNull()

    fireEvent.change(select, { target: { value: '' } })
    expect(confirmButton().disabled).toBe(true)
    expect(confirmButton().title).toBe('Nhập giá trị muốn lưu')
    fireEvent.change(select, { target: { value: 'F' } })
    expect(confirmButton().disabled).toBe(false)
    fireEvent.click(confirmButton())
    expect(await screen.findByText('Đã xử lý lệch dữ liệu #3', {}, T)).toBeTruthy()
    expect(mockDbForTests.patients.find(p => p.id === 7)?.gender).toBe('F')
    expect(mockDbForTests.conflicts.find(c => c.id === 3)?.resolution).toBe('MANUAL_EDIT')
  })

  it('TAKE_HIS giới tính khi HIS gửi "O" (Khác): backend từ chối 422, lỗi hiện trong hộp thoại, hồ sơ giữ nguyên', async () => {
    mockDbForTests.conflicts.find(c => c.id === 3)!.his_value = 'O'
    setup()
    const row = await rowOf('Giới tính')
    fireEvent.click(within(row).getByRole('button', { name: 'Xử lý' }))
    await screen.findByText('Lệch dữ liệu #3 — Giới tính', {}, T)
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Lấy dữ liệu HIS'))
    fireEvent.click(confirmButton())
    expect(await screen.findByText(/Giá trị không hợp lệ\./, {}, T)).toBeTruthy()
    expect(mockDbForTests.patients.find(p => p.id === 7)?.gender).toBe('M')
    expect(mockDbForTests.conflicts.find(c => c.id === 3)?.resolution).toBe('PENDING')
  })

  it('MANUAL_EDIT ngày sinh hiện gợi ý định dạng; giá trị sai thì backend từ chối và lỗi hiện trong hộp thoại', async () => {
    setup()
    const row = await rowOf('Ngày sinh')
    fireEvent.click(within(row).getByRole('button', { name: 'Xử lý' }))
    await screen.findByText('Lệch dữ liệu #1 — Ngày sinh', {}, T)
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Nhập tay'))
    expect(screen.getByText(/Chỉ ghi phần chắc chắn/)).toBeTruthy()
    const input = screen.getByPlaceholderText('YYYY hoặc YYYY-MM hoặc YYYY-MM-DD')
    expect((input as HTMLInputElement).value).toBe('1952')
    fireEvent.change(input, { target: { value: 'không-phải-ngày' } })
    fireEvent.click(confirmButton())
    expect(await screen.findByText(/Giá trị không hợp lệ\./, {}, T)).toBeTruthy()
    expect(mockDbForTests.conflicts.find(c => c.id === 1)?.resolution).toBe('PENDING')
  })

  it('dòng vừa bị người khác xử lý thì báo 409 bằng câu dễ hiểu', async () => {
    setup()
    const row = await rowOf('Họ tên')
    fireEvent.click(within(row).getByRole('button', { name: 'Xử lý' }))
    await screen.findByText('Lệch dữ liệu #2 — Họ tên', {}, T)
    await resolveConflict(2, { resolution: 'KEEP_RIS', manual_value: null, note: null })
    fireEvent.click(confirmButton())
    expect(await screen.findByText(/vừa được người khác xử lý/, {}, T)).toBeTruthy()
  })

  it('lỗi không phải ApiError khi gửi thì báo không gọi được máy chủ', async () => {
    setup()
    const row = await rowOf('Họ tên')
    fireEvent.click(within(row).getByRole('button', { name: 'Xử lý' }))
    await screen.findByText('Lệch dữ liệu #2 — Họ tên', {}, T)
    failRequests(r => r.method === 'POST', new TypeError('network down'))
    fireEvent.click(confirmButton())
    expect(await screen.findByText('Không gọi được máy chủ, thử lại.', {}, T)).toBeTruthy()
  })

  it('không đọc được hồ sơ bệnh nhân thì hiện lý do trong hộp thoại', async () => {
    failRequests(r => r.path === '/patients/2', new ApiError(500, 'INTERNAL', 'Máy chủ lỗi'))
    setup()
    const row = await rowOf('Ngày sinh')
    fireEvent.click(within(row).getByRole('button', { name: 'Xử lý' }))
    expect(await screen.findByText('Không đọc được hồ sơ #2 (Máy chủ lỗi)', {}, T)).toBeTruthy()
  })

  it('dòng chưa gắn bệnh nhân, trường lạ hoặc HIS rỗng thì khóa các lựa chọn đổi dữ liệu', async () => {
    mockDbForTests.conflicts.push(
      { id: 90, patient_id: null, order_id: null, source: 'HIS', field_name: 'full_name', ris_value: 'A', his_value: 'B', detected_at: '2026-12-01T00:00:00Z', resolution: 'PENDING', resolved_by: null, resolved_at: null },
      { id: 91, patient_id: 1, order_id: null, source: 'MANUAL', field_name: 'blood_type', ris_value: 'A', his_value: 'O', detected_at: '2026-12-02T00:00:00Z', resolution: 'PENDING', resolved_by: null, resolved_at: null },
      { id: 92, patient_id: 1, order_id: null, source: 'HIS', field_name: 'phone', ris_value: '0900000000', his_value: null, detected_at: '2026-12-03T00:00:00Z', resolution: 'PENDING', resolved_by: null, resolved_at: null },
    )
    setup()

    // #92: HIS không có giá trị → chỉ khóa TAKE_HIS
    fireEvent.click(within(await rowOf('Điện thoại')).getByRole('button', { name: 'Xử lý' }))
    await screen.findByText('Lệch dữ liệu #92 — Điện thoại', {}, T)
    expect(screen.getByText('Bên HIS không có giá trị cho trường này.')).toBeTruthy()
    let radios = screen.getAllByRole('radio') as HTMLInputElement[]
    expect(radios.map(r => r.disabled)).toEqual([false, true, false])
    // Nhập tay: ô giá trị mặc định là giá trị RIS
    fireEvent.click(radios[2])
    expect((screen.getByDisplayValue('0900000000') as HTMLInputElement)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))

    // #91: trường backend chưa áp tự động được (hiện nguyên tên cột)
    fireEvent.click(within(await rowOf('blood_type')).getByRole('button', { name: 'Xử lý' }))
    await screen.findByText('Lệch dữ liệu #91 — blood_type', {}, T)
    expect(screen.getAllByText('Backend chưa áp tự động được trường "blood_type".')).toHaveLength(2)
    expect(within(screen.getByRole('dialog')).getByText('Người dùng sửa tay')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))

    // #90: chưa gắn bệnh nhân
    const unlinkedRow = (await screen.findAllByText('Chưa khớp bệnh nhân', {}, T))[0].closest('tr') as HTMLElement
    fireEvent.click(within(unlinkedRow).getByRole('button', { name: 'Xử lý' }))
    await screen.findByText('Lệch dữ liệu #90 — Họ tên', {}, T)
    expect(screen.getByText('Chưa khớp được bệnh nhân nào')).toBeTruthy()
    radios = screen.getAllByRole('radio') as HTMLInputElement[]
    expect(radios.map(r => r.disabled)).toEqual([false, true, true])
    // Bấm vào lựa chọn bị khóa không đổi lựa chọn hiện tại
    fireEvent.click(radios[1])
    expect(radios[0].checked).toBe(true)
  })

  it('bỏ lọc trạng thái thì thấy cả dòng đã xử lý; mở xem chỉ có nút Đóng', async () => {
    setup()
    await rowOf('Họ tên')
    await resolveConflict(2, { resolution: 'TAKE_HIS', manual_value: null, note: null })
    fireEvent.change(screen.getByLabelText('Trạng thái xử lý'), { target: { value: '' } })
    await waitFor(() => expect(screen.getByText('3 bản ghi')).toBeTruthy(), T)
    const row = await rowOf('Họ tên')
    expect(within(row).getByText('Lấy dữ liệu HIS')).toBeTruthy()
    expect(within(row).getByText(/KTV\. Kỹ Thuật \(demo\)/)).toBeTruthy()
    fireEvent.click(within(row).getByRole('button', { name: 'Xem' }))
    expect(await screen.findByText(/Đã xử lý\s+bởi KTV\. Kỹ Thuật \(demo\)/, {}, T)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Xác nhận' })).toBeNull()
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Đóng' }).at(-1)!)
    await waitFor(() => expect(screen.queryByText(/Đã xử lý\s+bởi/)).toBeNull(), T)
  })

  it('lọc theo trường, nguồn, sắp xếp: không còn dòng nào thì hiện trạng thái trống', async () => {
    setup()
    await rowOf('Họ tên')
    fireEvent.change(screen.getByLabelText('Trường lệch'), { target: { value: 'address' } })
    expect(await screen.findByText('Không có bản ghi lệch dữ liệu nào', {}, T)).toBeTruthy()
    expect(screen.getByText('0 bản ghi')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Trường lệch'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Nguồn phát hiện'), { target: { value: 'HIS' } })
    fireEvent.change(screen.getByLabelText('Sắp xếp'), { target: { value: 'detected_at:asc' } })
    await waitFor(() => {
      const fields = screen.getAllByRole('row').slice(1).map(r => r.querySelectorAll('td')[2]?.textContent)
      expect(fields).toEqual(['Ngày sinh', 'Họ tên', 'Giới tính'])
    }, T)
    fireEvent.change(screen.getByLabelText('Nguồn phát hiện'), { target: { value: 'MANUAL' } })
    expect(await screen.findByText('Không có bản ghi lệch dữ liệu nào', {}, T)).toBeTruthy()
  })

  it('nút "Tải lại" lấy dữ liệu mới từ máy chủ', async () => {
    setup()
    await rowOf('Họ tên')
    await resolveConflict(3, { resolution: 'KEEP_RIS', manual_value: null, note: null })
    expect(screen.getByText('3 bản ghi')).toBeTruthy()
    fireEvent.click(screen.getByTitle('Tải lại'))
    await waitFor(() => expect(screen.getByText('2 bản ghi')).toBeTruthy(), T)
  })

  it('bác sĩ lâm sàng không có quyền: không tải bảng, hiện lý do', async () => {
    setup('bslamsang')
    expect(await screen.findByText('Không đủ quyền xem danh sách lệch dữ liệu', {}, T)).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByText(/BS\. Lâm Sàng \(demo\)/)).toBeTruthy()
  })

  it('backend lỗi khi tải danh sách thì hiện lỗi và nút "Thử lại" tải lại được', async () => {
    const spy = failRequests(r => r.path === '/identity-conflicts', new ApiError(500, 'INTERNAL', 'Mất kết nối CSDL'))
    setup('admin')
    expect(await screen.findByText('Không tải được danh sách. Mất kết nối CSDL', {}, T)).toBeTruthy()
    spy.mockRestore()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText('3 bản ghi', {}, T)).toBeTruthy()
  })

  it('backend từ chối (403) thì nói rõ là backend từ chối', async () => {
    failRequests(r => r.path === '/identity-conflicts', new ApiError(403, 'FORBIDDEN', 'Không đủ quyền'))
    setup('admin')
    expect(await screen.findByText('Backend từ chối: Không đủ quyền', {}, T)).toBeTruthy()
  })

  it('nút "Đăng xuất" đăng xuất khỏi phiên', async () => {
    setup()
    await rowOf('Họ tên')
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }))
    // AutoLogin chỉ hiện trang khi đã đăng nhập → trang biến mất sau khi đăng xuất
    await waitFor(() => expect(screen.queryByText('Danh sách lệch dữ liệu HIS ↔ RIS')).toBeNull(), T)
  })
})
