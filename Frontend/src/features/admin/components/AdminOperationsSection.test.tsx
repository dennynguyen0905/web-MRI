import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { seedCount } from '@/test/seed'
import { renderWithProviders } from '@/test/renderWithProviders'
import { AdminPage } from '../pages/AdminPage'
import { AdminOperationsSection } from './AdminOperationsSection'

/*
 * Điều phối & khóa mềm: ADMIN giải phóng khóa đọc (T4), mở lại ca đã duyệt (T9), hủy ca chưa chụp (T10).
 * Dựng qua AdminPage để danh sách ca là dữ liệu thật và được nạp lại sau mỗi thao tác.
 */

const T = { timeout: 3000 }

const study = (id: number) => mockDbForTests.studies.find(s => s.id === id)!
const rowOf = (accession: string) => screen.getByText(accession).closest('tr') as HTMLElement

async function renderOps() {
  renderWithProviders(<AdminPage />, { username: 'admin', route: '/admin?section=operations', path: '/admin' })
  await screen.findByText('2026103000002', {}, T)
}

const reasonBox = () => screen.getByPlaceholderText(/Ghi rõ nguyên nhân nghiệp vụ/)

describe('AdminOperationsSection', () => {
  beforeEach(() => {
    resetMockState()
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('tab khóa mềm liệt kê ca READING (có nút T4) và ca APPROVING chỉ để giám sát', async () => {
    await renderOps()
    expect(screen.getByRole('button', { name: `Khóa mềm đang giữ (${seedCount('READING', 'APPROVING')})` })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Giải phóng khóa (T4)' })).toHaveLength(seedCount('READING'))
    expect(screen.getByText('2026103000001')).toBeTruthy() // ca APPROVING
    expect(within(rowOf('2026103000001')).queryByRole('button')).toBeNull()
    expect(within(rowOf('2026103000001')).getByText('Đang duyệt')).toBeTruthy()
    expect(screen.getByText(/treo phiên quá 30 phút/)).toBeTruthy()
  })

  it('T4 bắt buộc lý do; có lý do thì trả ca về UNREAD, bỏ người giữ khóa và nạp lại danh sách', async () => {
    const readingBefore = seedCount('READING')
    await renderOps()
    fireEvent.click(within(rowOf('2026103000002')).getByRole('button', { name: 'Giải phóng khóa (T4)' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Giải phóng khóa đọc ca 2026103000002')).toBeTruthy()
    expect(within(dialog).getByText('Lý do thực hiện *')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận T4' }))
    expect(await screen.findByText('Bắt buộc nhập lý do', {}, T)).toBeTruthy()
    expect(study(4).status).toBe('READING')

    fireEvent.change(reasonBox(), { target: { value: 'BS đọc nghỉ đột xuất' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận T4' }))
    expect(await screen.findByText('Đã thực hiện T4 cho ca 2026103000002', {}, T)).toBeTruthy()
    expect(study(4).status).toBe('UNREAD')
    expect(study(4).reading_user).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Giải phóng khóa (T4)' })).toHaveLength(readingBefore - 1), T)
  })

  it('T9 mở lại ca đã duyệt về READING', async () => {
    await renderOps()
    fireEvent.click(screen.getByRole('button', { name: /Mở lại ca đã duyệt · T9/ }))
    const row = rowOf('2026102900001')
    expect(within(row).getByText(/Duyệt: /)).toBeTruthy()
    fireEvent.click(within(row).getByRole('button', { name: 'Mở lại ca (T9)' }))
    fireEvent.change(reasonBox(), { target: { value: 'Đính chính kết luận' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận T9' }))
    expect(await screen.findByText('Đã thực hiện T9 cho ca 2026102900001', {}, T)).toBeTruthy()
    expect(study(1).status).toBe('READING')
  })

  it('T10 hủy ca chưa có ảnh; ca đã có UID chỉ chờ KTV xác nhận T2; ca chưa phân máy ghi rõ', async () => {
    study(8).study_instance_uid = '1.2.3.4.5.8'
    await renderOps()
    fireEvent.click(screen.getByRole('button', { name: /Ca chờ chụp \/ Hủy ca · T10/ }))

    expect(within(rowOf('2026103100003')).getByText('Đã có UID ảnh')).toBeTruthy()
    expect(within(rowOf('2026103100003')).getByText('Chờ KTV xác nhận nhận ảnh (T2)')).toBeTruthy()
    expect(within(rowOf('2026103100003')).queryByRole('button')).toBeNull()
    expect(within(rowOf('2026103100004')).getByText('Chưa phân máy')).toBeTruthy()

    fireEvent.click(within(rowOf('2026103100002')).getByRole('button', { name: 'Hủy ca (T10)' }))
    fireEvent.change(reasonBox(), { target: { value: 'Bệnh nhân không đến' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận T10' }))
    expect(await screen.findByText('Đã thực hiện T10 cho ca 2026103100002', {}, T)).toBeTruthy()
    expect(study(7).status).toBe('CANCELLED')
    await waitFor(() => expect(screen.queryByText('2026103100002')).toBeNull(), T)
  })

  it('máy chủ từ chối chuyển trạng thái thì báo thất bại và giữ hộp thoại', async () => {
    await renderOps()
    fireEvent.click(screen.getByRole('button', { name: /Ca chờ chụp \/ Hủy ca · T10/ }))
    fireEvent.click(within(rowOf('2026103100002')).getByRole('button', { name: 'Hủy ca (T10)' }))
    // Trong lúc hộp thoại đang mở, ca đã bị người khác chuyển sang APPROVED → T10 không còn hợp lệ.
    study(7).status = 'APPROVED'
    fireEvent.change(reasonBox(), { target: { value: 'Hủy thử' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận T10' }))
    expect(await screen.findByText('Thao tác T10 thất bại', {}, T)).toBeTruthy()
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Hủy' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('ô tìm kiếm lọc theo mã hồ sơ; không khớp thì cả hai bảng khóa hiện trạng thái rỗng', async () => {
    await renderOps()
    const search = screen.getByPlaceholderText('Tìm mã hồ sơ, mã BN, họ tên…')
    fireEvent.change(search, { target: { value: '2026120200001' } })
    expect(screen.getAllByRole('button', { name: 'Giải phóng khóa (T4)' })).toHaveLength(1)
    expect(screen.getByText('Không có ca nào đang ở trạng thái APPROVING')).toBeTruthy()

    fireEvent.change(search, { target: { value: 'khong-co-ca-nao' } })
    expect(screen.getByText('Không có ca READING nào đang giữ khóa')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Khóa mềm đang giữ (0)' })).toBeTruthy()
  })

  it('tab ban đầu reopen hiển thị bảng T9 và danh sách rỗng không có nút thao tác', () => {
    renderWithProviders(<AdminOperationsSection initialTab="reopen" allStudies={[]} onChanged={() => {}} />)
    expect(screen.getByText(/Mở lại ca đã duyệt để đính chính/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Mở lại ca đã duyệt · T9 (0)' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Mở lại ca (T9)' })).toBeNull()
  })
})
