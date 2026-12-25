import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/shared/api/client'
import { ApiError } from '@/shared/api/http'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { SERVICE_ITEMS } from '@/shared/api/mock/seed'
import { resetSystemConfig, updateSystemConfig } from '@/shared/lib/systemConfig'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import { seedCount, seedFirstPage } from '@/test/seed'
import { blobBytes, readStoredZip } from '@/test/zipReader'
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

/** Trang đầu của tab "Chờ": đủ số dòng, không dòng nào mang trạng thái đã chụp (tab này ẩn cột trạng thái). */
const isPendingPage = (pageSize = 20) => (rows: string[]) =>
  rows.length === seedFirstPage(['SCHEDULED'], pageSize)
  && !rows.some(r => /Chưa đọc|Đang đọc|Đọc xong|Đang duyệt|Duyệt xong|Đã hủy/.test(r))

/** Trang đầu của danh sách mặc định của BS CĐHA. */
const isReadingPage = (rows: string[]) =>
  rows.length === seedFirstPage(['UNREAD', 'READING', 'READ']) && rows.every(r => /Chưa đọc|Đang đọc|Đọc xong/.test(r))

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

  it('KTV mở trang: tab "Chờ" đang chọn, chỉ có ca SCHEDULED, số đếm khớp', async () => {
    renderPage('ktv')
    const pending = seedCount('SCHEDULED')
    await waitFor(() => expect(tab(new RegExp(`^Chờ \\(${pending}\\)$`)).getAttribute('aria-selected')).toBe('true'), T)
    await waitRows(isPendingPage())
    expect(screen.getByText(`Hiển thị 1–${seedFirstPage(['SCHEDULED'])} trên ${pending} ca chụp`)).toBeTruthy()
    expect(bodyRows().some(r => r.textContent?.includes('Hoàng Văn Nam'))).toBe(true)
    // Tab chờ không dùng bộ lọc trạng thái: các ô trạng thái đều chưa tick.
    expect(statusBox('Chưa đọc').checked).toBe(false)
    expect(screen.getByText('Chưa chọn ca chụp')).toBeTruthy()
  })

  it('chuyển sang "Đã thực hiện" thì tick hết trạng thái và hiện các ca đã chụp', async () => {
    renderPage('ktv')
    await waitRows(isPendingPage())
    fireEvent.click(tab(/Đã thực hiện/))
    await waitFor(() => expect(statusBox('Tất cả').checked).toBe(true), T)
    await waitRows(t => t.length === 20 && t.some(x => x.includes('Duyệt xong')))
    expect(tab(/Đã thực hiện/).getAttribute('aria-selected')).toBe('true')
    // Bỏ "Tất cả" thì không còn ô nào được tick (không lọc trạng thái).
    fireEvent.click(statusBox('Tất cả'))
    expect(statusBox('Chưa đọc').checked).toBe(false)
    // Chọn riêng "Đang đọc" thì chỉ còn các ca đang đọc.
    fireEvent.click(statusBox('Đang đọc'))
    await waitRows(t => t.length === seedCount('READING') && t.every(x => x.includes('Đang đọc')))
    // Bỏ tick lại
    fireEvent.click(statusBox('Đang đọc'))
    expect(statusBox('Đang đọc').checked).toBe(false)
    // Quay về tab Chờ
    fireEvent.click(tab(/^Chờ/))
    await waitRows(isPendingPage())
  })

  it('ở tab "Chờ" mà tick một trạng thái thì tự sang "Đã thực hiện" chỉ với trạng thái đó; tick "Tất cả" thì bật hết', async () => {
    renderPage('ktv')
    await waitRows(isPendingPage())
    fireEvent.click(statusBox('Đọc xong'))
    await waitRows(t => t.length === seedCount('READ') && t.every(x => x.includes('Đọc xong')))
    expect(tab(/Đã thực hiện/).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(tab(/^Chờ/))
    await waitRows(isPendingPage())
    fireEvent.click(statusBox('Tất cả'))
    await waitFor(() => expect(statusBox('Chưa đọc').checked).toBe(true), T)
    expect(tab(/Đã thực hiện/).getAttribute('aria-selected')).toBe('true')
  })

  it('BS CĐHA mở trang: mặc định tab "Đã thực hiện" với Chưa đọc / Đang đọc / Đọc xong', async () => {
    renderPage('bscdha')
    await waitRows(isReadingPage)
    expect(statusBox('Chưa đọc').checked).toBe(true)
    expect(statusBox('Đang đọc').checked).toBe(true)
    expect(statusBox('Đọc xong').checked).toBe(true)
    expect(statusBox('Duyệt xong').checked).toBe(false)
  })

  it('đã có trạng thái được chọn thì quay lại tab "Đã thực hiện" giữ nguyên lựa chọn', async () => {
    renderPage('bscdha')
    await waitRows(isReadingPage)
    fireEvent.click(tab(/^Chờ/))
    await waitRows(isPendingPage())
    fireEvent.click(tab(/Đã thực hiện/))
    await waitRows(isReadingPage)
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
    await waitRows(isPendingPage())
    fireEvent.change(screen.getByPlaceholderText('Mã bệnh nhân'), { target: { value: 'BN2608553' } })
    await waitRows(t => t.length === 1 && t[0].includes('Hoàng Văn Nam'))
    fireEvent.click(screen.getByTitle('Xóa bộ lọc'))
    await waitRows(isPendingPage())
    fireEvent.change(screen.getByPlaceholderText('Họ tên bệnh nhân'), { target: { value: 'Không ai có tên này' } })
    // Hai bản (thẻ cho màn hình nhỏ, bảng từ `md`), CSS chỉ hiện một.
    expect(await screen.findAllByText('Không có ca chụp nào', {}, T)).toHaveLength(2)
  })

  it('lọc theo chỉ định và bộ phận chụp trên cả danh sách, không chỉ trang đang xem', async () => {
    renderPage('ktv')
    await waitRows(isPendingPage())
    fireEvent.click(tab(/Đã thực hiện/))
    await waitRows(t => t.length === 20)
    const total = () => Number(/trên (\d+)/.exec(screen.getByText(/^Hiển thị .* ca chụp$/).textContent!)![1])
    const all = total()
    const bodyPartSelect = screen.getByRole('combobox', { name: 'Bộ phận chụp' })
    fireEvent.change(bodyPartSelect, { target: { value: 'Bụng' } })
    const expected = mockDbForTests.studies.filter(s => s.status !== 'SCHEDULED'
      && SERVICE_ITEMS.find(i => i.id === s.service_item_id)?.body_part === 'Bụng').length
    await waitFor(() => expect(total()).toBe(expected), T)
    expect(expected).toBeLessThan(all)
    await waitRows(t => t.length === Math.min(20, expected))
    fireEvent.change(bodyPartSelect, { target: { value: '' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Chỉ định' }), { target: { value: '2' } })
    await waitRows(t => t.length > 0 && t.every(x => x.includes('cột sống thắt lưng')))
  })

  it('lọc theo loại máy rồi tên máy; "Xóa bộ lọc" trả về đầy đủ', async () => {
    renderPage('ktv')
    await waitRows(isPendingPage())
    const type = screen.getByRole('combobox', { name: 'Loại máy' }) as HTMLSelectElement
    const device = screen.getByRole('combobox', { name: 'Tên máy' }) as HTMLSelectElement
    expect(device.disabled).toBe(true)
    fireEvent.change(type, { target: { value: 'US' } })
    await waitRows(t => t.length > 0 && t.length < seedCount('SCHEDULED') && t.every(x => x.includes('Siêu âm')))
    await within(device).findByText('Máy siêu âm 01', {}, T)
    const spy = vi.spyOn(api, 'request')
    fireEvent.change(device, { target: { value: '4' } })
    await waitFor(() => expect(spy.mock.calls.some(c => c[0].path === '/studies'
      && JSON.stringify((c[0].query as Record<string, unknown>).device_id) === '[4]')).toBe(true), T)
    fireEvent.change(type, { target: { value: 'MRI' } })
    await waitRows(t => t.length > 0 && t.every(x => x.includes('MRI')))
    expect(device.value).toBe('')
    expect(screen.getByRole('button', { name: 'Bộ lọc máy chụp và ca chụp' }).textContent).toBe('Bộ lọc (1)')
    fireEvent.click(screen.getByTitle('Xóa bộ lọc'))
    await waitRows(isPendingPage())
    expect(type.value).toBe('')
  })

  it('không còn panel "Danh sách máy"; tên khoa nằm trên đầu trang', async () => {
    renderPage('ktv')
    expect(await screen.findByRole('heading', { level: 1, name: 'Chẩn đoán hình ảnh' }, T)).toBeTruthy()
    expect(screen.queryByText('Danh sách máy')).toBeNull()
  })

  it('bấm tiêu đề cột để sắp xếp tăng → giảm → bỏ sắp xếp', async () => {
    renderPage('ktv')
    await waitRows(isPendingPage())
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
    // Bỏ sắp xếp: vẫn đủ dòng
    await waitRows(isPendingPage())
  })

  it('phân trang: tab "Đã thực hiện" có nhiều trang, sang trang 2 rồi đổi cỡ trang 50', async () => {
    renderPage('ktv')
    await waitRows(isPendingPage())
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
    await waitRows(isPendingPage())
    const timeSelect = screen.getAllByRole('combobox').find(s => (s as HTMLSelectElement).value === 'SCHEDULED')!
    const spy = vi.spyOn(api, 'request')
    fireEvent.change(timeSelect, { target: { value: 'ORDERED' } })
    await waitFor(() => expect(spy.mock.calls.some(c => c[0].path === '/studies'
      && (c[0].query as Record<string, unknown>).time_field === 'ORDERED')).toBe(true), T)
  })

  it('"Tải danh sách" tải file Word (.docx) gồm mọi ca khớp bộ lọc, ghi audit EXPORT, báo thành công', async () => {
    const blobs: Blob[] = []
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: vi.fn((b: Blob) => { blobs.push(b); return 'blob:docx' }), revokeObjectURL: vi.fn(),
    }))
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('ktv')
    await waitRows(isPendingPage())
    fireEvent.click(screen.getByRole('button', { name: 'Tải danh sách' }))
    expect(await screen.findByText('Đã tải danh sách ca chụp', {}, T)).toBeTruthy()
    expect(screen.getByText(`• ${seedCount('SCHEDULED')} ca chụp`)).toBeTruthy()
    expect(downloads).toEqual([expect.stringMatching(/^danh-sach-ca-chup_cho_\d{8}-\d{4}\.docx$/)])
    expect(blobs[0].type).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    const bytes = await blobBytes(blobs[0])
    const xml = readStoredZip(bytes)['word/document.xml']
    expect(xml).toContain(`Tab Chờ thực hiện · Tổng số dòng: ${seedCount('SCHEDULED')}`)
    expect(xml.match(/<w:tr>/g)).toHaveLength(seedCount('SCHEDULED') + 1) // tiêu đề + các ca
    // Lấy dữ liệu theo đúng bộ lọc đang xem (tab Chờ), trang 200 dòng; ghi audit EXPORT.
    expect(reqSpy.mock.calls.some(([r]) => r.path === '/studies'
      && (r.query as Record<string, unknown>).page_size === 200 && (r.query as Record<string, unknown>).tab === 'PENDING')).toBe(true)
    const audit = reqSpy.mock.calls.find(([r]) => r.path === '/patients/export-events')!
    expect(audit[0].body).toEqual({ target: 'STUDIES', mode: 'EXPORT', row_count: seedCount('SCHEDULED'), patient_id: null })
  })

  it('tải danh sách lỗi thì hiện banner lỗi + toast, bấm "Ẩn" thì banner biến mất', async () => {
    renderPage('ktv')
    await waitRows(isPendingPage())
    const request = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(req => req.path === '/patients/export-events'
      ? Promise.reject(new ApiError(500, 'EXPORT_FAILED', 'Máy chủ không ghi nhận được lần tải.'))
      : request(req))
    fireEvent.click(screen.getByRole('button', { name: 'Tải danh sách' }))
    expect(await screen.findByText('Không tải được danh sách', {}, T)).toBeTruthy()
    const banner = screen.getAllByText('Máy chủ không ghi nhận được lần tải.').find(e => e.tagName === 'SPAN')!
    expect(banner).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ẩn' }))
    await waitFor(() => expect(screen.queryAllByText('Máy chủ không ghi nhận được lần tải.').filter(e => e.tagName === 'SPAN')).toHaveLength(0))
  })

  it('tải danh sách lỗi không phải Error thì dùng câu báo chung', async () => {
    renderPage('ktv')
    await waitRows(isPendingPage())
    vi.spyOn(api, 'request').mockRejectedValue('hỏng')
    fireEvent.click(screen.getByRole('button', { name: 'Tải danh sách' }))
    expect((await screen.findAllByText('Không tải được danh sách.', {}, T)).length).toBeGreaterThanOrEqual(1)
  })

  it('"In danh sách" ghi audit PRINT với số dòng đang hiển thị rồi mở hộp thoại in', async () => {
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('ktv')
    await waitRows(isPendingPage())
    fireEvent.click(screen.getByRole('button', { name: 'In danh sách' }))
    expect(await screen.findByText('Đã mở hộp thoại in danh sách', {}, T)).toBeTruthy()
    expect(screen.getByText(`• ${seedCount('SCHEDULED')} ca chụp`)).toBeTruthy()
    const audit = reqSpy.mock.calls.find(c => c[0].path === '/patients/export-events')!
    expect(audit[0].body).toEqual({ target: 'STUDIES', mode: 'PRINT', row_count: seedFirstPage(['SCHEDULED']), patient_id: null })
    expect(fakeWin.print).toHaveBeenCalledTimes(1)
    const doc = document.querySelector('iframe')!.contentDocument!
    expect(doc.querySelectorAll('tbody tr')).toHaveLength(seedFirstPage(['SCHEDULED']))
    expect(doc.body.textContent).toContain('Tab Chờ thực hiện')
  })

  it('in danh sách chỉ có một bệnh nhân thì audit kèm patient_id; lỗi ghi audit thì báo lỗi in', async () => {
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('ktv')
    await waitRows(isPendingPage())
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
    await waitRows(isPendingPage())
    vi.spyOn(api, 'request').mockRejectedValue('x')
    fireEvent.click(screen.getByRole('button', { name: 'In danh sách' }))
    expect((await screen.findAllByText('Không in được danh sách.', {}, T)).length).toBeGreaterThanOrEqual(1)
  })

  it('ADMIN: in / tải toàn bộ danh sách từ menu cấu hình (cả hai tab)', async () => {
    const blobs: Blob[] = []
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: vi.fn((b: Blob) => { blobs.push(b); return 'blob:x' }), revokeObjectURL: vi.fn(),
    }))
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
    renderPage('admin')
    await waitRows(isPendingPage())
    fireEvent.click(screen.getByTitle('Cấu hình hệ thống & Quản trị'))
    fireEvent.click(screen.getByRole('button', { name: 'In toàn bộ danh sách' }))
    expect(await screen.findByText('Đã mở hộp thoại in danh sách', {}, T)).toBeTruthy()
    const doc = document.querySelector('iframe')!.contentDocument!
    expect(doc.body.textContent).toContain('Toàn bộ danh sách')
    expect(doc.querySelectorAll('tbody tr').length).toBeGreaterThan(30)

    fireEvent.click(screen.getByTitle('Cấu hình hệ thống & Quản trị'))
    fireEvent.click(screen.getByRole('button', { name: 'Tải toàn bộ danh sách' }))
    expect(await screen.findByText('Đã tải danh sách ca chụp', {}, T)).toBeTruthy()
    expect(downloads[0]).toMatch(/^danh-sach-ca-chup_toan-bo_.*\.docx$/)
    const xml = readStoredZip(await blobBytes(blobs[0]))['word/document.xml']
    expect(xml).toContain('Toàn bộ danh sách')
    // Cả hai tab: nhiều hơn số ca của tab Chờ.
    expect((xml.match(/<w:tr>/g) ?? []).length - 1).toBeGreaterThan(30)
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
    await waitRows(isPendingPage(10))
    expect(reqSpy.mock.calls.find(c => c[0].path === '/studies')![0].query).toMatchObject({ page_size: 10 })
    expect(intervals).toHaveLength(1)
    const before = reqSpy.mock.calls.filter(c => c[0].path === '/studies').length
    intervals[0].fn()
    await waitFor(() => expect(reqSpy.mock.calls.filter(c => c[0].path === '/studies').length).toBeGreaterThan(before), T)
  })

  it('nút "Tải lại" gọi lại danh sách', async () => {
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('ktv')
    await waitRows(isPendingPage())
    const before = reqSpy.mock.calls.filter(c => c[0].path === '/studies').length
    fireEvent.click(screen.getByTitle('Tải lại'))
    await waitFor(() => expect(reqSpy.mock.calls.filter(c => c[0].path === '/studies').length).toBeGreaterThan(before), T)
  })
})
