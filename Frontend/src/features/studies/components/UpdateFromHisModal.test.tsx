import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCurrentUser } from '@/features/auth/hooks/useAuth'
import { fetchStudy } from '@/features/worklist/api/worklistApi'
import { api } from '@/shared/api/client'
import { ApiError } from '@/shared/api/http'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { WorklistRow } from '@/shared/lib/types'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import { UpdateFromHisModal } from './UpdateFromHisModal'

/*
 * "Cập nhật chỉ định từ HIS": phần tra cứu gọi API thật (mock server), nút "Cập nhật" luôn khóa vì
 * chưa có endpoint đồng bộ HIS (H-03 [HOÃN]) — lý do khóa khác nhau theo quyền `order.sync`.
 */

async function loadRow(id: number): Promise<WorklistRow> {
  await api.request({ method: 'POST', path: '/auth/login', body: { username: 'admin', password: DEMO_PASSWORD } })
  return fetchStudy(id)
}

function Harness({ row, open = true, onClose = () => {} }: { row: WorklistRow | null; open?: boolean; onClose?: () => void }) {
  const user = useCurrentUser()
  return <UpdateFromHisModal open={open} onClose={onClose} row={row} user={user} />
}

async function renderModal(username: SeedUsername, row: WorklistRow | null, onClose = () => {}) {
  renderWithProviders(<Harness row={row} onClose={onClose} />, { username })
  await screen.findByText('Cập nhật chỉ định từ HIS', {}, { timeout: 3000 })
}

const searchInput = () => screen.getByPlaceholderText(/Nhập mã (chỉ định|bệnh nhân)/) as HTMLInputElement

describe('UpdateFromHisModal', () => {
  let row: WorklistRow

  beforeEach(async () => {
    resetMockState()
    row = await loadRow(7)
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('đóng (open=false) thì không hiển thị gì', async () => {
    renderWithProviders(<Harness row={row} open={false} />, { username: 'ktv' })
    await waitFor(() => expect(screen.queryByText('Cập nhật chỉ định từ HIS')).toBeNull())
  })

  it('mở ra điền sẵn mã chỉ định của ca; tìm theo mã chỉ định ra đúng phiếu và chọn được', async () => {
    await renderModal('ktv', row)
    await waitFor(() => expect(searchInput().value).toBe(row.order.orderCode))
    expect(screen.getByText('Nhập mã rồi bấm "Tìm kiếm" để tra cứu.')).toBeTruthy()
    expect(screen.getByText('Danh sách chỉ định')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Tìm kiếm/ }))
    expect(await screen.findByText(row.order.orderCode, { selector: 'span' }, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText(new RegExp(`Bác sĩ chỉ định ${row.order.orderingDoctorName}`))).toBeTruthy()

    const radios = screen.getAllByRole('radio')
    const resultRadio = radios[radios.length - 1] as HTMLInputElement
    expect(resultRadio.checked).toBe(false)
    fireEvent.click(resultRadio)
    expect(resultRadio.checked).toBe(true)
  })

  it('KTV có quyền order.sync: nút Cập nhật vẫn khóa vì chưa có endpoint đồng bộ HIS', async () => {
    await renderModal('ktv', row)
    const btn = screen.getByRole('button', { name: /Cập nhật$/ }) as HTMLButtonElement
    expect(btn.disabled).toBe(true)
    expect(btn.title).toContain('Chưa có endpoint đồng bộ HIS')
  })

  it('BS CĐHA không có quyền order.sync: lý do khóa là thiếu quyền', async () => {
    await renderModal('bscdha', row)
    const btn = screen.getByRole('button', { name: /Cập nhật$/ }) as HTMLButtonElement
    expect(btn.disabled).toBe(true)
    expect(btn.title).not.toContain('Chưa có endpoint')
    expect(btn.title.length).toBeGreaterThan(0)
  })

  it('chuyển sang tìm theo mã bệnh nhân: điền mã bệnh nhân, Enter để tìm, hiện họ tên', async () => {
    await renderModal('ktv', row)
    fireEvent.click(screen.getByLabelText('Mã bệnh nhân'))
    await waitFor(() => expect(searchInput().value).toBe(row.patient.patientCode))
    expect(screen.getByText('Danh sách bệnh nhân')).toBeTruthy()

    fireEvent.keyDown(searchInput(), { key: 'Enter' })
    expect(await screen.findByText(row.patient.fullName, {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getAllByText(new RegExp(row.patient.patientCode)).length).toBeGreaterThan(0)

    // Phím khác Enter không tìm lại.
    fireEvent.keyDown(searchInput(), { key: 'a' })
    // Quay lại theo mã chỉ định thì xoá kết quả cũ.
    fireEvent.click(screen.getByLabelText('Mã chỉ định'))
    await waitFor(() => expect(screen.queryByText(row.patient.fullName)).toBeNull())
    await waitFor(() => expect(searchInput().value).toBe(row.order.orderCode))
  })

  it('mã không khớp thì báo không tìm thấy kết quả', async () => {
    await renderModal('ktv', row)
    fireEvent.change(searchInput(), { target: { value: 'KHONG-CO-MA-NAY' } })
    fireEvent.click(screen.getByRole('button', { name: /Tìm kiếm/ }))
    expect(await screen.findByText('Không tìm thấy kết quả nào khớp mã đã nhập.', {}, { timeout: 3000 })).toBeTruthy()
  })

  it('máy chủ trả ApiError thì hiện thông điệp của máy chủ; lỗi khác thì thông điệp chung', async () => {
    await renderModal('ktv', row)
    const spy = vi.spyOn(api, 'request').mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'Máy chủ đang bảo trì'))
    fireEvent.click(screen.getByRole('button', { name: /Tìm kiếm/ }))
    expect(await screen.findByText('Máy chủ đang bảo trì', {}, { timeout: 3000 })).toBeTruthy()

    spy.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fireEvent.click(screen.getByRole('button', { name: /Tìm kiếm/ }))
    expect(await screen.findByText('Không gọi được máy chủ, thử lại.', {}, { timeout: 3000 })).toBeTruthy()
  })

  it('không có ca (row=null) thì ô tìm để trống; bấm Đóng gọi onClose', async () => {
    const onClose = vi.fn()
    await renderModal('ktv', null, onClose)
    expect(searchInput().value).toBe('')
    fireEvent.click(screen.getByLabelText('Mã bệnh nhân'))
    await waitFor(() => expect(searchInput().placeholder).toBe('Nhập mã bệnh nhân'))
    expect(searchInput().value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(onClose).toHaveBeenCalled()
  })
})
