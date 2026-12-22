import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/shared/api/client'
import { ApiError } from '@/shared/api/http'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { resetSystemConfig, updateSystemConfig } from '@/shared/lib/systemConfig'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import { WorklistPage } from './WorklistPage'

const T = { timeout: 3000 }

const renderPage = (username: SeedUsername) => renderWithProviders(<WorklistPage />, { username })

/** Bảng worklist chính là bảng đầu tiên trong `<main>`. */
const mainTable = () => document.querySelector('main table') as HTMLTableElement
const bodyRows = () => Array.from(mainTable().querySelectorAll('tbody tr'))
const tab = (name: RegExp) => screen.getByRole('tab', { name })
const statusBox = (label: string) =>
  within(screen.getByRole('tablist')).getByText(label).closest('label')!.querySelector('input') as HTMLInputElement

async function waitRows(predicate: (names: string[]) => boolean) {
  await waitFor(() => {
    const texts = bodyRows().map(r => r.textContent ?? '')
    expect(predicate(texts)).toBe(true)
  }, T)
}

const fakeWin = { focus: vi.fn(), print: vi.fn() }
const winDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!

describe('WorklistPage: danh sách, bộ lọc, xuất/in', () => {
  beforeEach(() => {
    resetMockState()
    resetSystemConfig()
    try { localStorage.removeItem('vr-ris.worklist.sidebarCollapsed') } catch { /* ignore */ }
    fakeWin.print.mockClear()
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { configurable: true, get: () => fakeWin })
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', winDesc)
    document.querySelectorAll('iframe').forEach(f => f.remove())
    resetSystemConfig()
  })

  it('cây khoa lâm sàng: tích khoa Cấp cứu rồi buồng 204 thì bảng chỉ còn ca của khoa / buồng đó', async () => {
    renderPage('bscdha')
    const summary = await screen.findByText(/^Hiển thị .* trên \d+ ca chụp$/, {}, T)
    const totalOf = () => Number(/trên (\d+) ca chụp/.exec(screen.getByText(/^Hiển thị .* ca chụp$/).textContent!)![1])
    expect(summary).toBeTruthy()
    await waitFor(() => expect(totalOf()).toBeGreaterThan(0), T)
    const before = totalOf()

    const wardBox = (code: string) => document.querySelector<HTMLInputElement>(`[data-ward="${code}"] input[type=checkbox]`)!
    await waitFor(() => expect(wardBox('CC')).toBeTruthy(), T)
    fireEvent.click(wardBox('CC'))
    await waitFor(() => expect(totalOf()).toBeLessThan(before), T)
    const capCuu = totalOf()
    // Mọi dòng còn lại đều do khoa Cấp cứu chỉ định.
    const table = screen.getAllByRole('table')[0]
    expect(within(table).getAllByText('Cấp cứu').length).toBe(capCuu)
    expect(within(table).queryByText('Nội tổng hợp')).toBeNull()
    expect(within(table).queryByText('Ngoại tổng hợp')).toBeNull()

    // Thêm buồng 204 (khoa Nội): gộp OR nên số ca tăng thêm, không bị rỗng.
    fireEvent.click(await screen.findByLabelText('Mở khoa Nội tổng hợp', {}, T))
    await waitFor(() => expect(document.querySelector('[data-room="204"] input')).toBeTruthy(), T)
    fireEvent.click(document.querySelector<HTMLInputElement>('[data-room="204"] input')!)
    await waitFor(() => expect(totalOf()).toBeGreaterThan(capCuu), T)
  })

  it('KTV mở trang: tab "Chờ" đang chọn, chỉ có ca SCHEDULED, số đếm khớp', async () => {
    renderPage('ktv')
    await waitFor(() => expect(tab(/^Chờ \(8\)$/).getAttribute('aria-selected')).toBe('true'), T)
    await waitRows(t => t.length === 8)
    expect(screen.getByText('Hiển thị 1–8 trên 8 ca chụp')).toBeTruthy()
    expect(bodyRows().some(r => r.textContent?.includes('Hoàng Văn Nam'))).toBe(true)
    // Tab chờ không dùng bộ lọc trạng thái: các ô trạng thái đều chưa tick.
    expect(statusBox('Chưa đọc').checked).toBe(false)
    expect(screen.getByText('Chưa chọn ca chụp')).toBeTruthy()
  })

  it('chuyển sang "Đã thực hiện" thì tick hết trạng thái và hiện các ca đã chụp', async () => {
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    fireEvent.click(tab(/Đã thực hiện/))
    await waitFor(() => expect(statusBox('Tất cả').checked).toBe(true), T)
    await waitRows(t => t.length === 20 && t.some(x => x.includes('Duyệt xong')))
    expect(tab(/Đã thực hiện/).getAttribute('aria-selected')).toBe('true')
    // Bỏ "Tất cả" thì không còn ô nào được tick (không lọc trạng thái).
    fireEvent.click(statusBox('Tất cả'))
    expect(statusBox('Chưa đọc').checked).toBe(false)
    // Chọn riêng "Đang đọc" thì chỉ còn 3 ca đang đọc.
    fireEvent.click(statusBox('Đang đọc'))
    await waitRows(t => t.length === 3 && t.every(x => x.includes('Đang đọc')))
    // Bỏ tick lại
    fireEvent.click(statusBox('Đang đọc'))
    expect(statusBox('Đang đọc').checked).toBe(false)
    // Quay về tab Chờ
    fireEvent.click(tab(/^Chờ/))
    await waitRows(t => t.length === 8)
  })

  it('ở tab "Chờ" mà tick một trạng thái thì tự sang "Đã thực hiện" chỉ với trạng thái đó; tick "Tất cả" thì bật hết', async () => {
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    fireEvent.click(statusBox('Đọc xong'))
    await waitRows(t => t.length === 3 && t.every(x => x.includes('Đọc xong')))
    expect(tab(/Đã thực hiện/).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(tab(/^Chờ/))
    await waitRows(t => t.length === 8)
    fireEvent.click(statusBox('Tất cả'))
    await waitFor(() => expect(statusBox('Chưa đọc').checked).toBe(true), T)
    expect(tab(/Đã thực hiện/).getAttribute('aria-selected')).toBe('true')
  })

  it('BS CĐHA mở trang: mặc định tab "Đã thực hiện" với Chưa đọc / Đang đọc / Đọc xong', async () => {
    renderPage('bscdha')
    await waitRows(t => t.length === 13)
    expect(statusBox('Chưa đọc').checked).toBe(true)
    expect(statusBox('Đang đọc').checked).toBe(true)
    expect(statusBox('Đọc xong').checked).toBe(true)
    expect(statusBox('Duyệt xong').checked).toBe(false)
  })

  it('đã có trạng thái được chọn thì quay lại tab "Đã thực hiện" giữ nguyên lựa chọn', async () => {
    renderPage('bscdha')
    await waitRows(t => t.length === 13)
    fireEvent.click(tab(/^Chờ/))
    await waitRows(t => t.length === 8)
    fireEvent.click(tab(/Đã thực hiện/))
    await waitRows(t => t.length === 13)
    expect(statusBox('Chưa đọc').checked).toBe(true)
    expect(statusBox('Duyệt xong').checked).toBe(false)
  })

  it('BS duyệt mở trang: mặc định Đọc xong / Đang duyệt / Duyệt xong', async () => {
    renderPage('bsduyet')
    await waitFor(() => expect(statusBox('Đang duyệt').checked).toBe(true), T)
    expect(statusBox('Đọc xong').checked).toBe(true)
    expect(statusBox('Duyệt xong').checked).toBe(true)
    expect(statusBox('Chưa đọc').checked).toBe(false)
    await waitRows(t => t.length > 0 && t.every(x => /Đọc xong|Đang duyệt|Duyệt xong/.test(x)))
  })

  it('tìm theo mã bệnh nhân / họ tên ở thanh trên, nút "Xóa bộ lọc" trả về đầy đủ', async () => {
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    fireEvent.change(screen.getByPlaceholderText('Mã bệnh nhân'), { target: { value: 'BN2608553' } })
    await waitRows(t => t.length === 1 && t[0].includes('Hoàng Văn Nam'))
    fireEvent.click(screen.getByTitle('Xóa bộ lọc'))
    await waitRows(t => t.length === 8)
    fireEvent.change(screen.getByPlaceholderText('Họ tên bệnh nhân'), { target: { value: 'Không ai có tên này' } })
    expect(await screen.findByText('Không có ca chụp nào', {}, T)).toBeTruthy()
  })

  it('lọc phía client theo chỉ định và bộ phận chụp trên trang hiện tại', async () => {
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    const [, , serviceSelect, bodyPartSelect] = screen.getAllByRole('combobox')
    fireEvent.change(serviceSelect, { target: { value: '2' } })
    await waitRows(t => t.length > 0 && t.every(x => x.includes('cột sống thắt lưng')))
    fireEvent.change(serviceSelect, { target: { value: '' } })
    fireEvent.change(bodyPartSelect, { target: { value: 'Bụng' } })
    await waitRows(t => t.length > 0 && t.every(x => x.includes('Bụng')))
  })

  it('lọc theo máy chụp trong cây máy và theo modality', async () => {
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    const box = (await screen.findByText('Máy siêu âm 01', {}, T)).closest('label')!.querySelector('input')!
    fireEvent.click(box)
    await waitRows(t => t.length > 0 && t.length < 8 && t.every(x => x.includes('Siêu âm')))
    fireEvent.click(box)
    await waitRows(t => t.length === 8)
    const modality = screen.getAllByRole('combobox')[0]
    fireEvent.change(modality, { target: { value: 'MR' } })
    await waitRows(t => t.length > 0 && t.every(x => x.includes('MRI')))
  })

  it('bấm tiêu đề cột để sắp xếp tăng → giảm → bỏ sắp xếp', async () => {
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    const codes = () => bodyRows().map(r => r.querySelectorAll('td')[2].textContent!)
    const header = within(mainTable()).getByRole('button', { name: 'Mã bệnh nhân' })
    fireEvent.click(header)
    await waitFor(() => {
      const c = codes()
      expect([...c].sort()).toEqual(c)
    }, T)
    fireEvent.click(header)
    await waitFor(() => {
      const c = codes()
      expect([...c].sort().reverse()).toEqual(c)
    }, T)
    fireEvent.click(header)
    // Bỏ sắp xếp: vẫn đủ 8 dòng
    await waitRows(t => t.length === 8)
  })

  it('phân trang: tab "Đã thực hiện" có nhiều trang, sang trang 2 rồi đổi cỡ trang 50', async () => {
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    fireEvent.click(tab(/Đã thực hiện/))
    await waitRows(t => t.length === 20)
    const summary = await screen.findByText(/^Hiển thị 1–20 trên \d+ ca chụp$/, {}, T)
    const total = Number(/trên (\d+)/.exec(summary.textContent!)![1])
    expect(total).toBeGreaterThan(20)
    fireEvent.click(screen.getByRole('button', { name: '2' }))
    await waitFor(() => expect(screen.getByText(`Hiển thị 21–${Math.min(40, total)} trên ${total} ca chụp`)).toBeTruthy(), T)
    const pageSize = screen.getAllByRole('combobox').find(s => (s as HTMLSelectElement).value === '20')!
    fireEvent.change(pageSize, { target: { value: '50' } })
    await waitRows(t => t.length === Math.min(50, total))
  })

  it('đổi trường thời gian lọc vẫn tải lại danh sách', async () => {
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    const timeSelect = screen.getAllByRole('combobox').find(s => (s as HTMLSelectElement).value === 'SCHEDULED')!
    const spy = vi.spyOn(api, 'request')
    fireEvent.change(timeSelect, { target: { value: 'ORDERED' } })
    await waitFor(() => expect(spy.mock.calls.some(c => c[0].path === '/studies'
      && (c[0].query as Record<string, unknown>).time_field === 'ORDERED')).toBe(true), T)
  })

  it('"Tải danh sách" tải CSV theo bộ lọc hiện tại và báo thành công', async () => {
    const create = vi.fn(() => 'blob:csv')
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }))
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
    const blobSpy = vi.spyOn(api, 'requestBlob')
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    fireEvent.click(screen.getByRole('button', { name: 'Tải danh sách' }))
    expect(await screen.findByText('Đã tải danh sách ca chụp', {}, T)).toBeTruthy()
    expect(downloads).toHaveLength(1)
    expect(downloads[0]).toMatch(/^danh-sach-ca-chup_.*\.csv$/)
    expect(blobSpy.mock.calls[0][0]).toMatchObject({ path: '/studies/export', query: { tab: 'PENDING', page: 1, page_size: 5000 } })
  })

  it('tải danh sách lỗi thì hiện banner lỗi + toast, bấm "Ẩn" thì banner biến mất', async () => {
    vi.spyOn(api, 'requestBlob').mockRejectedValue(new ApiError(500, 'EXPORT_FAILED', 'Máy chủ không xuất được CSV.'))
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    fireEvent.click(screen.getByRole('button', { name: 'Tải danh sách' }))
    expect(await screen.findByText('Không tải được danh sách', {}, T)).toBeTruthy()
    const banner = screen.getAllByText('Máy chủ không xuất được CSV.').find(e => e.tagName === 'SPAN')!
    expect(banner).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ẩn' }))
    await waitFor(() => expect(screen.queryAllByText('Máy chủ không xuất được CSV.').filter(e => e.tagName === 'SPAN')).toHaveLength(0))
  })

  it('tải danh sách lỗi không phải Error thì dùng câu báo chung', async () => {
    vi.spyOn(api, 'requestBlob').mockRejectedValue('hỏng')
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    fireEvent.click(screen.getByRole('button', { name: 'Tải danh sách' }))
    expect((await screen.findAllByText('Không tải được danh sách.', {}, T)).length).toBeGreaterThanOrEqual(1)
  })

  it('"In danh sách" ghi audit PRINT với số dòng đang hiển thị rồi mở hộp thoại in', async () => {
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    fireEvent.click(screen.getByRole('button', { name: 'In danh sách' }))
    expect(await screen.findByText('Đã mở hộp thoại in danh sách', {}, T)).toBeTruthy()
    expect(screen.getByText('• 8 ca chụp')).toBeTruthy()
    const audit = reqSpy.mock.calls.find(c => c[0].path === '/patients/export-events')!
    expect(audit[0].body).toEqual({ target: 'STUDIES', mode: 'PRINT', row_count: 8, patient_id: null })
    expect(fakeWin.print).toHaveBeenCalledTimes(1)
    const doc = document.querySelector('iframe')!.contentDocument!
    expect(doc.querySelectorAll('tbody tr')).toHaveLength(8)
    expect(doc.body.textContent).toContain('Tab Chờ thực hiện')
  })

  it('in danh sách chỉ có một bệnh nhân thì audit kèm patient_id; lỗi ghi audit thì báo lỗi in', async () => {
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    fireEvent.change(screen.getByPlaceholderText('Mã bệnh nhân'), { target: { value: 'BN2608553' } })
    await waitRows(t => t.length === 1)
    fireEvent.click(screen.getByRole('button', { name: 'In danh sách' }))
    await screen.findByText('Đã mở hộp thoại in danh sách', {}, T)
    const audit = reqSpy.mock.calls.find(c => c[0].path === '/patients/export-events')!
    expect(audit[0].body).toMatchObject({ row_count: 1, patient_id: 5 })

    reqSpy.mockImplementation(() => Promise.reject(new Error('Không ghi được audit.')))
    fireEvent.click(screen.getByRole('button', { name: 'In danh sách' }))
    expect(await screen.findByText('Không in được danh sách', {}, T)).toBeTruthy()
    expect(screen.getAllByText('Không ghi được audit.').length).toBeGreaterThanOrEqual(1)
  })

  it('in danh sách lỗi không phải Error thì dùng câu báo chung', async () => {
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    vi.spyOn(api, 'request').mockRejectedValue('x')
    fireEvent.click(screen.getByRole('button', { name: 'In danh sách' }))
    expect((await screen.findAllByText('Không in được danh sách.', {}, T)).length).toBeGreaterThanOrEqual(1)
  })

  it('ADMIN: in / tải toàn bộ danh sách từ menu cấu hình (cả hai tab)', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }))
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const blobSpy = vi.spyOn(api, 'requestBlob')
    renderPage('admin')
    await waitRows(t => t.length === 8)
    fireEvent.click(screen.getByTitle('Cấu hình hệ thống & Quản trị'))
    fireEvent.click(screen.getByRole('button', { name: 'In toàn bộ danh sách' }))
    expect(await screen.findByText('Đã mở hộp thoại in danh sách', {}, T)).toBeTruthy()
    const doc = document.querySelector('iframe')!.contentDocument!
    expect(doc.body.textContent).toContain('Toàn bộ danh sách')
    expect(doc.querySelectorAll('tbody tr').length).toBeGreaterThan(30)

    fireEvent.click(screen.getByTitle('Cấu hình hệ thống & Quản trị'))
    fireEvent.click(screen.getByRole('button', { name: 'Tải toàn bộ danh sách' }))
    expect(await screen.findByText('Đã tải danh sách ca chụp', {}, T)).toBeTruthy()
    const q = blobSpy.mock.calls[0][0].query as Record<string, unknown>
    expect(q.tab).toBeUndefined()
    expect(q.page_size).toBe(5000)
  })

  it('API danh sách lỗi thì hiện banner lỗi màu đỏ với thông báo máy chủ', async () => {
    const orig = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(req => (req.path === '/studies'
      ? Promise.reject(new ApiError(500, 'INTERNAL', 'Máy chủ worklist đang lỗi.'))
      : orig(req)))
    renderPage('ktv')
    expect(await screen.findByText('Máy chủ worklist đang lỗi.', {}, T)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Ẩn' })).toBeNull()
  })

  it('API trả 403 thì banner hiện màu cảnh báo', async () => {
    const orig = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(req => (req.path === '/studies/status-counts'
      ? Promise.reject(new ApiError(403, 'FORBIDDEN', 'Không đủ quyền xem số đếm.'))
      : orig(req)))
    renderPage('ktv')
    const msg = await screen.findByText('Không đủ quyền xem số đếm.', {}, T)
    expect(msg.parentElement!.className).toContain('bg-[#fdf9ef]')
  })

  it('tự động làm mới theo cấu hình hệ thống', async () => {
    updateSystemConfig({ autoRefreshSeconds: 30, defaultPageSize: 10 })
    const intervals: { fn: () => void; ms: number }[] = []
    const realSet = window.setInterval.bind(window)
    vi.spyOn(window, 'setInterval').mockImplementation(((fn: () => void, ms: number) => {
      if (ms === 30000) { intervals.push({ fn, ms }); return 999 as unknown as number }
      return realSet(fn, ms)
    }) as typeof window.setInterval)
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    expect(reqSpy.mock.calls.find(c => c[0].path === '/studies')![0].query).toMatchObject({ page_size: 10 })
    expect(intervals).toHaveLength(1)
    const before = reqSpy.mock.calls.filter(c => c[0].path === '/studies').length
    intervals[0].fn()
    await waitFor(() => expect(reqSpy.mock.calls.filter(c => c[0].path === '/studies').length).toBeGreaterThan(before), T)
  })

  it('nút "Tải lại" gọi lại danh sách', async () => {
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('ktv')
    await waitRows(t => t.length === 8)
    const before = reqSpy.mock.calls.filter(c => c[0].path === '/studies').length
    fireEvent.click(screen.getByTitle('Tải lại'))
    await waitFor(() => expect(reqSpy.mock.calls.filter(c => c[0].path === '/studies').length).toBeGreaterThan(before), T)
  })
})
