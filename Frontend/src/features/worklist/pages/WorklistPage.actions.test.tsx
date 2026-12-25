import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/shared/api/client'
import { ApiError } from '@/shared/api/http'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { resetSystemConfig, updateSystemConfig } from '@/shared/lib/systemConfig'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import { seedFirstPage } from '@/test/seed'
import { WorklistPage } from './WorklistPage'

const T = { timeout: 3000 }

const renderPage = (username: SeedUsername) => renderWithProviders(<WorklistPage />, { username, route: '/worklist' })

const mainTable = () => document.querySelector('main table') as HTMLTableElement
const bodyRows = () => Array.from(mainTable().querySelectorAll('tbody tr'))
const PANEL_CLOSE = 'Đóng panel, trả lại chiều ngang cho danh sách'
const panel = () => screen.getByTitle(PANEL_CLOSE).closest('aside') as HTMLElement
const panelBtn = (name: string) => within(panel()).getByRole('button', { name }) as HTMLButtonElement
const field = (label: string) =>
  panel().querySelector(`[data-field="${label}"]`)!.textContent!.replace(label, '')
const dialog = (title: string) => screen.findByRole('dialog', { name: title }, T)
const closeDialog = (d: HTMLElement) => fireEvent.click(within(d).getByRole('button', { name: 'Đóng hộp thoại' }))

/** Tìm theo họ tên ở thanh trên rồi click dòng đầu tiên khớp. */
async function selectByName(name: string, opts: { dbl?: boolean } = {}) {
  fireEvent.change(screen.getByPlaceholderText('Họ tên bệnh nhân'), { target: { value: name } })
  let row: Element | undefined
  await waitFor(() => {
    const rows = bodyRows()
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every(r => r.textContent?.includes(name))).toBe(true)
    row = rows[0]
  }, T)
  fireEvent.click(row!)
  if (opts.dbl) fireEvent.doubleClick(row!)
  await waitFor(() => expect(field('Họ tên')).toBe(name), T)
}

const studyStatus = (id: number) => mockDbForTests.studies.find(s => s.id === id)!.status

describe('WorklistPage: panel bệnh nhân, hộp thoại và chuyển trạng thái', () => {
  beforeEach(() => {
    resetMockState()
    resetSystemConfig()
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    resetSystemConfig()
  })

  it('chọn một ca thì panel hiện thông tin + các ca khác cùng bệnh nhân; đóng panel thì bỏ chọn', async () => {
    renderPage('ktv')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['SCHEDULED'])), T)
    fireEvent.click(screen.getByRole('tab', { name: /Đã thực hiện/ }))
    await selectByName('Nguyễn Văn Hùng')
    expect(field('Mã bệnh nhân')).toBe('BN2608436')
    // Bảng dưới liệt kê mọi ca của bệnh nhân này (id 1), qua nhiều đợt khám.
    const patientOrders = mockDbForTests.orders.filter(o => o.patient_id === 1).map(o => o.id)
    const ownStudies = mockDbForTests.studies.filter(s => patientOrders.includes(s.order_id)).length
    expect(ownStudies).toBeGreaterThan(1)
    await waitFor(() => expect(screen.getAllByTestId('related-visit-code')).toHaveLength(ownStudies), T)
    const related = screen.getAllByTestId('related-visit-code')[0].closest('tbody')!
    const otherRow = Array.from(related.querySelectorAll('tr')).find(r => r.getAttribute('class')?.includes('hover'))!
    fireEvent.click(otherRow)
    expect(otherRow.className).toContain('bg-[#e8f0fe]')

    fireEvent.click(screen.getByTitle('Đóng panel, trả lại chiều ngang cho danh sách'))
    await waitFor(() => expect(screen.queryByTitle(PANEL_CLOSE)).toBeNull())
    expect(screen.getByText('Chưa chọn ca chụp')).toBeTruthy()
  })

  it('KTV hủy ca chưa có ảnh (T10): bắt buộc nhập lý do, ca thành CANCELLED và bị bỏ chọn', async () => {
    renderPage('ktv')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['SCHEDULED'])), T)
    await selectByName('Hoàng Văn Nam')
    expect(panelBtn('Đánh dấu đã có ảnh').disabled).toBe(true)
    fireEvent.click(panelBtn('Hủy ca'))
    const d = await dialog('Hủy ca')
    const confirm = within(d).getAllByRole('button', { name: 'Hủy ca' }).at(-1) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    fireEvent.change(within(d).getByRole('textbox'), { target: { value: 'Bệnh nhân đổi chỉ định' } })
    expect(confirm.disabled).toBe(false)
    fireEvent.click(confirm)
    expect(await screen.findByText('Hủy ca: thành công', {}, T)).toBeTruthy()
    expect(studyStatus(7)).toBe('CANCELLED')
    await waitFor(() => expect(screen.queryByTitle(PANEL_CLOSE)).toBeNull(), T)
  })

  it('KTV đánh dấu đã có ảnh (T2) khi ca đã có StudyInstanceUID', async () => {
    mockDbForTests.studies.find(s => s.id === 7)!.study_instance_uid = '1.2.826.0.1.999.7'
    renderPage('ktv')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['SCHEDULED'])), T)
    await selectByName('Hoàng Văn Nam')
    fireEvent.click(panelBtn('Đánh dấu đã có ảnh'))
    const d = await dialog('Xác nhận đã nhận đủ ảnh')
    fireEvent.click(within(d).getByRole('button', { name: 'Xác nhận đã nhận đủ ảnh' }))
    expect(await screen.findByText('Xác nhận đã nhận đủ ảnh: thành công', {}, T)).toBeTruthy()
    expect(studyStatus(7)).toBe('UNREAD')
  })

  it('KTV mở rồi đóng lần lượt các hộp thoại từ panel và thanh trên', async () => {
    renderPage('ktv')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['SCHEDULED'])), T)
    await selectByName('Hoàng Văn Nam')

    const openClose = async (button: () => HTMLElement, title: string) => {
      fireEvent.click(button())
      const d = await dialog(title)
      closeDialog(d)
      await waitFor(() => expect(screen.queryByRole('dialog', { name: title })).toBeNull(), T)
    }
    await openClose(() => panelBtn('Cập nhật'), 'Cập nhật ca chụp')
    await openClose(() => panelBtn('Cập nhật từ HIS'), 'Cập nhật chỉ định từ HIS')
    await openClose(() => panelBtn('Thêm chỉ định'), 'THÊM CA CHỤP')
    await openClose(() => panelBtn('Lịch sử khám'), 'Lịch sử khám')
    await openClose(() => panelBtn('In'), 'In phiếu kết quả')
    await openClose(() => panelBtn('Tải ảnh lên'), 'Tải ảnh lên PACS')
    await openClose(() => panelBtn('Nạp ảnh chụp'), 'Nạp dữ liệu ảnh MRI vào hồ sơ bệnh nhân')
    await openClose(() => screen.getByTitle('Thêm bệnh nhân'), 'THÊM CA CHỤP')
    // Lâm sàng: hộp thoại riêng, có nút đóng riêng
    fireEvent.click(panelBtn('Lâm sàng'))
    const clinicalClose = await screen.findAllByTitle('Đóng hộp thoại', {}, T)
    fireEvent.click(clinicalClose.at(-1)!)
    await waitFor(() => expect(screen.queryAllByTitle('Đóng hộp thoại')).toHaveLength(0), T)
  })

  it('double-click một ca (cấu hình mặc định) thì mở hộp thoại lâm sàng', async () => {
    renderPage('ktv')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['SCHEDULED'])), T)
    await selectByName('Hoàng Văn Nam', { dbl: true })
    expect((await screen.findAllByTitle('Đóng hộp thoại', {}, T)).length).toBeGreaterThan(0)
  })

  it('cấu hình double-click = VIEWER: double-click ca có ảnh thì mở viewer qua deep-link', async () => {
    updateSystemConfig({ doubleClickAction: 'VIEWER' })
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('bscdha')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['UNREAD', 'READING', 'READ'])), T)
    await selectByName('Bùi Thị Tuyết', { dbl: true })
    await waitFor(() => expect(open).toHaveBeenCalled(), T)
    expect(reqSpy.mock.calls.some(c => c[0].path === '/studies/6/viewer-link')).toBe(true)
    // window.open trả null (bị chặn popup) thì báo cảnh báo
    expect(await screen.findByText('Trình duyệt chặn cửa sổ xem ảnh', {}, T)).toBeTruthy()
  })

  it('nút "Xem ảnh chụp" trong panel mở viewer', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue({} as Window)
    renderPage('bscdha')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['UNREAD', 'READING', 'READ'])), T)
    await selectByName('Bùi Thị Tuyết')
    fireEvent.click(panelBtn('Xem ảnh chụp'))
    await waitFor(() => expect(open).toHaveBeenCalledWith(expect.any(String), '_blank'), T)
  })

  it('BS CĐHA mở ca để đọc (T3): ca thành READING và tự mở hộp thoại Báo cáo kết quả', async () => {
    renderPage('bscdha')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['UNREAD', 'READING', 'READ'])), T)
    await selectByName('Bùi Thị Tuyết')
    fireEvent.click(panelBtn('Mở ca để đọc'))
    const d = await dialog('Mở ca để đọc')
    fireEvent.click(within(d).getByRole('button', { name: 'Mở ca để đọc' }))
    expect(await screen.findByText('Mở ca để đọc: thành công', {}, T)).toBeTruthy()
    expect(studyStatus(6)).toBe('READING')
    const report = await dialog('Báo cáo kết quả')
    expect(report).toBeTruthy()
    // Ca vẫn được chọn, panel hiện người đang đọc
    await waitFor(() => expect(field('Đang đọc')).toBe('BS. CĐHA (demo)'), T)
  })

  it('BS CĐHA bỏ dở ca mình đang đọc (T4) với lý do: ca về UNREAD', async () => {
    renderPage('bscdha')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['UNREAD', 'READING', 'READ'])), T)
    await selectByName('Dương Thị Bích Ngọc')
    fireEvent.click(panelBtn('Bỏ dở'))
    const d = await dialog('Bỏ dở')
    fireEvent.change(within(d).getByRole('textbox'), { target: { value: 'Bàn giao ca trực' } })
    fireEvent.click(within(d).getAllByRole('button', { name: 'Bỏ dở' }).at(-1)!)
    expect(await screen.findByText('Bỏ dở: thành công', {}, T)).toBeTruthy()
    expect(studyStatus(27)).toBe('UNREAD')
  })

  it('BS CĐHA mở hộp thoại Báo cáo từ panel', async () => {
    renderPage('bscdha')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['UNREAD', 'READING', 'READ'])), T)
    await selectByName('Dương Thị Bích Ngọc')
    fireEvent.click(panelBtn('Báo cáo'))
    const d = await dialog('Báo cáo kết quả')
    closeDialog(d)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Báo cáo kết quả' })).toBeNull(), T)
  })

  it('BS CĐHA lưu nháp rồi chốt đọc trong hộp thoại Báo cáo: danh sách tải lại, ca thành READ', async () => {
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('bscdha')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['UNREAD', 'READING', 'READ'])), T)
    await selectByName('Dương Thị Bích Ngọc')
    fireEvent.click(panelBtn('Báo cáo'))
    const d = await dialog('Báo cáo kết quả')
    const technique = await within(d).findByPlaceholderText('Tư thế chụp, thông số máy, thuốc cản quang…', {}, T)
    fireEvent.change(technique, { target: { value: 'MRI sọ não T1, T2, FLAIR' } })
    fireEvent.change(within(d).getByPlaceholderText('Kết luận cuối cùng của bác sĩ đọc phim'), { target: { value: 'Không thấy bất thường' } })
    const before = reqSpy.mock.calls.filter(c => c[0].path === '/studies').length
    fireEvent.click(within(d).getByRole('button', { name: 'Lưu nháp' }))
    expect(await screen.findByText('Lưu nháp: thành công', {}, T)).toBeTruthy()
    await waitFor(() => expect(reqSpy.mock.calls.filter(c => c[0].path === '/studies').length).toBeGreaterThan(before), T)
    expect(studyStatus(27)).toBe('READING')

    const finish = within(d).getByRole('button', { name: 'Lưu báo cáo chính thức' }) as HTMLButtonElement
    await waitFor(() => expect(finish.disabled).toBe(false), T)
    fireEvent.click(finish)
    expect(await screen.findByText('Lưu báo cáo chính thức: thành công', {}, T)).toBeTruthy()
    expect(studyStatus(27)).toBe('READ')
    await waitFor(() => expect(field('Kết luận')).toBe('Không thấy bất thường'), T)
  })

  it('danh sách tự làm mới khi đang gõ báo cáo: hộp thoại giữ nguyên, chữ chưa lưu không mất', async () => {
    updateSystemConfig({ autoRefreshSeconds: 30 })
    const ticks: (() => void)[] = []
    const realSet = window.setInterval.bind(window)
    vi.spyOn(window, 'setInterval').mockImplementation(((fn: () => void, ms: number) => {
      if (ms === 30000) { ticks.push(fn); return 999 }
      return realSet(fn, ms)
    }) as typeof window.setInterval)
    const reqSpy = vi.spyOn(api, 'request')
    renderPage('bscdha')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['UNREAD', 'READING', 'READ'])), T)
    await selectByName('Dương Thị Bích Ngọc')
    fireEvent.click(panelBtn('Báo cáo'))
    const d = await dialog('Báo cáo kết quả')
    const conclusion = () => within(d).getByPlaceholderText('Kết luận cuối cùng của bác sĩ đọc phim') as HTMLTextAreaElement
    await waitFor(() => expect(conclusion().value).not.toBe(''), T)
    fireEvent.change(conclusion(), { target: { value: 'Đang gõ dở' } })

    const listCalls = () => reqSpy.mock.calls.filter(c => c[0].path === '/studies').length
    const before = listCalls()
    act(() => ticks.at(-1)!())
    expect(d.isConnected).toBe(true)
    expect(bodyRows().length).toBeGreaterThan(0)
    await waitFor(() => expect(listCalls()).toBeGreaterThan(before), T)
    await act(async () => { await new Promise(r => setTimeout(r, 400)) })
    expect(d.isConnected).toBe(true)
    expect(conclusion().value).toBe('Đang gõ dở')
  })

  it('mở ca xong nhưng lưu nháp lỗi, bộ lọc tự bật thêm "Đang đọc": chữ chưa lưu vẫn còn trong hộp thoại', async () => {
    renderPage('bscdha')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['UNREAD', 'READING', 'READ'])), T)
    const readingBox = () =>
      within(screen.getByRole('tablist')).getByText('Đang đọc').closest('label')!.querySelector('input')!
    fireEvent.click(readingBox())
    expect(readingBox().checked).toBe(false)
    await selectByName('Bùi Thị Tuyết')
    fireEvent.click(panelBtn('Báo cáo'))
    const d = await dialog('Báo cáo kết quả')
    const conclusion = () => within(d).getByPlaceholderText('Kết luận cuối cùng của bác sĩ đọc phim') as HTMLTextAreaElement
    await waitFor(() => expect(within(d).queryByText('Đang tải…')).toBeNull(), T)
    fireEvent.change(conclusion(), { target: { value: 'Chưa lưu được' } })
    const request = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(req => (req.method === 'PUT'
      ? Promise.reject(new ApiError(500, 'INTERNAL', 'Mất kết nối khi lưu'))
      : request(req)))
    fireEvent.click(within(d).getByRole('button', { name: 'Lưu nháp' }))
    expect(await screen.findByText('Lưu nháp: không thực hiện được', {}, T)).toBeTruthy()
    expect(studyStatus(6)).toBe('READING')
    await waitFor(() => expect(readingBox().checked).toBe(true), T)
    await act(async () => { await new Promise(r => setTimeout(r, 400)) })
    expect(d.isConnected).toBe(true)
    expect(conclusion().value).toBe('Chưa lưu được')
  })

  it('ADMIN giải phóng khóa đọc (T4 qua study.release): tiêu đề hộp thoại là "Giải phóng khóa đọc"', async () => {
    renderPage('admin')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['SCHEDULED'])), T)
    fireEvent.click(screen.getByRole('tab', { name: /Đã thực hiện/ }))
    await selectByName('Dương Thị Bích Ngọc')
    fireEvent.click(panelBtn('Giải phóng khóa'))
    const d = await dialog('Giải phóng khóa đọc')
    fireEvent.change(within(d).getByRole('textbox'), { target: { value: 'Ca bị treo khóa' } })
    fireEvent.click(within(d).getAllByRole('button', { name: 'Giải phóng khóa đọc' }).at(-1)!)
    expect(await screen.findByText('Giải phóng khóa đọc: thành công', {}, T)).toBeTruthy()
    expect(studyStatus(27)).toBe('UNREAD')
  })

  it('BS duyệt mở ca để duyệt (T6) thì tự mở Báo cáo; trả lại để sửa (T8) đưa ca về READING', async () => {
    renderPage('bsduyet')
    await waitFor(() => expect(bodyRows().length).toBeGreaterThan(0), T)
    await selectByName('Lương Thị Thúy Hằng')
    fireEvent.click(panelBtn('Mở ca để duyệt'))
    let d = await dialog('Mở ca để duyệt')
    fireEvent.click(within(d).getByRole('button', { name: 'Mở ca để duyệt' }))
    expect(await screen.findByText('Mở ca để duyệt: thành công', {}, T)).toBeTruthy()
    expect(studyStatus(22)).toBe('APPROVING')
    const report = await dialog('Báo cáo kết quả')
    closeDialog(report)
    await waitFor(() => expect(field('Đang duyệt')).toBe('BS. Duyệt (demo)'), T)

    fireEvent.click(panelBtn('Trả lại để sửa'))
    d = await dialog('Trả lại để sửa')
    fireEvent.change(within(d).getByRole('textbox'), { target: { value: 'Bổ sung mô tả' } })
    fireEvent.click(within(d).getAllByRole('button', { name: 'Trả lại để sửa' }).at(-1)!)
    expect(await screen.findByText('Trả lại để sửa: thành công', {}, T)).toBeTruthy()
    expect(studyStatus(22)).toBe('READING')
    // Trạng thái đích được bật thêm trong bộ lọc để ca không biến mất.
    const readingBox = within(screen.getByRole('tablist')).getByText('Đang đọc').closest('label')!.querySelector('input')!
    await waitFor(() => expect(readingBox.checked).toBe(true), T)
  })

  it('BS duyệt duyệt ca (T7) do chính mình đang mở duyệt', async () => {
    renderPage('bsduyet')
    await waitFor(() => expect(bodyRows().length).toBeGreaterThan(0), T)
    await selectByName('Lý Văn Phúc')
    expect(panelBtn('Duyệt').disabled).toBe(false)
    fireEvent.click(panelBtn('Duyệt'))
    const d = await dialog('Duyệt')
    fireEvent.click(within(d).getAllByRole('button', { name: 'Duyệt' }).at(-1)!)
    await waitFor(() => expect(studyStatus(24)).not.toBe('APPROVING'), T)
    expect(studyStatus(24)).toBe('APPROVED')
  })

  it('BS duyệt mở lại ca đã duyệt (T9)', async () => {
    renderPage('bsduyet')
    await waitFor(() => expect(bodyRows().length).toBeGreaterThan(0), T)
    await selectByName('Ngô Thị Mỹ Linh')
    fireEvent.click(panelBtn('Mở lại ca'))
    const d = await dialog('Mở lại ca')
    fireEvent.change(within(d).getByRole('textbox'), { target: { value: 'Hội chẩn phát hiện thêm' } })
    fireEvent.click(within(d).getAllByRole('button', { name: 'Mở lại ca' }).at(-1)!)
    expect(await screen.findByText('Mở lại ca: thành công', {}, T)).toBeTruthy()
    expect(studyStatus(35)).toBe('READING')
  })

  it('đăng xuất từ menu tài khoản thì báo "Đã đăng xuất"', async () => {
    renderPage('ktv')
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['SCHEDULED'])), T)
    fireEvent.click(screen.getByText('ktv'))
    fireEvent.click(screen.getByRole('button', { name: 'Đăng xuất' }))
    expect(await screen.findByText('Đã đăng xuất', {}, T)).toBeTruthy()
  })

  it('KTV bấm "Danh sách lệch dữ liệu" thì chuyển sang /conflicts', async () => {
    renderWithProviders(<WorklistPage />, { username: 'ktv', route: '/worklist', path: '/worklist' })
    await waitFor(() => expect(bodyRows().length).toBe(seedFirstPage(['SCHEDULED'])), T)
    fireEvent.click(screen.getByTitle('Danh sách lệch dữ liệu HIS ↔ RIS'))
    expect(await screen.findByTestId('navigated-away')).toBeTruthy()
  })
})
