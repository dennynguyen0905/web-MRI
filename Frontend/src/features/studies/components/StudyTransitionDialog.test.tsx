import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchStudy } from '@/features/worklist/api/worklistApi'
import { api } from '@/shared/api/client'
import { ApiError } from '@/shared/api/http'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import { TRANSITIONS, type Transition } from '@/shared/lib/stateMachine'
import type { WorklistRow } from '@/shared/lib/types'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import type { TransitionResult } from '../api/studiesApi'
import { StudyTransitionDialog } from './StudyTransitionDialog'

/*
 * Hộp thoại xác nhận T2…T10: nhánh ngoại lệ bắt buộc lý do (Frontend chặn trước), gọi
 * `POST /studies/{id}/transitions` thật trên mock server, hiện lỗi 403/422 từ backend và hỏi lại
 * trước khi thoát khi đã gõ lý do.
 */

const byCode = (code: string): Transition => TRANSITIONS.find(t => t.code === code)!

async function loadRow(id: number): Promise<WorklistRow> {
  await api.request({ method: 'POST', path: '/auth/login', body: { username: 'admin', password: DEMO_PASSWORD } })
  return fetchStudy(id)
}

interface RenderOpts {
  username?: SeedUsername
  onClose?: () => void
  onDone?: (r: TransitionResult) => void
  open?: boolean
}

async function renderDialog(row: WorklistRow | null, transition: Transition | null, opts: RenderOpts = {}) {
  const { username = 'ktv', onClose = vi.fn(), onDone = vi.fn(), open = true } = opts
  renderWithProviders(
    <StudyTransitionDialog open={open} onClose={onClose} row={row} transition={transition} onDone={onDone} />,
    { username },
  )
  if (open && row && transition) await screen.findByRole('dialog', {}, { timeout: 3000 })
  return { onClose, onDone }
}

const confirmButton = (t: Transition) =>
  screen.getAllByRole('button', { name: t.label }).find(b => b.closest('[role="dialog"]')) as HTMLButtonElement

describe('StudyTransitionDialog', () => {
  let scheduled: WorklistRow

  beforeEach(async () => {
    resetMockState()
    scheduled = await loadRow(7)
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('thiếu ca hoặc bước chuyển, hay đang đóng, thì không hiển thị', async () => {
    await renderDialog(null, byCode('T2'))
    await renderDialog(scheduled, null)
    await renderDialog(scheduled, byCode('T2'), { open: false })
    await new Promise(r => setTimeout(r, 300))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('hiện thông tin ca chụp, trạng thái trước → sau và chú thích riêng của T2', async () => {
    await renderDialog(scheduled, byCode('T2'))
    expect(screen.getByText(scheduled.patient.fullName)).toBeTruthy()
    expect(screen.getByText(new RegExp(`Mã hồ sơ ${scheduled.study.accessionNumber}`))).toBeTruthy()
    expect(screen.getByText(scheduled.service.name)).toBeTruthy()
    expect(screen.getByText('— (chưa có ảnh trong PACS)')).toBeTruthy()
    expect(screen.getByText(/Dùng khi máy chụp đã gửi đủ ảnh vào PACS/)).toBeTruthy()
    // Bước thường không cần lý do: không có ô lý do, nút xác nhận bật.
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(confirmButton(byCode('T2')).disabled).toBe(false)
  })

  it.each([
    ['T3', /Nhận khóa đọc ca chụp này/],
    ['T4', /Giải phóng khóa đọc/],
    ['T5', /Chốt báo cáo chính thức/],
    ['T6', /Nhận khóa duyệt/],
    ['T7', /Phê duyệt chính thức/],
    ['T8', /cho bác sĩ đọc ban đầu/],
    ['T9', /Mở lại ca đã duyệt/],
    ['T10', /Chỉ hủy được ca/],
  ])('bước %s hiện đúng chú thích nghiệp vụ', async (code, text) => {
    await renderDialog(scheduled, byCode(code))
    expect(screen.getByText(text)).toBeTruthy()
  })

  it('ca chưa gán máy chụp thì hiện dấu gạch', async () => {
    const row = await loadRow(9)
    await renderDialog(row, byCode('T2'))
    expect(screen.getByText('—')).toBeTruthy()
  })

  it('T2 trên ca chưa có ảnh: backend trả 422, hộp thoại hiện lỗi và báo toast, không gọi onDone', async () => {
    const { onDone, onClose } = await renderDialog(scheduled, byCode('T2'))
    fireEvent.click(confirmButton(byCode('T2')))
    expect(await screen.findByText('Xác nhận đã nhận đủ ảnh: không thực hiện được', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getAllByText(/chưa có ảnh/i).length).toBeGreaterThan(0)
    expect(onDone).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(mockDbForTests.studies.find(s => s.id === 7)?.status).toBe('SCHEDULED')
  })

  it('T10 bắt buộc lý do: nút khóa khi trống, chạm rồi bỏ trống thì báo lỗi; nhập lý do rồi hủy ca thành công', async () => {
    const t10 = byCode('T10')
    const { onDone, onClose } = await renderDialog(scheduled, t10)
    // Luôn tìm lại phần tử ngay trước khi dùng: hộp thoại có thể vẽ lại muộn (máy tải nặng) và thay phần tử
    // cũ; chỉ xét trong hộp thoại vì thông báo nổi (toast) của phần khác cũng có thể mang role alert.
    const dlg = () => within(screen.getByRole('dialog'))
    const textarea = () => dlg().getByRole('textbox') as HTMLTextAreaElement
    expect(textarea().placeholder).toMatch(/bệnh nhân đã xuất viện/)
    expect(confirmButton(t10).disabled).toBe(true)
    expect(confirmButton(t10).title).toBe('Thao tác này bắt buộc nhập lý do')
    expect(dlg().queryByRole('alert')).toBeNull()
    expect(screen.getByText(/Lý do được ghi vào lịch sử trạng thái/)).toBeTruthy()

    fireEvent.blur(textarea())
    expect((await dlg().findByRole('alert')).textContent).toBe('Thao tác này bắt buộc nhập lý do.')
    expect(textarea().getAttribute('aria-invalid')).toBe('true')

    fireEvent.change(textarea(), { target: { value: '   ' } })
    expect(confirmButton(t10).disabled).toBe(true)

    fireEvent.change(textarea(), { target: { value: '  Bệnh nhân đổi chỉ định  ' } })
    expect(dlg().queryByRole('alert')).toBeNull()
    fireEvent.click(confirmButton(t10))
    expect(await screen.findByText('Hủy ca: thành công', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText(/Trạng thái mới: Đã hủy/)).toBeTruthy()

    expect(onDone).toHaveBeenCalledTimes(1)
    const result = (onDone as ReturnType<typeof vi.fn>).mock.calls[0][0] as TransitionResult
    expect(result.study.status).toBe('CANCELLED')
    expect(result.historyEntry.reason).toBe('Bệnh nhân đổi chỉ định')
    expect(onClose).toHaveBeenCalled()
    expect(mockDbForTests.studies.find(s => s.id === 7)?.status).toBe('CANCELLED')
  })

  it('bước ngoại lệ không có gợi ý riêng thì dùng placeholder chung', async () => {
    const custom: Transition = { ...byCode('T10'), code: 'TX' as Transition['code'] }
    await renderDialog(scheduled, custom)
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).placeholder).toBe('Nhập lý do chuyển trạng thái…')
  })

  it('sai vai trò (403) thì thông điệp nói rõ không đủ quyền', async () => {
    const unread = await loadRow(5)
    await renderDialog(unread, byCode('T3'), { username: 'bslamsang' })
    fireEvent.click(confirmButton(byCode('T3')))
    const msgs = await screen.findAllByText(/Bạn không đủ quyền thực hiện thao tác này\./, {}, { timeout: 3000 })
    expect(msgs.length).toBeGreaterThan(0)
  })

  it('BS CĐHA mở đọc ca chưa đọc (T3) thành công, onDone nhận báo cáo nháp', async () => {
    const unread = await loadRow(5)
    const { onDone } = await renderDialog(unread, byCode('T3'), { username: 'bscdha' })
    fireEvent.click(confirmButton(byCode('T3')))
    await waitFor(() => expect(onDone).toHaveBeenCalled(), { timeout: 3000 })
    const result = (onDone as ReturnType<typeof vi.fn>).mock.calls[0][0] as TransitionResult
    expect(result.study.status).toBe('READING')
    expect(result.report?.status).toBe('DRAFT')
  })

  it('lỗi mạng (không phải ApiError) thì hiện thông điệp chung', async () => {
    await renderDialog(scheduled, byCode('T2'))
    vi.spyOn(api, 'request').mockRejectedValueOnce(new TypeError('Failed to fetch'))
    fireEvent.click(confirmButton(byCode('T2')))
    expect((await screen.findAllByText('Không gọi được máy chủ, thử lại.', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
  })

  it('đang gửi thì nút đổi chữ và bị khóa', async () => {
    await renderDialog(scheduled, byCode('T2'))
    // Giữ lời gọi chuyển trạng thái ở trạng thái chờ tới khi test cho phép — không phụ thuộc tốc độ máy.
    let fail!: (err: Error) => void
    const pending = new Promise<never>((_, reject) => { fail = reject })
    const request = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(req =>
      req.method === 'POST' && req.path.endsWith('/transitions') ? pending : request(req))

    fireEvent.click(confirmButton(byCode('T2')))
    const busyBtn = await screen.findByRole('button', { name: 'Đang gửi…' })
    expect((busyBtn as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Hủy bỏ' }) as HTMLButtonElement).disabled).toBe(true)

    fail(new ApiError(409, 'INVALID_TRANSITION', 'Ca đã đổi trạng thái'))
    await screen.findByText(/không thực hiện được/, {}, { timeout: 3000 })
  })

  it('bấm xác nhận ngay khi hộp thoại vừa hiện thì vẫn khóa nút trong lúc gửi', async () => {
    // Trên máy chậm, cú bấm có thể tới trước khi React chạy `useEffect` của lần mở. Bước đặt lại trạng thái
    // khi mở mà nằm ở `useEffect` thì xóa mất cờ đang gửi: nút không khóa, bấm được lần hai.
    const request = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(req =>
      req.method === 'POST' && req.path.endsWith('/transitions') ? new Promise<never>(() => {}) : request(req))
    const label = byCode('T2').label
    const clicked = new Promise<void>(resolve => {
      const observer = new MutationObserver(() => {
        const button = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
          .find(b => b.textContent === label)
        if (!button) return
        observer.disconnect()
        button.click()
        resolve()
      })
      observer.observe(document.body, { childList: true, subtree: true })
    })

    renderWithProviders(
      <StudyTransitionDialog open onClose={vi.fn()} row={scheduled} transition={byCode('T2')} onDone={vi.fn()} />,
      { username: 'ktv' },
    )
    await clicked
    expect((await screen.findByRole('button', { name: 'Đang gửi…' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('chưa nhập lý do thì "Hủy bỏ" đóng ngay; đã nhập thì hỏi lại trước khi bỏ', async () => {
    const t4 = byCode('T4')
    const { onClose } = await renderDialog(scheduled, t4)
    fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }))
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Ảnh nhiễu' } })
    fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }))
    expect(await screen.findByText('Bỏ thao tác này?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }))
    await waitFor(() => expect(screen.queryByText('Bỏ thao tác này?')).toBeNull())
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Bỏ thao tác' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
