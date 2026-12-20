import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { login } from '@/features/auth/api/authApi'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { PERMISSION_META } from '@/shared/lib/auth'
import type { AdminUser } from '@/shared/lib/types'
import { renderWithProviders } from '@/test/renderWithProviders'
import { fetchAdminUsers } from '../api/adminApi'
import { AdminPage } from '../pages/AdminPage'
import { AdminUsersSection } from './AdminUsersSection'

/* Tài khoản & RBAC: lọc danh sách, khóa/mở khóa, tạo/sửa tài khoản (cảnh báo SoD), đặt lại mật khẩu, ma trận quyền. */

const T = { timeout: 3000 }

async function renderUsers() {
  renderWithProviders(<AdminPage />, { username: 'admin', route: '/admin?section=users', path: '/admin' })
  await screen.findByText('bscdha2 · bscdha2@vr-ris.local', {}, T)
}

const rowOf = (username: string) =>
  screen.getByText(new RegExp(`^${username}( · |$)`)).closest('tr') as HTMLElement
const bodyRows = () => screen.getAllByRole('row').slice(1)
const dialog = () => screen.getByRole('dialog')
const dField = (label: RegExp) => within(dialog()).getByLabelText(label) as HTMLInputElement
const roleBox = (role: string) => within(dialog()).getByLabelText(new RegExp(`\\(${role}\\)`)) as HTMLInputElement

describe('AdminUsersSection', () => {
  beforeEach(() => {
    resetMockState()
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('liệt kê 7 tài khoản seed; tài khoản đang đăng nhập gắn nhãn "Bạn" và không tự khóa được', async () => {
    await renderUsers()
    expect(screen.getByRole('button', { name: 'Danh sách tài khoản (7)' })).toBeTruthy()
    expect(bodyRows()).toHaveLength(7)
    const self = rowOf('admin')
    expect(within(self).getByText('Bạn')).toBeTruthy()
    expect((within(self).getByRole('button', { name: 'Khóa' }) as HTMLButtonElement).disabled).toBe(true)
    expect(within(rowOf('bslamsang')).getByText('Nội tổng hợp (NOI)')).toBeTruthy()
    expect(within(rowOf('bslamsang')).getByText('Lâm sàng')).toBeTruthy()
  })

  it('lọc theo từ khóa, vai trò, khoa và trạng thái', async () => {
    await renderUsers()
    const [roleSel, deptSel, statusSel] = screen.getAllByRole('combobox') as HTMLSelectElement[]
    const search = screen.getByPlaceholderText('Tìm tên đăng nhập, họ tên, email…')

    fireEvent.change(search, { target: { value: 'CĐHA' } })
    expect(bodyRows()).toHaveLength(2)
    fireEvent.change(search, { target: { value: 'bsduyet2@' } })
    expect(bodyRows()).toHaveLength(1)
    fireEvent.change(search, { target: { value: '' } })

    fireEvent.change(roleSel, { target: { value: 'APPROVER' } })
    expect(bodyRows()).toHaveLength(2)
    fireEvent.change(roleSel, { target: { value: '' } })

    fireEvent.change(deptSel, { target: { value: '7' } })
    expect(bodyRows()).toHaveLength(1)
    expect(rowOf('bslamsang')).toBeTruthy()
    fireEvent.change(deptSel, { target: { value: '' } })

    fireEvent.change(statusSel, { target: { value: 'ACTIVE' } })
    expect(bodyRows()).toHaveLength(7)
    fireEvent.change(statusSel, { target: { value: 'LOCKED' } })
    expect(screen.getByText('Không tìm thấy tài khoản phù hợp')).toBeTruthy()
  })

  it('khóa rồi mở khóa tài khoản KTV; tài khoản bị khóa không đăng nhập được', async () => {
    await renderUsers()
    fireEvent.click(within(rowOf('ktv')).getByRole('button', { name: 'Khóa' }))
    expect(await screen.findByText('Đã khóa tài khoản ktv', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(rowOf('ktv')).getByText('Đã khóa')).toBeTruthy(), T)
    // Chỉ khóa tài khoản thì không được làm mất email (trước đây mock xóa email vì nhận khóa `undefined`).
    expect(screen.getByText('ktv · ktv@vr-ris.local')).toBeTruthy()

    const [, , statusSel] = screen.getAllByRole('combobox') as HTMLSelectElement[]
    fireEvent.change(statusSel, { target: { value: 'LOCKED' } })
    expect(bodyRows()).toHaveLength(1)
    fireEvent.change(statusSel, { target: { value: 'ALL' } })

    fireEvent.click(within(rowOf('ktv')).getByRole('button', { name: 'Mở khóa' }))
    expect(await screen.findByText('Đã mở khóa tài khoản ktv', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(rowOf('ktv')).getByText('Đang hoạt động')).toBeTruthy(), T)
  })

  it('tạo tài khoản: chặn thiếu tên/mật khẩu ngắn/thiếu họ tên, cảnh báo SoD, tạo thành công và báo trùng', async () => {
    await renderUsers()
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản mới' }))
    expect(within(dialog()).getByText('Tạo tài khoản nhân sự mới')).toBeTruthy()
    expect(roleBox('CLINICIAN').checked).toBe(true)
    const submit = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Tạo tài khoản' }))

    fireEvent.change(dField(/^Tên đăng nhập/), { target: { value: 'bscdha3' } })
    fireEvent.change(dField(/^Mật khẩu khởi tạo/), { target: { value: '1234567' } })
    submit()
    expect(await screen.findByText('• Tên đăng nhập không được trống và mật khẩu tối thiểu 8 ký tự.', {}, T)).toBeTruthy()

    fireEvent.change(dField(/^Mật khẩu khởi tạo/), { target: { value: '12345678' } })
    submit()
    expect(await screen.findByText('• Nhập họ tên và chọn ít nhất một vai trò RBAC.', {}, T)).toBeTruthy()

    fireEvent.change(dField(/^Họ và tên/), { target: { value: 'BS. CĐHA Ba' } })
    fireEvent.change(dField(/^Email công vụ/), { target: { value: 'bscdha3@vr-ris.local' } })
    fireEvent.change(dField(/^Khoa \/ Nhóm trực thuộc/), { target: { value: '4' } })
    fireEvent.click(roleBox('CLINICIAN'))
    fireEvent.click(roleBox('RADIOLOGIST'))
    expect(within(dialog()).queryByText(/Cảnh báo Phân tách Nhiệm vụ/)).toBeNull()
    fireEvent.click(roleBox('APPROVER'))
    expect(within(dialog()).getByText(/Cảnh báo Phân tách Nhiệm vụ/)).toBeTruthy()
    fireEvent.click(roleBox('APPROVER'))
    submit()

    expect(await screen.findByText('Đã tạo tài khoản bscdha3', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(rowOf('bscdha3')).getByText('MRI (CDHA_MR)')).toBeTruthy(), T)
    expect(within(rowOf('bscdha3')).getByText('BS CĐHA')).toBeTruthy()
    // Đăng nhập được bằng mật khẩu khởi tạo.
    await expect(login('bscdha3', '12345678')).resolves.toBeTruthy()
  })

  it('tạo trùng tên đăng nhập thì báo lỗi từ máy chủ và giữ hộp thoại', async () => {
    await renderUsers()
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản mới' }))
    fireEvent.change(dField(/^Tên đăng nhập/), { target: { value: 'ktv' } })
    fireEvent.change(dField(/^Mật khẩu khởi tạo/), { target: { value: '12345678' } })
    fireEvent.change(dField(/^Họ và tên/), { target: { value: 'KTV trùng' } })
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Tạo tài khoản' }))
    expect(await screen.findByText('Không lưu được tài khoản', {}, T)).toBeTruthy()
    expect(screen.getByText("• Tên đăng nhập 'ktv' đã tồn tại.")).toBeTruthy()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Hủy' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('sửa quyền: đổi họ tên, bỏ khoa, thêm vai trò; bỏ hết vai trò thì bị chặn', async () => {
    await renderUsers()
    fireEvent.click(within(rowOf('bscdha')).getByRole('button', { name: 'Sửa quyền' }))
    expect(within(dialog()).getByText('Cập nhật tài khoản: bscdha')).toBeTruthy()
    expect(dField(/^Tên đăng nhập/).disabled).toBe(true)
    expect(dField(/^Khoa \/ Nhóm trực thuộc/).value).toBe('1')

    fireEvent.click(roleBox('RADIOLOGIST'))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Lưu thay đổi' }))
    expect(await screen.findByText('• Nhập họ tên và chọn ít nhất một vai trò RBAC.', {}, T)).toBeTruthy()

    fireEvent.click(roleBox('RADIOLOGIST'))
    fireEvent.click(roleBox('TECHNICIAN'))
    fireEvent.change(dField(/^Họ và tên/), { target: { value: 'BS. CĐHA Đổi Tên' } })
    fireEvent.change(dField(/^Email công vụ/), { target: { value: '' } })
    fireEvent.change(dField(/^Khoa \/ Nhóm trực thuộc/), { target: { value: '' } })
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Lưu thay đổi' }))

    expect(await screen.findByText('Đã cập nhật tài khoản bscdha', {}, T)).toBeTruthy()
    await waitFor(() => expect(screen.getByText('BS. CĐHA Đổi Tên')).toBeTruthy(), T)
    const row = screen.getByText('BS. CĐHA Đổi Tên').closest('tr') as HTMLElement
    expect(within(row).getByText('Toàn viện')).toBeTruthy()
    expect(within(row).getByText('KTV')).toBeTruthy()
    expect(within(row).getByText('BS CĐHA')).toBeTruthy()
    expect(within(row).getByText(/^bscdha$/)).toBeTruthy() // email đã xóa
  })

  it('sửa chính mình: ô vai trò bị khóa; bỏ đánh dấu hoạt động thì máy chủ chặn tự khóa', async () => {
    await renderUsers()
    fireEvent.click(within(rowOf('admin')).getByRole('button', { name: 'Sửa quyền' }))
    expect(within(dialog()).getByText(/Không thể tự đổi vai trò của chính bạn/)).toBeTruthy()
    expect(roleBox('ADMIN').disabled).toBe(true)
    expect(roleBox('ADMIN').checked).toBe(true)

    fireEvent.click(within(dialog()).getByLabelText('Tài khoản đang hoạt động'))
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Lưu thay đổi' }))
    expect(await screen.findByText('Không lưu được tài khoản', {}, T)).toBeTruthy()
    expect(screen.getByText(/Không thể tự khóa tài khoản/)).toBeTruthy()
  })

  it('đặt lại mật khẩu: dưới 8 ký tự bị chặn, hợp lệ thì đăng nhập bằng mật khẩu mới', async () => {
    await renderUsers()
    fireEvent.click(within(rowOf('ktv')).getByRole('button', { name: 'Đặt lại MK' }))
    expect(within(dialog()).getByText('Đặt lại mật khẩu: ktv')).toBeTruthy()
    const pwd = dField(/^Mật khẩu mới/)
    fireEvent.change(pwd, { target: { value: 'ngan' } })
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cập nhật mật khẩu' }))
    expect(await screen.findByText('Mật khẩu chưa đạt chuẩn', {}, T)).toBeTruthy()

    fireEvent.change(pwd, { target: { value: 'matkhaumoi1' } })
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cập nhật mật khẩu' }))
    expect(await screen.findByText('Đã đặt lại mật khẩu cho ktv', {}, T)).toBeTruthy()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), T)
    await expect(login('ktv', 'matkhaumoi1')).resolves.toBeTruthy()
  })

  it('ma trận RBAC hiển thị đủ quyền × 5 vai trò, ẩn nút tạo tài khoản', async () => {
    await renderUsers()
    fireEvent.click(screen.getByRole('button', { name: /Ma trận phân quyền RBAC/ }))
    expect(screen.getByText(/Ma trận Phân quyền Chuẩn Y tế/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Tạo tài khoản mới' })).toBeNull()
    expect(bodyRows()).toHaveLength(Object.keys(PERMISSION_META).length)
    expect(screen.getAllByRole('columnheader')).toHaveLength(6)
    fireEvent.click(screen.getByRole('button', { name: /Danh sách tài khoản/ }))
    expect(screen.getByRole('button', { name: 'Tạo tài khoản mới' })).toBeTruthy()
  })

  it('tài khoản không còn tồn tại: khóa và đặt lại mật khẩu đều báo lỗi', async () => {
    await login('admin', 'x').catch(() => null)
    const ghost: AdminUser = {
      id: 999, username: 'ghost', fullName: 'Người Đã Xóa', email: null, departmentId: 42,
      isActive: true, createdAt: '2026-10-25T08:00:00Z', roles: ['TECHNICIAN'],
    }
    renderWithProviders(<AdminUsersSection users={[ghost]} departments={[]} onChanged={() => {}} />, { username: 'admin' })
    await screen.findByText('Người Đã Xóa', {}, T)
    // Khoa không có trong danh mục → hiện "Toàn viện".
    expect(screen.getByText('Toàn viện')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Khóa' }))
    expect(await screen.findByText('Không đổi được trạng thái tài khoản', {}, T)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại MK' }))
    fireEvent.change(dField(/^Mật khẩu mới/), { target: { value: 'matkhaumoi1' } })
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Cập nhật mật khẩu' }))
    expect(await screen.findByText('Không đặt lại được mật khẩu', {}, T)).toBeTruthy()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Hủy' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect((await fetchAdminUsers()).some(u => u.id === 999)).toBe(false)
  })
})
