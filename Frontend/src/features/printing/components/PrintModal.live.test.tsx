import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchStudy } from '@/features/worklist/api/worklistApi'
import { useCurrentUser } from '@/features/auth/hooks/useAuth'
import { api } from '@/shared/api/client'
import { ApiError } from '@/shared/api/http'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { useAsync } from '@/shared/hooks/useAsync'
import { renderWithProviders } from '@/test/renderWithProviders'
import { PrintModal } from './PrintModal'

/*
 * Giả lập chế độ `live` (VITE_API_MODE=live) chỉ ở cờ `isMockMode` để nút "Tải PDF từ máy chủ" mở ra;
 * request vẫn đi qua mock client, phần tải PDF được giả bằng `vi.spyOn(api, 'requestBlob')`.
 */
vi.mock('@/shared/api/client', async importOriginal => {
  const orig = await importOriginal<typeof import('@/shared/api/client')>()
  return { ...orig, isMockMode: false }
})

function Harness() {
  const user = useCurrentUser()
  const row = useAsync(signal => fetchStudy(1, signal), [])
  return row.data ? <PrintModal open onClose={() => {}} row={row.data} user={user} /> : null
}

const checkboxOf = (label: string) =>
  screen.getByText(label).closest('label')!.querySelector('input[type="checkbox"]') as HTMLInputElement

describe('PrintModal (chế độ live): tải PDF từ máy chủ', () => {
  beforeEach(() => resetMockState())
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('tải mỗi phần một file PDF riêng rồi báo thành công', async () => {
    const blobSpy = vi.spyOn(api, 'requestBlob').mockImplementation(async req => ({
      blob: new Blob(['%PDF']),
      filename: `phieu-${(req.query as { section: string }).section}.pdf`,
    }))
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }))
    const downloaded: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloaded.push(this.download)
    })
    renderWithProviders(<Harness />, { username: 'bslamsang' })
    const btn = (await screen.findByRole('button', { name: /Tải PDF từ máy chủ/ }, { timeout: 3000 })) as HTMLButtonElement
    expect(btn.title).toBe('')
    fireEvent.click(checkboxOf('Kết quả xét nghiệm'))
    await waitFor(() => expect(btn.disabled).toBe(false), { timeout: 3000 })
    fireEvent.click(btn)
    expect(await screen.findByText('Đã tải phiếu PDF', {}, { timeout: 3000 })).toBeTruthy()
    expect(blobSpy).toHaveBeenCalledTimes(2)
    expect(downloaded).toEqual(['phieu-LABS.pdf', 'phieu-FUNCTIONAL.pdf'])
  })

  it('máy chủ trả lỗi API thì hiện đúng thông báo của máy chủ', async () => {
    vi.spyOn(api, 'requestBlob').mockRejectedValue(new ApiError(500, 'PDF_FAILED', 'Máy chủ không dựng được PDF.'))
    renderWithProviders(<Harness />, { username: 'bslamsang' })
    const btn = (await screen.findByRole('button', { name: /Tải PDF từ máy chủ/ }, { timeout: 3000 })) as HTMLButtonElement
    await waitFor(() => expect(btn.disabled).toBe(false), { timeout: 3000 })
    fireEvent.click(btn)
    expect(await screen.findByText('Không tải được phiếu PDF')).toBeTruthy()
    expect(screen.getAllByText('Máy chủ không dựng được PDF.').length).toBeGreaterThanOrEqual(1)
  })

  it('lỗi không phải ApiError cũng báo không tải được', async () => {
    vi.spyOn(api, 'requestBlob').mockRejectedValue(new TypeError('network'))
    renderWithProviders(<Harness />, { username: 'bslamsang' })
    const btn = (await screen.findByRole('button', { name: /Tải PDF từ máy chủ/ }, { timeout: 3000 })) as HTMLButtonElement
    await waitFor(() => expect(btn.disabled).toBe(false), { timeout: 3000 })
    fireEvent.click(btn)
    expect(await screen.findByText('Không tải được phiếu PDF')).toBeTruthy()
    expect(screen.getByRole('dialog').textContent).toContain('network')
  })
})
