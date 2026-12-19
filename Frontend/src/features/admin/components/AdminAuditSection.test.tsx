import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { login } from '@/features/auth/api/authApi'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { AdminUser } from '@/shared/lib/types'
import { renderWithProviders } from '@/test/renderWithProviders'
import { fetchAdminUsers } from '../api/adminApi'
import { AdminAuditSection } from './AdminAuditSection'

/* Nhật ký kiểm toán: lọc theo người/hành động/đối tượng/bệnh nhân, xem JSON trước/sau, phân trang, xuất CSV. */

const T = { timeout: 3000 }

async function seedUsers(): Promise<AdminUser[]> {
  await login('admin', DEMO_PASSWORD)
  return fetchAdminUsers()
}

const rows = () => screen.getAllByRole('row').slice(1)
const selects = () => screen.getAllByRole('combobox') as HTMLSelectElement[]

async function waitRowsLoaded() {
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Xem trước/sau' }).length).toBeGreaterThan(0), T)
}

describe('AdminAuditSection', () => {
  beforeEach(() => resetMockState())
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('liệt kê nhật ký mới nhất trước và lọc theo hành động CREATE', async () => {
    const users = await seedUsers()
    renderWithProviders(<AdminAuditSection users={users} />, { username: 'admin' })
    await waitRowsLoaded()
    // Dòng đầu là lượt đăng nhập vừa xong của admin (mới nhất).
    expect(within(rows()[0]).getByText('admin')).toBeTruthy()
    expect(within(rows()[0]).getByText('LOGIN')).toBeTruthy()

    fireEvent.change(selects()[1], { target: { value: 'CREATE' } })
    await waitFor(() => {
      const r = rows()
      expect(r.length).toBeGreaterThan(0)
      r.forEach(row => expect(within(row).getByText('CREATE')).toBeTruthy())
    }, T)
    expect(screen.getByText('IMAGING_ORDER #33')).toBeTruthy()
  })

  it('lọc theo người thao tác, đối tượng và ID bệnh nhân; không khớp thì hiện trạng thái rỗng', async () => {
    const users = await seedUsers()
    renderWithProviders(<AdminAuditSection users={users} />, { username: 'admin' })
    await waitRowsLoaded()

    fireEvent.change(selects()[0], { target: { value: '3' } }) // ktv
    await waitFor(() => rows().forEach(row => expect(within(row).getByText('ktv')).toBeTruthy()), T)

    fireEvent.change(selects()[0], { target: { value: '' } })
    fireEvent.change(selects()[2], { target: { value: 'STUDY' } })
    fireEvent.change(screen.getByPlaceholderText('Lọc theo ID bệnh nhân…'), { target: { value: '9' } })
    await waitFor(() => {
      expect(screen.getByText('STUDY #10')).toBeTruthy()
      rows().forEach(row => expect(within(row).getAllByText('9').length).toBeGreaterThan(0))
    }, T)

    fireEvent.change(selects()[2], { target: { value: 'AUDIT_LOG' } })
    expect(await screen.findByText('Không có dòng nhật ký kiểm toán nào khớp bộ lọc', {}, T)).toBeTruthy()
    expect(screen.getByText(/Tổng cộng/).textContent).toContain('0 bản ghi')
  })

  it('xem chi tiết hiển thị JSON trước/sau đã định dạng và đóng lại được', async () => {
    const users = await seedUsers()
    renderWithProviders(<AdminAuditSection users={users} />, { username: 'admin' })
    await waitRowsLoaded()
    fireEvent.change(selects()[2], { target: { value: 'STUDY' } })
    fireEvent.change(screen.getByPlaceholderText('Lọc theo ID bệnh nhân…'), { target: { value: '9' } })
    const row = (await screen.findByText('STUDY #10', {}, T)).closest('tr') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Xem trước/sau' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/Chi tiết bản ghi kiểm toán #3/)).toBeTruthy()
    const pres = dialog.querySelectorAll('pre')
    expect(pres[0].textContent).toBe(JSON.stringify({ status: 'SCHEDULED' }, null, 2))
    expect(pres[1].textContent).toContain('"transition": "T2"')
    expect(within(dialog).getByText('10.10.4.21')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('bản ghi không có before_value hiện dấu gạch', async () => {
    const users = await seedUsers()
    renderWithProviders(<AdminAuditSection users={users} />, { username: 'admin' })
    await waitRowsLoaded()
    fireEvent.click(screen.getAllByRole('button', { name: 'Xem trước/sau' })[0]) // LOGIN của admin
    const pres = screen.getByRole('dialog').querySelectorAll('pre')
    expect(pres[0].textContent).toBe('—')
    expect(pres[1].textContent).toContain('"ADMIN"')
  })

  it('phân trang 20 dòng/trang khi có nhiều bản ghi', async () => {
    const users = await seedUsers()
    // 15 lần đăng nhập sai → thêm 15 dòng LOGIN_FAILED, tổng vượt 20.
    await Promise.all(Array.from({ length: 15 }, () => login('ktv', 'sai-mat-khau').catch(() => null)))
    renderWithProviders(<AdminAuditSection users={users} />, { username: 'admin' })
    await waitRowsLoaded()
    expect(rows().length).toBe(20)
    expect(screen.getByText(/Trang 1\/2/)).toBeTruthy()
    const prev = screen.getByRole('button', { name: 'Trang trước' }) as HTMLButtonElement
    expect(prev.disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }))
    await waitFor(() => expect(screen.getByText(/Trang 2\/2/)).toBeTruthy(), T)
    await waitFor(() => expect(rows().length).toBeLessThan(20), T)
    expect((screen.getByRole('button', { name: 'Trang sau' }) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Trang trước' }))
    await waitFor(() => expect(rows().length).toBe(20), T)
  })

  it('Xuất CSV tạo file có BOM, tiêu đề và thoát dấu phẩy/ngoặc kép; trang rỗng thì cảnh báo', async () => {
    const blobs: Blob[] = []
    const createUrl = vi.fn((b: Blob) => { blobs.push(b); return 'blob:mock' })
    Object.defineProperty(URL, 'createObjectURL', { value: createUrl, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    const users = await seedUsers()
    renderWithProviders(<AdminAuditSection users={users} />, { username: 'admin' })
    await waitRowsLoaded()
    fireEvent.change(selects()[2], { target: { value: 'STUDY' } })
    fireEvent.change(screen.getByPlaceholderText('Lọc theo ID bệnh nhân…'), { target: { value: '9' } })
    await screen.findByText('STUDY #10', {}, T)
    const count = rows().length

    fireEvent.click(screen.getByRole('button', { name: 'Xuất CSV trang này' }))
    expect(await screen.findByText(`Đã xuất ${count} dòng nhật ký kiểm toán ra CSV`, {}, T)).toBeTruthy()
    expect(clickSpy).toHaveBeenCalled()
    expect(blobs).toHaveLength(1)
    const text = await new Promise<string>(resolve => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.readAsText(blobs[0])
    })
    const lines = text.replace(/^\uFEFF/, '').split('\r\n')
    expect(lines[0]).toBe('ID,Thời gian,Tài khoản,Hành động,Đối tượng,ID đối tượng,ID bệnh nhân,IP,Trước,Sau')
    expect(text).toContain('"{""status"":""SCHEDULED""}"')
    expect(lines.filter(Boolean)).toHaveLength(count + 1)

    fireEvent.change(selects()[2], { target: { value: 'AUDIT_LOG' } })
    await screen.findByText('Không có dòng nhật ký kiểm toán nào khớp bộ lọc', {}, T)
    fireEvent.click(screen.getByRole('button', { name: 'Xuất CSV trang này' }))
    expect(await screen.findByText('Không có dữ liệu để xuất', {}, T)).toBeTruthy()
    expect(blobs).toHaveLength(1)
  })

  it('tài khoản không phải ADMIN thì hiện lỗi từ máy chủ; Làm mới gọi lại', async () => {
    renderWithProviders(<AdminAuditSection users={[]} />, { username: 'ktv' })
    expect(await screen.findByText('Chức năng này chỉ dành cho Quản trị hệ thống (ADMIN).', {}, T)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }))
    await waitFor(() => expect((screen.getByRole('button', { name: 'Làm mới' }) as HTMLButtonElement).disabled).toBe(false), T)
    expect(screen.getByText('Chức năng này chỉ dành cho Quản trị hệ thống (ADMIN).')).toBeTruthy()
  })
})
