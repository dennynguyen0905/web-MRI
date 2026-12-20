import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchStudy } from '@/features/worklist/api/worklistApi'
import { useCurrentUser } from '@/features/auth/hooks/useAuth'
import { api } from '@/shared/api/client'
import { ApiError } from '@/shared/api/http'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { useAsync } from '@/shared/hooks/useAsync'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import { PRINT_SECTIONS, PRINT_SECTION_LABEL, downloadPrintDocument, logPrintEvent, saveBlob } from '../api/printApi'
import { PrintModal } from './PrintModal'

function Harness({ studyId, initiallyOpen = true }: { studyId: number; initiallyOpen?: boolean }) {
  const user = useCurrentUser()
  const [open, setOpen] = useState(initiallyOpen)
  const row = useAsync(signal => fetchStudy(studyId, signal), [studyId])
  return (
    <>
      <div data-testid="state">{open ? 'open' : 'closed'}</div>
      <button onClick={() => setOpen(true)}>mở lại</button>
      {row.data && <PrintModal open={open} onClose={() => setOpen(false)} row={row.data} user={user} />}
    </>
  )
}

const renderModal = (studyId = 1, username: SeedUsername = 'ktv') =>
  renderWithProviders(<Harness studyId={studyId} />, { username })

const fakeWin = { focus: vi.fn(), print: vi.fn() }
const winDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!

const checkboxOf = (label: string) =>
  screen.getByText(label).closest('label')!.querySelector('input[type="checkbox"]') as HTMLInputElement

describe('printApi', () => {
  beforeEach(() => resetMockState())
  afterEach(() => vi.restoreAllMocks())

  it('nhãn 5 phần in khớp danh sách PRINT_SECTIONS, chỉ 3 phần có dữ liệu thật/giả', () => {
    expect(PRINT_SECTIONS.map(s => s.key)).toEqual(['OVERVIEW', 'LABS', 'FUNCTIONAL', 'DRUGS', 'SURGERY'])
    expect(PRINT_SECTIONS.filter(s => s.hasRealData)).toHaveLength(3)
    expect(PRINT_SECTION_LABEL.FUNCTIONAL).toBe('Kết quả chẩn đoán chức năng chính')
  })

  it('saveBlob tạo link tải xuống đúng tên file rồi thu hồi object URL', () => {
    const create = vi.fn(() => 'blob:fake-url')
    const revoke = vi.fn()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }))
    const clicked: { href: string; download: string }[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download })
    })
    saveBlob(new Blob(['x']), 'phieu.pdf')
    expect(create).toHaveBeenCalledTimes(1)
    expect(clicked).toEqual([{ href: 'blob:fake-url', download: 'phieu.pdf' }])
    expect(revoke).toHaveBeenCalledWith('blob:fake-url')
    expect(document.querySelector('a[download]')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('downloadPrintDocument / logPrintEvent gọi đúng endpoint và tham số', async () => {
    const blobSpy = vi.spyOn(api, 'requestBlob').mockResolvedValue({ blob: new Blob(['%PDF']), filename: 'a.pdf' })
    const reqSpy = vi.spyOn(api, 'request').mockResolvedValue(undefined)
    const res = await downloadPrintDocument(7, 9, 'LABS')
    expect(res.filename).toBe('a.pdf')
    expect(blobSpy).toHaveBeenCalledWith({
      method: 'GET', path: '/patients/7/print-documents', query: { study_id: 9, section: 'LABS' },
    })
    await logPrintEvent(7, 9, ['OVERVIEW', 'FUNCTIONAL'])
    expect(reqSpy).toHaveBeenCalledWith({
      method: 'POST', path: '/patients/7/print-events', body: { study_id: 9, sections: ['OVERVIEW', 'FUNCTIONAL'] },
    })
  })
})

describe('PrintModal (mock mode)', () => {
  beforeEach(() => {
    resetMockState()
    fakeWin.focus.mockClear()
    fakeWin.print.mockClear()
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { configurable: true, get: () => fakeWin })
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', winDesc)
    document.querySelectorAll('iframe').forEach(f => f.remove())
  })

  it('hiện tên bệnh nhân + mã phiếu, mặc định chỉ chọn "Kết quả chẩn đoán chức năng chính"', async () => {
    renderModal(1)
    expect(await screen.findByText('In phiếu kết quả', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText('Nguyễn Văn Hùng')).toBeTruthy()
    expect(screen.getByText(/BN2608436 · Mã phiếu/)).toBeTruthy()
    expect(checkboxOf('Kết quả chẩn đoán chức năng chính').checked).toBe(true)
    expect(checkboxOf('Kết quả xét nghiệm').checked).toBe(false)
    expect(screen.getAllByText('Chờ tích hợp HIS')).toHaveLength(2)
  })

  it('ở mock mode nút "Tải PDF từ máy chủ" luôn khóa kèm lý do', async () => {
    renderModal(1)
    const btn = (await screen.findByRole('button', { name: /Tải PDF từ máy chủ/ }, { timeout: 3000 })) as HTMLButtonElement
    expect(btn.disabled).toBe(true)
    expect(btn.title).toContain('VITE_API_MODE=live')
  })

  it('bỏ hết lựa chọn thì nút In bị khóa; chọn lại thì mở', async () => {
    renderModal(1)
    const printBtn = (await screen.findByRole('button', { name: /In \/ Lưu PDF/ }, { timeout: 3000 })) as HTMLButtonElement
    await waitFor(() => expect(printBtn.disabled).toBe(false), { timeout: 3000 })
    fireEvent.click(checkboxOf('Kết quả chẩn đoán chức năng chính'))
    expect(printBtn.disabled).toBe(true)
    fireEvent.click(checkboxOf('Kết quả xét nghiệm'))
    expect(printBtn.disabled).toBe(false)
  })

  it('In / Lưu PDF ghi audit PRINT với đúng các phần đã chọn, dựng phiếu và báo thành công', async () => {
    const reqSpy = vi.spyOn(api, 'request')
    renderModal(1)
    const printBtn = (await screen.findByRole('button', { name: /In \/ Lưu PDF/ }, { timeout: 3000 })) as HTMLButtonElement
    fireEvent.click(checkboxOf('Kết quả tổng quan khám'))
    await waitFor(() => expect(printBtn.disabled).toBe(false), { timeout: 3000 })
    fireEvent.click(printBtn)
    expect(await screen.findByText('Đã mở hộp thoại in', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText('• 2 phiếu — Nguyễn Văn Hùng')).toBeTruthy()
    const printCall = reqSpy.mock.calls.find(c => c[0].path.endsWith('/print-events'))!
    expect(printCall[0]).toMatchObject({ method: 'POST', path: '/patients/1/print-events', body: { study_id: 1, sections: ['OVERVIEW', 'FUNCTIONAL'] } })
    expect(fakeWin.print).toHaveBeenCalledTimes(1)
    const frameDoc = document.querySelector('iframe')!.contentDocument!
    expect(frameDoc.querySelectorAll('.sheet')).toHaveLength(2)
    expect(frameDoc.body.textContent).toContain('KTV. Kỹ Thuật (demo)')
  })

  it('ghi audit lỗi (ApiError) thì không mở hộp thoại in, hiện lỗi trong modal và toast', async () => {
    renderModal(1)
    const printBtn = (await screen.findByRole('button', { name: /In \/ Lưu PDF/ }, { timeout: 3000 })) as HTMLButtonElement
    await waitFor(() => expect(printBtn.disabled).toBe(false), { timeout: 3000 })
    const orig = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(req =>
      req.path.endsWith('/print-events')
        ? Promise.reject(new ApiError(403, 'FORBIDDEN', 'Không có quyền in phiếu.'))
        : orig(req))
    fireEvent.click(printBtn)
    expect(await screen.findByText('Không in được phiếu')).toBeTruthy()
    expect(screen.getByRole('dialog').textContent).toContain('Không có quyền in phiếu.')
    expect(screen.getByText('• Không có quyền in phiếu.')).toBeTruthy()
    expect(fakeWin.print).not.toHaveBeenCalled()
  })

  it('lỗi không phải ApiError thì báo câu chung "Không in được, thử lại."', async () => {
    renderModal(1)
    const printBtn = (await screen.findByRole('button', { name: /In \/ Lưu PDF/ }, { timeout: 3000 })) as HTMLButtonElement
    await waitFor(() => expect(printBtn.disabled).toBe(false), { timeout: 3000 })
    vi.spyOn(api, 'request').mockRejectedValue(new TypeError('mất mạng'))
    fireEvent.click(printBtn)
    expect((await screen.findAllByText('Không in được, thử lại.')).length).toBeGreaterThanOrEqual(1)
  })

  it('ca không có dữ liệu lâm sàng vẫn in được (snapshot lỗi được nuốt thành null)', async () => {
    renderModal(36)
    const printBtn = (await screen.findByRole('button', { name: /In \/ Lưu PDF/ }, { timeout: 3000 })) as HTMLButtonElement
    fireEvent.click(checkboxOf('Kết quả tổng quan khám'))
    await waitFor(() => expect(printBtn.disabled).toBe(false), { timeout: 3000 })
    fireEvent.click(printBtn)
    expect(await screen.findByText('Đã mở hộp thoại in', {}, { timeout: 3000 })).toBeTruthy()
  })

  it('nút Đóng gọi onClose; mở lại thì lỗi cũ đã được xóa', async () => {
    renderModal(1)
    const printBtn = (await screen.findByRole('button', { name: /In \/ Lưu PDF/ }, { timeout: 3000 })) as HTMLButtonElement
    await waitFor(() => expect(printBtn.disabled).toBe(false), { timeout: 3000 })
    vi.spyOn(api, 'request').mockRejectedValueOnce(new TypeError('x'))
    fireEvent.click(printBtn)
    await screen.findAllByText('Không in được, thử lại.')
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(screen.getByTestId('state').textContent).toBe('closed')
    expect(screen.queryByText('In phiếu kết quả')).toBeNull()
    vi.restoreAllMocks()
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { configurable: true, get: () => fakeWin })
    fireEvent.click(screen.getByText('mở lại'))
    expect(await screen.findByText('In phiếu kết quả')).toBeTruthy()
    // Lỗi trong modal đã được dọn khi mở lại (toast cũ có thể vẫn còn).
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).not.toContain('Không in được, thử lại.')
  })
})
