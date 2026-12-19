import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetMockState } from '@/shared/api/mock/mockClient'
import type { IdentityConflict } from '@/shared/lib/types'
import { renderWithProviders } from '@/test/renderWithProviders'
import { ConflictTable } from './ConflictTable'
import { ResolveConflictDialog } from './ResolveConflictDialog'

/* Hộp thoại xử lý lệch dữ liệu và bảng danh sách khi người dùng KHÔNG có quyền `conflict.resolve`. */

const T = { timeout: 3000 }

const pending: IdentityConflict = {
  id: 1, patientId: 2, orderId: null, source: 'HIS', fieldName: 'date_of_birth', risValue: '1958', hisValue: '1952',
  detectedAt: '2026-10-31T03:00:00Z', resolution: 'PENDING', resolvedBy: null, resolvedAt: null,
}

describe('ResolveConflictDialog: chỉ xem', () => {
  beforeEach(() => resetMockState())
  afterEach(() => cleanup())

  it('không có quyền thì nút "Xác nhận" bị khóa và có cảnh báo chỉ xem', async () => {
    const onResolved = vi.fn()
    renderWithProviders(
      <ResolveConflictDialog open conflict={pending} canResolve={false} onClose={() => {}} onResolved={onResolved} />,
      { username: 'admin' },
    )
    expect(await screen.findByText('Lệch dữ liệu #1 — Ngày sinh', {}, T)).toBeTruthy()
    const btn = screen.getByRole('button', { name: 'Xác nhận' }) as HTMLButtonElement
    expect(btn.disabled).toBe(true)
    expect(btn.title).toBe('Cần vai trò: Admin, KTV')
    expect(screen.getByText(/Bạn chỉ xem được/)).toBeTruthy()
    fireEvent.click(btn)
    expect(onResolved).not.toHaveBeenCalled()
  })

  it('đóng (open=false) hoặc không có dòng lệch thì không hiện gì', () => {
    const { container } = render(
      <ResolveConflictDialog open={false} conflict={pending} canResolve onClose={() => {}} onResolved={() => {}} />,
    )
    expect(container.textContent).toBe('')
  })
})

describe('ConflictTable', () => {
  afterEach(() => cleanup())

  it('đang tải lần đầu thì hiện dòng chờ', () => {
    render(<ConflictTable rows={[]} loading canResolve onOpen={() => {}} />)
    expect(screen.getByText('Đang tải danh sách lệch dữ liệu…')).toBeTruthy()
  })

  it('không có quyền: nút "Xử lý" của dòng chờ bị khóa, dòng đã xử lý vẫn "Xem" được', () => {
    const onOpen = vi.fn()
    const done: IdentityConflict = {
      ...pending, id: 2, resolution: 'KEEP_RIS', resolvedBy: { id: 1, fullName: 'Quản trị viên (demo)' },
      resolvedAt: '2026-11-01T03:00:00Z',
    }
    render(<ConflictTable rows={[pending, done]} loading={false} canResolve={false} onOpen={onOpen} />)
    const resolve = screen.getByRole('button', { name: 'Xử lý' }) as HTMLButtonElement
    expect(resolve.disabled).toBe(true)
    expect(resolve.title).toBe('Cần vai trò: Admin, KTV')
    expect(screen.getByText('Giữ dữ liệu RIS')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Xem' }))
    expect(onOpen).toHaveBeenCalledWith(done)
  })
})
