import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { seedCount } from '@/test/seed'
import { renderWithProviders } from '@/test/renderWithProviders'
import { AdminPage } from './AdminPage'

/* Trang quản trị: điều hướng giữa 7 mục bằng ?section=, nạp dữ liệu thật từ mock server, xử lý lỗi tải. */

const T = { timeout: 3000 }

function renderAdmin(section?: string, username: 'admin' | 'bslamsang' = 'admin') {
  const route = section ? `/admin?section=${section}` : '/admin'
  return renderWithProviders(<AdminPage />, { username, route, path: '/admin' })
}

const heading = () => screen.getByRole('heading', { level: 1 })

function sidebarButton(label: string): HTMLElement {
  const nav = screen.getByRole('navigation')
  return within(nav).getByRole('button', { name: new RegExp(label) })
}

describe('AdminPage', () => {
  beforeEach(() => {
    resetMockState()
    // Dịch vụ NeuroView không chạy trong test: giả lập lỗi mạng để thẻ AI ở trạng thái OFFLINE.
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('mặc định mở Tổng quan hệ thống, hiện số xung đột chờ và huy hiệu ở thanh bên', async () => {
    renderAdmin()
    expect(await screen.findByText('Chờ đối chiếu', {}, T)).toBeTruthy()
    expect(heading().textContent).toBe('Tổng quan hệ thống')
    // 3 lệch HIS-RIS PENDING trong seed → huy hiệu đỏ trên mục Đối chiếu.
    expect(within(sidebarButton('Đối chiếu HIS')).getByText('3')).toBeTruthy()
    // Khóa mềm = số ca READING + APPROVING.
    expect(within(sidebarButton('Điều phối')).getByText(String(seedCount('READING', 'APPROVING')))).toBeTruthy()
    expect(screen.getByText('MOCK')).toBeTruthy()
    expect(screen.getByText('Quản trị viên (demo)')).toBeTruthy()
  })

  it('section không hợp lệ thì quay về tổng quan', async () => {
    renderAdmin('khong-co')
    await screen.findByText('Chờ đối chiếu', {}, T)
    expect(heading().textContent).toBe('Tổng quan hệ thống')
  })

  it('bấm thanh bên chuyển lần lượt qua các mục quản trị', async () => {
    renderAdmin()
    await screen.findByText('Chờ đối chiếu', {}, T)

    fireEvent.click(sidebarButton('Tài khoản & RBAC'))
    expect(heading().textContent).toBe('Tài khoản & RBAC')
    expect(await screen.findByText('Tạo tài khoản mới', {}, T)).toBeTruthy()

    fireEvent.click(sidebarButton('Danh mục & Hạ tầng'))
    expect(heading().textContent).toBe('Danh mục & Hạ tầng')
    expect(screen.getByText('Thêm Khoa / Nhóm')).toBeTruthy()

    fireEvent.click(sidebarButton('Điều phối'))
    expect(heading().textContent).toBe('Điều phối & Khóa mềm')
    expect(screen.getByText(/Ca đang giữ khóa đọc/)).toBeTruthy()

    fireEvent.click(sidebarButton('Đối chiếu HIS'))
    expect(heading().textContent).toBe('Đối chiếu HIS – RIS')
    expect((await screen.findAllByText('Đối chiếu & Xử lý', {}, T)).length).toBe(3)

    fireEvent.click(sidebarButton('Nhật ký kiểm toán'))
    expect(heading().textContent).toBe('Nhật ký kiểm toán')
    expect(screen.getByText('Xuất CSV trang này')).toBeTruthy()

    fireEvent.click(sidebarButton('Cấu hình hệ thống'))
    expect(heading().textContent).toBe('Cấu hình hệ thống')
    expect(screen.getByText('Lưu cấu hình hệ thống')).toBeTruthy()
  })

  it('thẻ Buồng & Giường trên tổng quan mở thẳng tab sơ đồ buồng', async () => {
    renderAdmin()
    await screen.findByText('Chờ đối chiếu', {}, T)
    fireEvent.click(screen.getByText('Buồng & Giường nội trú'))
    expect(heading().textContent).toBe('Danh mục & Hạ tầng')
    expect(await screen.findByText('Buồng 201', {}, T)).toBeTruthy()
    expect(screen.getByText('Thêm buồng mới')).toBeTruthy()
  })

  it('thẻ Máy chụp CĐHA mở tab máy chụp, thẻ Khóa mềm mở tab khóa', async () => {
    renderAdmin()
    await screen.findByText('Chờ đối chiếu', {}, T)
    fireEvent.click(screen.getByText('Máy chụp CĐHA'))
    expect(await screen.findByText('Thêm máy chụp', {}, T)).toBeTruthy()

    fireEvent.click(sidebarButton('Tổng quan'))
    await screen.findByText('Chờ đối chiếu', {}, T)
    fireEvent.click(screen.getByText('Khóa mềm đang giữ'))
    expect(heading().textContent).toBe('Điều phối & Khóa mềm')
  })

  it('sau khi quản trị viên xử lý xung đột, huy hiệu thanh bên giảm theo dữ liệu nạp lại', async () => {
    renderAdmin('conflicts')
    const buttons = await screen.findAllByText('Đối chiếu & Xử lý', {}, T)
    await waitFor(() => expect(within(sidebarButton('Đối chiếu HIS')).getByText('3')).toBeTruthy(), T)
    fireEvent.click(buttons[0])
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận quyết định' }))
    await waitFor(() => expect(within(sidebarButton('Đối chiếu HIS')).getByText('2')).toBeTruthy(), T)
  })

  it('nút Làm mới nạp lại dữ liệu, nút Giám sát Worklist rời trang quản trị', async () => {
    renderAdmin()
    await screen.findByText('Chờ đối chiếu', {}, T)
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới' }))
    expect(screen.getByRole('button', { name: 'Đang tải…' })).toBeTruthy()
    await screen.findByRole('button', { name: 'Làm mới' }, T)

    fireEvent.click(screen.getByRole('button', { name: 'Giám sát Worklist' }))
    expect(screen.getByTestId('navigated-away')).toBeTruthy()
  })

  it('Đăng xuất thì dọn phiên và gỡ giao diện quản trị', async () => {
    renderAdmin()
    await screen.findByText('Chờ đối chiếu', {}, T)
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }))
    await waitFor(() => expect(screen.queryByText('Trung tâm Quản trị Hệ thống')).toBeNull(), T)
  })

  it('tài khoản không phải ADMIN thì hiện cảnh báo không tải được dữ liệu quản trị', async () => {
    renderAdmin(undefined, 'bslamsang')
    expect(await screen.findByText(/Không tải được một phần dữ liệu quản trị:/, {}, T)).toBeTruthy()
  })
})
