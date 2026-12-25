import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deniedReason } from '@/shared/lib/auth'
import { resetSystemConfig, updateSystemConfig } from '@/shared/lib/systemConfig'
import type { AppUser, RoleCode } from '@/shared/lib/types'
import { TopBar, type TopBarState } from './TopBar'

const mkUser = (role: RoleCode, email = ''): AppUser => ({
  id: 1, username: `user-${role.toLowerCase()}`, fullName: `Người ${role}`, email, departmentId: 1, roles: [role],
})

const STATE: TopBarState = { patientCode: '', patientName: '', visitCode: '', dateFrom: '', dateTo: '', timeField: 'SCHEDULED' }

function Where() {
  const loc = useLocation()
  return <div data-testid="where">{loc.pathname + loc.search}</div>
}

function renderBar(user: AppUser, withAll = true) {
  const h = {
    onChange: vi.fn(), onReset: vi.fn(), onReload: vi.fn(), onAddPatient: vi.fn(), onOpenConflicts: vi.fn(),
    onExportAll: vi.fn(), onPrintAll: vi.fn(), onLogout: vi.fn(),
  }
  render(
    <MemoryRouter initialEntries={['/worklist']}>
      <Routes>
        <Route
          path="*"
          element={(
            <>
              <TopBar departmentName="Chẩn đoán hình ảnh" state={STATE} user={user} {...h}
                onExportAll={withAll ? h.onExportAll : undefined} onPrintAll={withAll ? h.onPrintAll : undefined} />
              <Where />
            </>
          )}
        />
      </Routes>
    </MemoryRouter>,
  )
  return h
}

const btnByTitle = (t: string) => screen.getByTitle(t) as HTMLButtonElement

describe('TopBar', () => {
  beforeEach(() => resetSystemConfig())
  afterEach(() => { cleanup(); resetSystemConfig() })

  it('hàng trên cùng: logo góc trái, tên khoa ở giữa, tài khoản góc phải', () => {
    renderBar(mkUser('TECHNICIAN'))
    const brand = screen.getByTestId('brand')
    const title = screen.getByRole('heading', { level: 1, name: 'Chẩn đoán hình ảnh' })
    const row = brand.parentElement!
    expect(row).toBe(screen.getByRole('banner').firstElementChild)
    expect(Array.from(row.children).slice(0, 2)).toEqual([brand, title])
    expect(row.children[2].textContent).toContain('user-technician')
    // Logo từng nhảy sang góc phải vì còn `order-*` ở màn hình rộng.
    expect(brand.className).not.toMatch(/\border-/)
    expect(title.classList.contains('lg:order-none')).toBe(true)
  })

  it('gõ ô tìm nhanh và chọn ngày thì báo thay đổi đúng trường', () => {
    const h = renderBar(mkUser('TECHNICIAN'))
    fireEvent.change(screen.getByPlaceholderText('Mã bệnh nhân'), { target: { value: 'BN1' } })
    fireEvent.change(screen.getByPlaceholderText('Họ tên bệnh nhân'), { target: { value: 'An' } })
    fireEvent.change(screen.getByPlaceholderText('Mã LSVV'), { target: { value: 'LS9' } })
    fireEvent.change(screen.getByLabelText('Từ ngày'), { target: { value: '2026-11-01' } })
    fireEvent.change(screen.getByLabelText('Đến ngày'), { target: { value: '2026-11-30' } })
    expect(h.onChange.mock.calls).toEqual([
      [{ patientCode: 'BN1' }], [{ patientName: 'An' }], [{ visitCode: 'LS9' }],
      [{ dateFrom: '2026-11-01' }], [{ dateTo: '2026-11-30' }],
    ])
    fireEvent.click(btnByTitle('Xóa bộ lọc'))
    fireEvent.click(btnByTitle('Tải lại'))
    expect(h.onReset).toHaveBeenCalled()
    expect(h.onReload).toHaveBeenCalled()
  })

  it('KTV: thêm bệnh nhân và mở danh sách lệch dữ liệu được; cấu hình hệ thống khóa', () => {
    const h = renderBar(mkUser('TECHNICIAN'))
    fireEvent.click(btnByTitle('Thêm bệnh nhân'))
    fireEvent.click(btnByTitle('Danh sách lệch dữ liệu HIS ↔ RIS'))
    expect(h.onAddPatient).toHaveBeenCalled()
    expect(h.onOpenConflicts).toHaveBeenCalled()
    expect(btnByTitle(deniedReason('config.system')).disabled).toBe(true)
    expect(screen.queryByText('Quản trị hệ thống')).toBeNull()
  })

  it('BS CĐHA: thêm bệnh nhân + lệch dữ liệu bị khóa kèm lý do vai trò', () => {
    renderBar(mkUser('RADIOLOGIST'))
    const add = btnByTitle(deniedReason('patient.create'))
    const conflicts = btnByTitle(deniedReason('conflict.resolve'))
    expect(add.disabled).toBe(true)
    expect(add.className).toContain('cursor-not-allowed')
    expect(conflicts.disabled).toBe(true)
  })

  it('menu tài khoản hiện họ tên, email, vai trò và nút đăng xuất', () => {
    const h = renderBar(mkUser('APPROVER', 'duyet@x.local'))
    fireEvent.click(screen.getByText('user-approver'))
    expect(screen.getByText('Người APPROVER')).toBeTruthy()
    expect(screen.getByText('duyet@x.local')).toBeTruthy()
    expect(screen.getByText('Vai trò')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }))
    expect(h.onLogout).toHaveBeenCalled()
  })

  it('ADMIN: nút "Quản trị hệ thống" chuyển sang /admin', () => {
    renderBar(mkUser('ADMIN'))
    fireEvent.click(screen.getByRole('button', { name: 'Quản trị hệ thống' }))
    expect(screen.getByTestId('where').textContent).toBe('/admin')
  })

  it('ADMIN: menu cấu hình hiện cấu hình mặc định; in/tải toàn bộ danh sách gọi callback rồi đóng menu', () => {
    const h = renderBar(mkUser('ADMIN'))
    fireEvent.click(btnByTitle('Cấu hình hệ thống & Quản trị'))
    expect(screen.getByText('20 dòng')).toBeTruthy()
    expect(screen.getByText('Mở báo cáo / lâm sàng')).toBeTruthy()
    expect(screen.getByText('Thủ công')).toBeTruthy()
    expect(screen.getByText('30 phút')).toBeTruthy()
    // ADMIN không có quyền thêm bệnh nhân (D15)
    expect((screen.getAllByRole('button', { name: 'Thêm bệnh nhân' }).at(-1) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'In toàn bộ danh sách' }))
    expect(h.onPrintAll).toHaveBeenCalled()
    expect(screen.queryByText('Cấu hình & Quản trị hệ thống')).toBeNull()
    fireEvent.click(btnByTitle('Cấu hình hệ thống & Quản trị'))
    fireEvent.click(screen.getByRole('button', { name: 'Tải toàn bộ danh sách' }))
    expect(h.onExportAll).toHaveBeenCalled()
  })

  it('ADMIN: menu cấu hình phản ánh cấu hình đã đổi và mở trang quản trị / cài đặt', () => {
    updateSystemConfig({ defaultPageSize: 50, doubleClickAction: 'VIEWER', autoRefreshSeconds: 60 })
    renderBar(mkUser('ADMIN'), false)
    fireEvent.click(btnByTitle('Cấu hình hệ thống & Quản trị'))
    expect(screen.getByText('50 dòng')).toBeTruthy()
    expect(screen.getByText('Mở ảnh NeuroView')).toBeTruthy()
    expect(screen.getByText('Mỗi 60s')).toBeTruthy()
    // Không truyền onPrintAll/onExportAll: bấm vẫn không lỗi, chỉ đóng menu.
    fireEvent.click(screen.getByRole('button', { name: 'In toàn bộ danh sách' }))
    fireEvent.click(btnByTitle('Cấu hình hệ thống & Quản trị'))
    fireEvent.click(screen.getByRole('button', { name: 'Tải toàn bộ danh sách' }))
    fireEvent.click(btnByTitle('Cấu hình hệ thống & Quản trị'))
    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa Cấu hình Hệ thống' }))
    expect(screen.getByTestId('where').textContent).toBe('/admin?section=settings')
    fireEvent.click(btnByTitle('Cấu hình hệ thống & Quản trị'))
    fireEvent.click(screen.getByRole('button', { name: /Mở Trung tâm Quản trị/ }))
    expect(screen.getByTestId('where').textContent).toBe('/admin')
  })

  it('menu cấu hình: nút Thêm bệnh nhân gọi onAddPatient khi tài khoản có cả quyền cấu hình và tạo BN', () => {
    const multi: AppUser = { ...mkUser('ADMIN'), roles: ['ADMIN', 'TECHNICIAN'] }
    const h = renderBar(multi)
    fireEvent.click(btnByTitle('Cấu hình hệ thống & Quản trị'))
    const inMenu = screen.getAllByRole('button', { name: 'Thêm bệnh nhân' }).at(-1)!
    fireEvent.click(inMenu)
    expect(h.onAddPatient).toHaveBeenCalledTimes(1)
  })
})
