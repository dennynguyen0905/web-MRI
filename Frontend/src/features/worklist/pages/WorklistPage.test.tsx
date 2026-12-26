import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/shared/api/client'
import { ApiError } from '@/shared/api/http'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { SERVICE_ITEMS } from '@/shared/api/mock/seed'
import { resetSystemConfig, updateSystemConfig } from '@/shared/lib/systemConfig'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import { seedCount, seedFirstPage } from '@/test/seed'
import { compactNumber } from '@/shared/lib/format'
import type { StudyStatus } from '@/shared/lib/types'
import { blobBytes, readStoredZip } from '@/test/zipReader'
import { WorklistPage } from './WorklistPage'

const T = { timeout: 3000 }

const renderPage = (username: SeedUsername) => renderWithProviders(<WorklistPage />, { username })

/** Bảng worklist chính là bảng đầu tiên trong `<main>`. */
const mainTable = () => document.querySelector('main table') as HTMLTableElement
const bodyRows = () => Array.from(mainTable().querySelectorAll('tbody tr'))
const tab = (name: RegExp) => screen.getByRole('tab', { name })
const tabList = () => screen.getByRole('tablist', { name: 'Chế độ xem worklist' })
const selectedTab = () => within(tabList()).getAllByRole('tab').find(t => t.getAttribute('aria-selected') === 'true')!

/** Trạng thái của từng tab — chép lại bảng ở spec để test không tự dựa vào chính code đang kiểm. */
const TAB_SPEC: { key: string; label: string; statuses: StudyStatus[]; rowText: RegExp }[] = [
  { key: 'ALL', label: 'Tất cả', statuses: [], rowText: /./ },
  { key: 'ACTION', label: 'Chờ chụp / Chờ đọc', statuses: ['SCHEDULED', 'UNREAD', 'READING'], rowText: /Chờ thực hiện|Chưa đọc|Đang đọc/ },
  { key: 'REVIEW', label: 'Đang duyệt', statuses: ['READ', 'APPROVING'], rowText: /Đọc xong|Đang duyệt/ },
  { key: 'APPROVED', label: 'Duyệt xong', statuses: ['APPROVED'], rowText: /Duyệt xong/ },
  { key: 'CANCELLED', label: 'Đã hủy', statuses: ['CANCELLED'], rowText: /Đã hủy/ },
]
const ALL_STATUSES: StudyStatus[] = ['SCHEDULED', 'UNREAD', 'READING', 'READ', 'APPROVING', 'APPROVED', 'CANCELLED']
const ACTION: StudyStatus[] = ['SCHEDULED', 'UNREAD', 'READING']
const REVIEW: StudyStatus[] = ['READ', 'APPROVING']
const countOf = (statuses: StudyStatus[]) => seedCount(...(statuses.length ? statuses : ALL_STATUSES))
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
/** Tên truy cập của một tab: `<nhãn> (<số ca>)`. */
const tabName = (label: string, statuses: StudyStatus[]) => `${label} (${compactNumber(countOf(statuses))})`
const tabByLabel = (label: string) => tab(new RegExp(`^${esc(label)} \\(`))

async function waitRows(predicate: (names: string[]) => boolean) {
  await waitFor(() => {
    const texts = bodyRows().map(r => r.textContent ?? '')
    expect(predicate(texts)).toBe(true)
  }, T)
}

/** Trang đầu của một tab: đủ số dòng, dòng nào cũng mang một trạng thái thuộc tab. */
const isTabPage = (statuses: StudyStatus[], rowText: RegExp, pageSize = 20) => (rows: string[]) =>
  rows.length === seedFirstPage(statuses.length ? statuses : ALL_STATUSES, pageSize) && rows.every(r => rowText.test(r))

/** Trang đầu của tab "Chờ chụp / Chờ đọc" — tab mặc định của KTV, BS CĐHA, lâm sàng. */
const isActionPage = (pageSize = 20) => isTabPage(ACTION, /Chờ thực hiện|Chưa đọc|Đang đọc/, pageSize)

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

  it('có đúng 5 tab theo thứ tự, tên dạng "<nhãn> (<số ca>)"; không còn ô tick trạng thái', async () => {
    renderPage('ktv')
    await waitRows(isActionPage())
    await waitFor(() => expect(within(tabList()).getAllByRole('tab').map(t => t.textContent))
      .toEqual(TAB_SPEC.map(t => tabName(t.label, t.statuses))), T)
    // Tên truy cập (E2E dựa vào dạng này), ví dụ "Chờ chụp / Chờ đọc (24)".
    for (const t of TAB_SPEC) expect(screen.getByRole('tab', { name: tabName(t.label, t.statuses) })).toBeTruthy()
    expect(within(tabList()).queryAllByRole('checkbox')).toHaveLength(0)
    expect(screen.queryByRole('checkbox', { name: /Chưa đọc|Đang đọc|Đọc xong/ })).toBeNull()
  })

  it('số trên tab = tổng số ca của các trạng thái thuộc tab; "Tất cả" = tổng', async () => {
    renderPage('ktv')
    await waitFor(() => expect(tabByLabel('Tất cả').textContent).toBe(`Tất cả (${compactNumber(mockDbForTests.studies.length)})`), T)
    expect(tabByLabel('Chờ chụp / Chờ đọc').textContent)
      .toBe(`Chờ chụp / Chờ đọc (${seedCount('SCHEDULED') + seedCount('UNREAD') + seedCount('READING')})`)
    expect(tabByLabel('Đang duyệt').textContent).toBe(`Đang duyệt (${seedCount('READ') + seedCount('APPROVING')})`)
    expect(tabByLabel('Duyệt xong').textContent).toBe(`Duyệt xong (${seedCount('APPROVED')})`)
    expect(tabByLabel('Đã hủy').textContent).toBe(`Đã hủy (${seedCount('CANCELLED')})`)
  })

  it('mỗi tab gửi GET /studies đúng danh sách status, không gửi tab; "Tất cả" không gửi status; bảng chỉ có ca của tab', async () => {
    const spy = vi.spyOn(api, 'request')
    renderPage('ktv')
    await waitRows(isActionPage())
    const lastQuery = () => spy.mock.calls.map(c => c[0]).filter(r => r.path === '/studies').at(-1)!.query as Record<string, unknown>
    for (const t of [...TAB_SPEC.slice(1), TAB_SPEC[0]]) {
      fireEvent.click(tabByLabel(t.label))
      expect(tabByLabel(t.label).getAttribute('aria-selected')).toBe('true')
      await waitFor(() => expect(lastQuery().status).toEqual(t.statuses.length ? t.statuses : undefined), T)
      expect(lastQuery()).not.toHaveProperty('tab')
      expect(lastQuery().page).toBe(1)
      await waitRows(isTabPage(t.statuses, t.rowText))
      const total = countOf(t.statuses)
      if (total > 0) {
        expect(screen.getByText(`Hiển thị 1–${seedFirstPage(t.statuses.length ? t.statuses : ALL_STATUSES)} trên ${total} ca chụp`)).toBeTruthy()
      }
    }
  })

  it('tab "Chờ chụp / Chờ đọc" có cột Trạng thái và vẫn giữ Mã BN, Ngày sinh, Tuổi cho KTV', async () => {
    renderPage('ktv')
    await waitRows(isActionPage())
    const headers = within(mainTable()).getAllByRole('columnheader').map(h => h.textContent)
    expect(headers.slice(0, 3)).toEqual(['STT', 'Trạng thái', 'Mã bệnh nhân'])
    for (const h of ['Ngày sinh', 'Tuổi']) expect(headers).toContain(h)
  })

  it('đổi tab thì về trang 1', async () => {
    renderPage('admin')
    await waitRows(t => t.length === 20)
    fireEvent.click(screen.getByRole('button', { name: '2' }))
    await waitFor(() => expect(screen.getByText(/^Hiển thị 21–/)).toBeTruthy(), T)
    fireEvent.click(tabByLabel('Đang duyệt'))
    await waitRows(isTabPage(REVIEW, /Đọc xong|Đang duyệt/))
    expect(screen.getByText(/^Hiển thị 1–/)).toBeTruthy()
  })

  it('tab mặc định theo vai trò: KTV, BS CĐHA, lâm sàng → Chờ chụp / Chờ đọc; BS duyệt → Đang duyệt; ADMIN → Tất cả', async () => {
    const cases: [SeedUsername, string][] = [
      ['ktv', 'Chờ chụp / Chờ đọc'], ['bscdha', 'Chờ chụp / Chờ đọc'], ['bslamsang', 'Chờ chụp / Chờ đọc'],
      ['bsduyet', 'Đang duyệt'], ['admin', 'Tất cả'],
    ]
    for (const [username, label] of cases) {
      const spy = vi.spyOn(api, 'request')
      renderPage(username)
      await waitFor(() => expect(selectedTab().textContent).toMatch(new RegExp(`^${esc(label)} \\(`)), T)
      await waitFor(() => expect(spy.mock.calls.some(c => c[0].path === '/studies')).toBe(true), T)
      // Lần gọi đầu đã đúng tab mặc định — không tải nhầm tab khác rồi mới nhảy.
      const first = spy.mock.calls.find(c => c[0].path === '/studies')![0].query as Record<string, unknown>
      const expected = TAB_SPEC.find(t => t.label === label)!.statuses
      expect(first.status).toEqual(expected.length ? expected : undefined)
      spy.mockRestore()
      cleanup()
    }
  })

  it('"Đã hủy" giảm độ nổi bật: tách riêng, data-variant="muted", đang chọn thì không dùng nền brand', async () => {
    renderPage('ktv')
    await waitRows(isActionPage())
    const cancelled = tabByLabel('Đã hủy')
    expect(cancelled.getAttribute('data-variant')).toBe('muted')
    for (const label of ['Tất cả', 'Chờ chụp / Chờ đọc', 'Đang duyệt', 'Duyệt xong']) {
      expect(tabByLabel(label).getAttribute('data-variant')).toBe('default')
    }
    expect(tabByLabel('Chờ chụp / Chờ đọc').className).toContain('bg-brand-600')
    // Có vạch ngăn ngay trước tab "Đã hủy".
    expect(cancelled.previousElementSibling?.getAttribute('aria-hidden')).toBe('true')
    fireEvent.click(cancelled)
    expect(cancelled.getAttribute('aria-selected')).toBe('true')
    expect(cancelled.className).not.toContain('bg-brand-600')
    expect(cancelled.className).not.toMatch(/red|#c81e1e/)
    await waitRows(isTabPage(['CANCELLED'], /Đã hủy/))
  })

  it('phím ←/→ chuyển tab (vòng tròn), Home/End về đầu/cuối; chỉ tab đang chọn nằm trong thứ tự Tab', async () => {
    renderPage('ktv')
    await waitRows(isActionPage())
    const action = tabByLabel('Chờ chụp / Chờ đọc')
    expect(action.tabIndex).toBe(0)
    expect(tabByLabel('Đang duyệt').tabIndex).toBe(-1)
    action.focus()
    fireEvent.keyDown(action, { key: 'ArrowRight' })
    expect(tabByLabel('Đang duyệt').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(tabByLabel('Đang duyệt'))
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
    expect(tabByLabel('Tất cả').getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' })
    expect(tabByLabel('Đã hủy').getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(tabByLabel('Tất cả').getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(document.activeElement!, { key: 'End' })
    expect(tabByLabel('Đã hủy').getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(document.activeElement!, { key: 'Home' })
    expect(tabByLabel('Tất cả').getAttribute('aria-selected')).toBe('true')
    // Phím khác không đổi tab.
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' })
    expect(tabByLabel('Tất cả').getAttribute('aria-selected')).toBe('true')
    await waitRows(t => t.length === 20)
  })

  it('"Xóa bộ lọc" giữ nguyên tab đang xem', async () => {
    renderPage('ktv')
    await waitRows(isActionPage())
    fireEvent.click(tabByLabel('Duyệt xong'))
    await waitRows(isTabPage(['APPROVED'], /Duyệt xong/))
    fireEvent.click(screen.getByTitle('Xóa bộ lọc'))
    expect(tabByLabel('Duyệt xong').getAttribute('aria-selected')).toBe('true')
    await waitRows(isTabPage(['APPROVED'], /Duyệt xong/))
  })

  it('tìm theo mã bệnh nhân / họ tên ở thanh trên, nút "Xóa bộ lọc" trả về đầy đủ', async () => {
    renderPage('ktv')
    await waitRows(isActionPage())
    fireEvent.change(screen.getByPlaceholderText('Mã bệnh nhân'), { target: { value: 'BN2608553' } })
    await waitRows(t => t.length === 1 && t[0].includes('Hoàng Văn Nam'))
    fireEvent.click(screen.getByTitle('Xóa bộ lọc'))
    await waitRows(isActionPage())
    fireEvent.change(screen.getByPlaceholderText('Họ tên bệnh nhân'), { target: { value: 'Không ai có tên này' } })
    // Hai bản (thẻ cho màn hình nhỏ, bảng từ `md`), CSS chỉ hiện một.
    expect(await screen.findAllByText('Không có ca chụp nào', {}, T)).toHaveLength(2)
  })

  it('lọc theo chỉ định và bộ phận chụp trên cả danh sách, không chỉ trang đang xem', async () => {
    renderPage('ktv')
    await waitRows(isActionPage())
    fireEvent.click(tabByLabel('Tất cả'))
    await waitRows(t => t.length === 20)
    const total = () => Number(/trên (\d+)/.exec(screen.getByText(/^Hiển thị .* ca chụp$/).textContent!)![1])
    const all = total()
    const bodyPartSelect = screen.getByRole('combobox', { name: 'Bộ phận chụp' })
    fireEvent.change(bodyPartSelect, { target: { value: 'Bụng' } })
    const expected = mockDbForTests.studies.filter(s => SERVICE_ITEMS.find(i => i.id === s.service_item_id)?.body_part === 'Bụng').length
    await waitFor(() => expect(total()).toBe(expected), T)
    expect(expected).toBeLessThan(all)
    await waitRows(t => t.length === Math.min(20, expected))
    fireEvent.change(bodyPartSelect, { target: { value: '' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Chỉ định' }), { target: { value: '2' } })
    await waitRows(t => t.length > 0 && t.every(x => x.includes('cột sống thắt lưng')))
  })

  it('lọc theo loại máy rồi tên máy; "Xóa bộ lọc" trả về đầy đủ', async () => {
    renderPage('ktv')
    await waitRows(isActionPage())
    const type = screen.getByRole('combobox', { name: 'Loại máy' }) as HTMLSelectElement
    const device = screen.getByRole('combobox', { name: 'Tên máy' }) as HTMLSelectElement
    expect(device.disabled).toBe(true)
    fireEvent.change(type, { target: { value: 'US' } })
    await waitRows(t => t.length > 0 && t.length < seedFirstPage(ACTION) && t.every(x => x.includes('Siêu âm')))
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
    await waitRows(isActionPage())
    expect(type.value).toBe('')
  })

  it('không còn panel "Danh sách máy"; tên khoa nằm trên đầu trang', async () => {
    renderPage('ktv')
    expect(await screen.findByRole('heading', { level: 1, name: 'Chẩn đoán hình ảnh' }, T)).toBeTruthy()
    expect(screen.queryByText('Danh sách máy')).toBeNull()
  })

  it('bấm tiêu đề cột để sắp xếp tăng → giảm → bỏ sắp xếp', async () => {
    renderPage('ktv')
    await waitRows(isActionPage())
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
    await waitRows(isActionPage())
  })

  it('phân trang: tab "Tất cả" có nhiều trang, sang trang 2 rồi đổi cỡ trang 50', async () => {
    renderPage('ktv')
    await waitRows(isActionPage())
    fireEvent.click(tabByLabel('Tất cả'))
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
    await waitRows(isActionPage())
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
    await waitRows(isActionPage())
    fireEvent.click(screen.getByRole('button', { name: 'Tải danh sách' }))
    expect(await screen.findByText('Đã tải danh sách ca chụp', {}, T)).toBeTruthy()
    expect(screen.getByText(`• ${countOf(ACTION)} ca chụp`)).toBeTruthy()
    expect(downloads).toEqual([expect.stringMatching(/^danh-sach-ca-chup_cho-chup-doc_\d{8}-\d{4}\.docx$/)])
    expect(blobs[0].type).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    const bytes = await blobBytes(blobs[0])
    const xml = readStoredZip(bytes)['word/document.xml']
    expect(xml).toContain(`Tab Chờ chụp / Chờ đọc · Tổng số dòng: ${countOf(ACTION)}`)
    expect(xml.match(/<w:tr>/g)).toHaveLength(countOf(ACTION) + 1) // tiêu đề + các ca
    // Lấy dữ liệu theo đúng bộ lọc đang xem (tab Chờ chụp / Chờ đọc), trang 200 dòng; ghi audit EXPORT.
    const exportCall = reqSpy.mock.calls.find(([r]) => r.path === '/studies'
      && (r.query as Record<string, unknown>).page_size === 200)!
    expect((exportCall[0].query as Record<string, unknown>).status).toEqual(ACTION)
    expect(exportCall[0].query).not.toHaveProperty('tab')
    const audit = reqSpy.mock.calls.find(([r]) => r.path === '/patients/export-events')!
    expect(audit[0].body).toEqual({ target: 'STUDIES', mode: 'EXPORT', row_count: countOf(ACTION), patient_id: null })
  })

  it('tải danh sách lỗi thì hiện banner lỗi + toast, bấm "Ẩn" thì banner biến mất', async () => {
    renderPage('ktv')
    await waitRows(isActionPage())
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
    await waitRows(isActionPage())
    vi.spyOn(api, 'request').mockRejectedValue('hỏng')
    fireEvent.click(screen.getByRole('button', { name: 'Tải danh sách' }))
    expect((await screen.findAllByText('Không tải được danh sách.', {}, T)).length).toBeGreaterThanOrEqual(1)
  })

  it('"In danh sách" ghi audit PRINT với số dòng đang hiển thị rồi mở hộp thoại in', async () => {
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('ktv')
    await waitRows(isActionPage())
    fireEvent.click(screen.getByRole('button', { name: 'In danh sách' }))
    expect(await screen.findByText('Đã mở hộp thoại in danh sách', {}, T)).toBeTruthy()
    expect(screen.getByText(`• ${seedFirstPage(ACTION)} ca chụp`)).toBeTruthy()
    const audit = reqSpy.mock.calls.find(c => c[0].path === '/patients/export-events')!
    expect(audit[0].body).toEqual({ target: 'STUDIES', mode: 'PRINT', row_count: seedFirstPage(ACTION), patient_id: null })
    expect(fakeWin.print).toHaveBeenCalledTimes(1)
    const doc = document.querySelector('iframe')!.contentDocument!
    expect(doc.querySelectorAll('tbody tr')).toHaveLength(seedFirstPage(ACTION))
    expect(doc.body.textContent).toContain('Tab Chờ chụp / Chờ đọc')
  })

  it('in danh sách chỉ có một bệnh nhân thì audit kèm patient_id; lỗi ghi audit thì báo lỗi in', async () => {
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('ktv')
    await waitRows(isActionPage())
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
    await waitRows(isActionPage())
    vi.spyOn(api, 'request').mockRejectedValue('x')
    fireEvent.click(screen.getByRole('button', { name: 'In danh sách' }))
    expect((await screen.findAllByText('Không in được danh sách.', {}, T)).length).toBeGreaterThanOrEqual(1)
  })

  it('in / tải theo tab đang xem: nhãn phạm vi và tên file theo tab mới', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }))
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
    renderPage('bsduyet')
    await waitRows(isTabPage(REVIEW, /Đọc xong|Đang duyệt/))
    fireEvent.click(screen.getByRole('button', { name: 'In danh sách' }))
    await screen.findByText('Đã mở hộp thoại in danh sách', {}, T)
    expect(document.querySelector('iframe')!.contentDocument!.body.textContent).toContain('Tab Đang duyệt')
    fireEvent.click(screen.getByRole('button', { name: 'Tải danh sách' }))
    await screen.findByText('Đã tải danh sách ca chụp', {}, T)
    expect(downloads.at(-1)).toMatch(/^danh-sach-ca-chup_dang-duyet_\d{8}-\d{4}\.docx$/)
  })

  it('ADMIN: in / tải toàn bộ danh sách từ menu cấu hình (bỏ qua mọi bộ lọc)', async () => {
    const blobs: Blob[] = []
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: vi.fn((b: Blob) => { blobs.push(b); return 'blob:x' }), revokeObjectURL: vi.fn(),
    }))
    const downloads: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push(this.download)
    })
    renderPage('admin')
    await waitRows(t => t.length === 20)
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
    // Mọi trạng thái, không theo tab đang xem.
    expect((xml.match(/<w:tr>/g) ?? []).length - 1).toBe(mockDbForTests.studies.length)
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
    await waitRows(isActionPage(10))
    expect(reqSpy.mock.calls.find(c => c[0].path === '/studies')![0].query).toMatchObject({ page_size: 10 })
    expect(intervals).toHaveLength(1)
    const before = reqSpy.mock.calls.filter(c => c[0].path === '/studies').length
    intervals[0].fn()
    await waitFor(() => expect(reqSpy.mock.calls.filter(c => c[0].path === '/studies').length).toBeGreaterThan(before), T)
  })

  it('nút "Tải lại" gọi lại danh sách', async () => {
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('ktv')
    await waitRows(isActionPage())
    const before = reqSpy.mock.calls.filter(c => c[0].path === '/studies').length
    fireEvent.click(screen.getByTitle('Tải lại'))
    await waitFor(() => expect(reqSpy.mock.calls.filter(c => c[0].path === '/studies').length).toBeGreaterThan(before), T)
  })
})
