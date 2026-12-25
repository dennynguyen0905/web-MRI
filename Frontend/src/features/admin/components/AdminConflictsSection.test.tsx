import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { renderWithProviders } from '@/test/renderWithProviders'
import { AdminConflictsSection } from './AdminConflictsSection'

/* Đối chiếu HIS – RIS: danh sách lệch PENDING, ba phương án KEEP_RIS / TAKE_HIS / MANUAL_EDIT ghi vào hồ sơ bệnh nhân. */

const T = { timeout: 3000 }

const rowOf = (id: number) => screen.getByText(`#${id}`).closest('tr') as HTMLElement
const conflict = (id: number) => mockDbForTests.conflicts.find(c => c.id === id)!
const patient = (id: number) => mockDbForTests.patients.find(p => p.id === id)!

async function renderSection(username: 'admin' | 'ktv' | 'bslamsang' = 'admin') {
  const onResolved = vi.fn()
  renderWithProviders(<AdminConflictsSection onResolved={onResolved} />, { username })
  return onResolved
}

async function openResolve(id: number) {
  await screen.findByText(`#${id}`, {}, T)
  fireEvent.click(within(rowOf(id)).getByRole('button', { name: 'Đối chiếu & Xử lý' }))
  return screen.getByRole('dialog')
}

const confirm = () => fireEvent.click(screen.getByRole('button', { name: 'Xác nhận quyết định' }))

describe('AdminConflictsSection', () => {
  beforeEach(() => resetMockState())
  afterEach(() => cleanup())

  it('liệt kê 3 lệch PENDING của seed với nhãn trường tiếng Việt và giá trị RIS/HIS', async () => {
    await renderSection()
    await screen.findByText('#1', {}, T)
    expect(screen.getAllByRole('button', { name: 'Đối chiếu & Xử lý' })).toHaveLength(3)
    expect(within(rowOf(1)).getByText('Ngày / năm sinh')).toBeTruthy()
    expect(within(rowOf(1)).getByText('1958')).toBeTruthy()
    expect(within(rowOf(1)).getByText('1952')).toBeTruthy()
    expect(within(rowOf(2)).getByText('Họ và tên')).toBeTruthy()
    expect(within(rowOf(3)).getByText('Giới tính')).toBeTruthy()
    expect(within(rowOf(2)).getByText('BN ID: 3 · Chỉ định: 3')).toBeTruthy()
    expect(within(rowOf(1)).getByText('BN ID: 2 · Chỉ định: —')).toBeTruthy()
  })

  it('TAKE_HIS (mặc định) ghi đè họ tên bệnh nhân, ghi người xử lý và bỏ khỏi danh sách chờ', async () => {
    const onResolved = await renderSection()
    const dialog = await openResolve(2)
    expect(within(dialog).getByText(/Đối chiếu lệch định danh #2 — Họ và tên/)).toBeTruthy()
    fireEvent.change(within(dialog).getByPlaceholderText(/Đã xác nhận với bộ phận tiếp nhận/), { target: { value: '  Đối chiếu thẻ BHYT  ' } })
    confirm()

    expect(await screen.findByText('Đã xử lý xung đột #2', {}, T)).toBeTruthy()
    expect(onResolved).toHaveBeenCalledTimes(1)
    expect(conflict(2).resolution).toBe('TAKE_HIS')
    expect(conflict(2).resolved_by?.username).toBe('admin')
    expect(patient(3).full_name).toBe('Trần Quốc Thanh')
    await waitFor(() => expect(screen.queryByText('#2')).toBeNull(), T)
    expect(screen.getAllByRole('button', { name: 'Đối chiếu & Xử lý' })).toHaveLength(2)
  })

  it('KEEP_RIS giữ nguyên hồ sơ; bộ lọc "Tất cả trạng thái" hiện bản đã chốt kèm người xử lý', async () => {
    await renderSection()
    const dialog = await openResolve(3)
    fireEvent.click(within(dialog).getByLabelText(/Giữ nguyên dữ liệu RIS/))
    confirm()
    await screen.findByText('Đã xử lý xung đột #3', {}, T)
    expect(conflict(3).resolution).toBe('KEEP_RIS')
    expect(patient(7).gender).toBe('M')

    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: '' } })
    await waitFor(() => expect(within(rowOf(3)).getByText('Giữ dữ liệu RIS')).toBeTruthy(), T)
    expect(within(rowOf(3)).getByText('Đã chốt')).toBeTruthy()
    expect(within(rowOf(3)).getByText(/Quản trị viên \(demo\) ·/)).toBeTruthy()
    expect(within(rowOf(1)).getByText('Chờ xử lý')).toBeTruthy()

    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'KEEP_RIS' } })
    await waitFor(() => expect(screen.queryByText('#1')).toBeNull(), T)
    expect(screen.getByText('#3')).toBeTruthy()
  })

  it('MANUAL_EDIT: để trống bị chặn, giá trị sai báo lỗi máy chủ, giá trị đúng cập nhật năm sinh', async () => {
    const onResolved = await renderSection()
    const dialog = await openResolve(1)
    fireEvent.click(within(dialog).getByLabelText(/Nhập giá trị chuẩn thủ công/))
    const input = within(dialog).getByPlaceholderText('YYYY, YYYY-MM hoặc YYYY-MM-DD') as HTMLInputElement
    // Mặc định điền sẵn giá trị HIS.
    expect(input.value).toBe('1952')

    fireEvent.change(input, { target: { value: '   ' } })
    confirm()
    expect(await screen.findByText('Thiếu giá trị sửa thủ công', {}, T)).toBeTruthy()
    expect(conflict(1).resolution).toBe('PENDING')

    fireEvent.change(input, { target: { value: 'abc' } })
    confirm()
    expect(await screen.findByText('Không xử lý được xung đột', {}, T)).toBeTruthy()
    expect(conflict(1).resolution).toBe('PENDING')
    expect(screen.getByRole('dialog')).toBeTruthy()

    fireEvent.change(input, { target: { value: '1953' } })
    confirm()
    expect(await screen.findByText('Đã xử lý xung đột #1', {}, T)).toBeTruthy()
    expect(conflict(1).resolution).toBe('MANUAL_EDIT')
    expect(patient(2).date_of_birth?.startsWith('1953')).toBe(true)
    expect(onResolved).toHaveBeenCalledTimes(1)
  })

  it('trường không có nhãn và giá trị rỗng: hiện tên trường gốc, "(trống)" và lỗi khi TAKE_HIS', async () => {
    mockDbForTests.conflicts.push({
      id: 99, patient_id: 2, order_id: null, source: 'MANUAL', field_name: 'email',
      ris_value: null, his_value: null, detected_at: '2026-11-06T03:00:00Z',
      resolution: 'PENDING', resolved_by: null, resolved_at: null,
    })
    await renderSection()
    await screen.findByText('#99', {}, T)
    expect(within(rowOf(99)).getAllByText('email').length).toBeGreaterThan(0)
    expect(within(rowOf(99)).getAllByText('(trống)')).toHaveLength(2)

    const dialog = await openResolve(99)
    expect(within(dialog).getByText(/#99 — email/)).toBeTruthy()
    expect(within(dialog).getByLabelText(/Nhập giá trị chuẩn thủ công/)).toBeTruthy()
    fireEvent.click(within(dialog).getByLabelText(/Nhập giá trị chuẩn thủ công/))
    expect((within(dialog).getByPlaceholderText('Nhập giá trị chính xác…') as HTMLInputElement).value).toBe('')
    fireEvent.click(within(dialog).getByLabelText(/Cập nhật theo HIS/))
    confirm()
    expect(await screen.findByText('Không xử lý được xung đột', {}, T)).toBeTruthy()
    expect(screen.getByText(/không có giá trị HIS/)).toBeTruthy()

    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Hủy' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    // Lọc nguồn MANUAL chỉ còn bản ghi này; nguồn HIS thì không có nó.
    fireEvent.change(screen.getAllByRole('combobox')[1], { target: { value: 'MANUAL' } })
    await waitFor(() => expect(screen.queryByText('#1')).toBeNull(), T)
    expect(screen.getByText('#99')).toBeTruthy()
  })

  it('không còn lệch nào khớp bộ lọc thì hiện trạng thái rỗng', async () => {
    await renderSection()
    await screen.findByText('#1', {}, T)
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: 'MANUAL_EDIT' } })
    expect(await screen.findByText('Không có bản ghi xung đột nào trong bộ lọc này', {}, T)).toBeTruthy()
  })

  it('KTV cũng xem được danh sách lệch; bác sĩ lâm sàng bị từ chối với thông báo lỗi', async () => {
    await renderSection('ktv')
    expect(await screen.findByText('#1', {}, T)).toBeTruthy()
    cleanup()

    await renderSection('bslamsang')
    expect(await screen.findByText('Chỉ ADMIN hoặc TECHNICIAN được xem/xử lý lệch dữ liệu.', {}, T)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }))
    await waitFor(() => expect((screen.getByRole('button', { name: 'Làm mới' }) as HTMLButtonElement).disabled).toBe(false), T)
  })
})
