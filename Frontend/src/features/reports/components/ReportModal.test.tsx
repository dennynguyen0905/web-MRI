import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCurrentUser } from '@/features/auth/hooks/useAuth'
import { registerOhifWindow } from '@/features/studies/lib/ohifWindowRegistry'
import { fetchStudy } from '@/features/worklist/api/worklistApi'
import { api } from '@/shared/api/client'
import { ApiError, type HttpRequest } from '@/shared/api/http'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import type { StudyStatus, WorklistRow } from '@/shared/lib/types'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import { getOhifOrigin } from '../integration/aiDraftBridge'
import { ReportModal } from './ReportModal'

/*
 * Form báo cáo (IN-10) dựng thật với mock server. Seed dùng ở đây:
 * - Ca 5: UNREAD, chưa có báo cáo.
 * - Ca 4: READING, `bscdha` đang giữ, báo cáo DRAFT có sẵn phần Kỹ thuật.
 * - Ca 3: APPROVING, `bsduyet` đang mở duyệt.
 * - Ca 1: APPROVED (người đọc `bscdha`, người duyệt `bsduyet`).
 */

const T = { timeout: 3000 }

const changed = vi.fn<(s?: StudyStatus) => void>()
const closed = vi.fn()

/** Giống worklist: mỗi lần `onChanged` thì tải lại hàng để modal thấy trạng thái mới. */
function Harness({ studyId }: { studyId: number }) {
  const user = useCurrentUser()
  const [row, setRow] = useState<WorklistRow | null>(null)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])
  const load = useCallback(() => {
    void fetchStudy(studyId)
      .then(nextRow => { if (mounted.current) setRow(nextRow) })
      .catch(error => { if (mounted.current) throw error })
  }, [studyId])
  useEffect(load, [load])
  return (
    <ReportModal
      open
      row={row}
      user={user}
      onClose={closed}
      onChanged={s => { changed(s); load() }}
    />
  )
}

function setup(studyId: number, username: SeedUsername) {
  renderWithProviders(<Harness studyId={studyId} />, { username })
}

const field = (placeholder: RegExp) => screen.getByPlaceholderText(placeholder) as HTMLTextAreaElement
const technique = () => field(/Tư thế chụp/)
const conclusion = () => field(/Kết luận cuối cùng/)
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement
const reportOf = (studyId: number) =>
  mockDbForTests.reports.filter(r => r.study_id === studyId).sort((a, b) => b.version - a.version)[0]
const studyOf = (id: number) => mockDbForTests.studies.find(s => s.id === id)!

/** Gọi `api.request` thật, trừ những yêu cầu `match` trả `true` thì ném `error`. */
function failRequests(match: (req: HttpRequest) => boolean, error: unknown) {
  const original = api.request.bind(api)
  return vi.spyOn(api, 'request').mockImplementation(((req: HttpRequest) =>
    match(req) ? Promise.reject(error) : original(req)) as typeof api.request)
}

describe('ReportModal: nhập, chốt và duyệt báo cáo', () => {
  beforeEach(() => { resetMockState(); changed.mockReset(); closed.mockReset() })
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it('BS CĐHA trên ca UNREAD: "Lưu báo cáo chính thức" chốt đọc luôn (T3 → lưu → T5)', async () => {
    setup(5, 'bscdha')
    expect(await screen.findByText('Báo cáo kết quả', {}, T)).toBeTruthy()
    await waitFor(() => expect(screen.getByText('Chờ thực hiện → Chưa đọc')).toBeTruthy(), T)
    // Chưa nhập đủ thì khóa vì thiếu nội dung, không phải vì khóa mềm.
    expect(button('Lưu báo cáo chính thức').disabled).toBe(true)
    expect(button('Lưu báo cáo chính thức').title).toMatch(/Cần nhập Kỹ thuật và Kết luận/)

    fireEvent.change(technique(), { target: { value: 'MRI sọ não T1, T2, FLAIR' } })
    fireEvent.change(conclusion(), { target: { value: 'Chưa thấy bất thường.' } })
    expect(button('Lưu báo cáo chính thức').disabled).toBe(false)
    fireEvent.click(button('Lưu báo cáo chính thức'))

    expect(await screen.findByText('Lưu báo cáo chính thức: thành công', {}, T)).toBeTruthy()
    expect(studyOf(5).status).toBe('READ')
    expect(reportOf(5).status).toBe('FINAL')
  })

  it('BS CĐHA trên ca UNREAD: "Lưu nháp" tự mở ca (T3) rồi lưu nội dung', async () => {
    setup(5, 'bscdha')
    expect(await screen.findByText('Báo cáo kết quả', {}, T)).toBeTruthy()
    await waitFor(() => expect(screen.getByText('Chờ thực hiện → Chưa đọc')).toBeTruthy(), T)
    expect(technique().disabled).toBe(false)
    expect(button('Mở ca để đọc').disabled).toBe(false)

    fireEvent.change(technique(), { target: { value: 'Siêu âm ổ bụng đầu dò convex' } })
    expect(screen.getByText('Có thay đổi chưa lưu')).toBeTruthy()
    fireEvent.click(button('Lưu nháp'))

    expect(await screen.findByText('Lưu nháp: thành công', {}, T)).toBeTruthy()
    expect(screen.getByText('• Trạng thái ca: Đang đọc')).toBeTruthy()
    expect(changed).toHaveBeenCalledWith('READING')
    expect(studyOf(5).status).toBe('READING')
    expect(reportOf(5).technique).toBe('Siêu âm ổ bụng đầu dò convex')
    expect(screen.queryByText('Có thay đổi chưa lưu')).toBeNull()
  })

  it('"Mở ca để đọc" có nội dung đã gõ thì mở ca và lưu luôn nội dung', async () => {
    setup(5, 'bscdha')
    await screen.findByText('Báo cáo kết quả', {}, T)
    fireEvent.change(conclusion(), { target: { value: 'Sỏi túi mật' } })
    fireEvent.click(button('Mở ca để đọc'))
    expect(await screen.findByText('Mở ca để đọc: thành công', {}, T)).toBeTruthy()
    expect(studyOf(5).status).toBe('READING')
    expect(studyOf(5).reading_user?.id).toBe(4)
    expect(reportOf(5).conclusion).toBe('Sỏi túi mật')
  })

  it('người giữ ca chốt đọc (T5): thiếu Kỹ thuật/Kết luận thì khóa, đủ thì thành báo cáo chính thức', async () => {
    setup(4, 'bscdha')
    await waitFor(() => expect(technique().value).toMatch(/MRI sọ não/), T)
    expect(screen.getByText('Bản nháp · v1')).toBeTruthy()
    const t5 = button('Lưu báo cáo chính thức')
    expect(t5.disabled).toBe(true)
    expect(t5.title).toBe('Cần nhập Kỹ thuật và Kết luận trước khi lưu báo cáo chính thức')

    fireEvent.change(conclusion(), { target: { value: 'Không thấy tổn thương nhu mô não' } })
    expect(button('Lưu báo cáo chính thức').disabled).toBe(false)
    fireEvent.click(button('Lưu báo cáo chính thức'))

    expect(await screen.findByText('Lưu báo cáo chính thức: thành công', {}, T)).toBeTruthy()
    expect(studyOf(4).status).toBe('READ')
    expect(reportOf(4).status).toBe('FINAL')
    expect(reportOf(4).conclusion).toBe('Không thấy tổn thương nhu mô não')
    // Ca đã READ: form chỉ xem
    await waitFor(() => expect(technique().disabled).toBe(true), T)
    expect(screen.getByText(/nên nội dung báo cáo chỉ xem, không sửa được/)).toBeTruthy()
  })

  it('"Bỏ dở" (T4) là thao tác ngoại lệ: phải nhập lý do mới bấm được', async () => {
    setup(4, 'bscdha')
    await waitFor(() => expect(technique().value).not.toBe(''), T)
    const t4 = button('Bỏ dở')
    expect(t4.disabled).toBe(true)
    expect(t4.title).toBe('Thao tác ngoại lệ bắt buộc nhập lý do')
    fireEvent.change(screen.getByPlaceholderText(/ảnh thiếu lát cắt/), { target: { value: 'Ảnh thiếu chuỗi DWI' } })
    fireEvent.click(button('Bỏ dở'))
    expect(await screen.findByText('Bỏ dở: thành công', {}, T)).toBeTruthy()
    expect(studyOf(4).status).toBe('UNREAD')
    expect(await screen.findByText('Ảnh thiếu chuỗi DWI', {}, T)).toBeTruthy()
  })

  it('BS CĐHA khác người giữ ca: nút chốt bị khóa theo khóa mềm, lưu nháp bị backend từ chối 403', async () => {
    setup(4, 'bscdha2')
    await waitFor(() => expect(technique().value).not.toBe(''), T)
    const t5 = button('Lưu báo cáo chính thức')
    expect(t5.disabled).toBe(true)
    expect(t5.title).toBe('Ca đang do BS. CĐHA (demo) đọc — chỉ người đang giữ ca mới chốt đọc được')
    expect(button('Bỏ dở').title).toMatch(/chỉ người đang giữ ca mới bỏ dở được/)

    fireEvent.click(button('Lưu nháp'))
    expect(await screen.findByText('Lưu nháp: không thực hiện được', {}, T)).toBeTruthy()
    expect(screen.getByText(/Bạn không đủ quyền cho thao tác này\. Chỉ người đang giữ ca/)).toBeTruthy()
    expect(studyOf(4).status).toBe('READING')
  })

  it('lỗi giữa chừng: T3 xong mà lưu nháp lỗi thì vẫn báo trạng thái mới lên màn hình', async () => {
    setup(5, 'bscdha')
    await screen.findByText('Báo cáo kết quả', {}, T)
    failRequests(r => r.method === 'PUT' && r.path === '/studies/5/reports/current',
      new ApiError(500, 'INTERNAL', 'Mất kết nối khi lưu'))
    fireEvent.change(technique(), { target: { value: 'Nội dung chưa lưu được' } })
    fireEvent.click(button('Lưu nháp'))
    expect(await screen.findByText('Lưu nháp: không thực hiện được', {}, T)).toBeTruthy()
    expect(changed).toHaveBeenCalledWith('READING')
    expect(studyOf(5).status).toBe('READING')
    expect(screen.getAllByText('Mất kết nối khi lưu').length).toBeGreaterThan(0)
  })

  it('lỗi không phải ApiError thì hiện câu chung "Thao tác không thành công."', async () => {
    setup(4, 'bscdha')
    await waitFor(() => expect(technique().value).not.toBe(''), T)
    failRequests(r => r.method === 'PUT', 'không phải Error')
    fireEvent.click(button('Lưu nháp'))
    expect(await screen.findByText('Lưu nháp: không thực hiện được', {}, T)).toBeTruthy()
    expect(screen.getAllByText(/Thao tác không thành công\./).length).toBeGreaterThan(0)
  })

  it('người đang mở duyệt: form chỉ xem, "Duyệt" được, "Trả lại để sửa" cần lý do', async () => {
    setup(3, 'bsduyet')
    await waitFor(() => expect(technique().value).not.toBe(''), T)
    expect(technique().disabled).toBe(true)
    expect(screen.getByText(/Bạn không có quyền nhập báo cáo\./)).toBeTruthy()
    expect(button('Lưu nháp').disabled).toBe(true)
    expect(button('Trả lại để sửa').disabled).toBe(true)
    expect(screen.getByText('Người viết: BS. CĐHA (demo)')).toBeTruthy()

    fireEvent.click(button('Duyệt'))
    expect(await screen.findByText('Duyệt: thành công', {}, T)).toBeTruthy()
    expect(studyOf(3).status).toBe('APPROVED')
    expect(reportOf(3).status).toBe('APPROVED')
    expect(await screen.findByText('Người duyệt: BS. Duyệt (demo)', {}, T)).toBeTruthy()
  })

  it('người duyệt trả lại để sửa (T8) kèm lý do thì ca về READING', async () => {
    setup(3, 'bsduyet')
    await waitFor(() => expect(technique().value).not.toBe(''), T)
    fireEvent.change(screen.getByPlaceholderText(/ảnh thiếu lát cắt/), { target: { value: 'Cần mô tả rõ rốn phổi' } })
    fireEvent.click(button('Trả lại để sửa'))
    expect(await screen.findByText('Trả lại để sửa: thành công', {}, T)).toBeTruthy()
    expect(studyOf(3).status).toBe('READING')
  })

  it('BS duyệt khác người đang mở duyệt thì "Duyệt" và "Trả lại" bị khóa', async () => {
    setup(3, 'bsduyet2')
    await waitFor(() => expect(technique().value).not.toBe(''), T)
    expect(button('Duyệt').disabled).toBe(true)
    expect(button('Duyệt').title).toBe('BS. Duyệt (demo) đang mở duyệt ca này — chỉ người đã mở duyệt mới duyệt được')
    expect(button('Trả lại để sửa').title).toMatch(/chỉ người đã mở duyệt mới trả lại được/)
  })

  it('ADMIN giải phóng khóa đọc hộ (T4 hiện là "Giải phóng khóa"), vẫn cần lý do', async () => {
    setup(4, 'admin')
    await screen.findByText('Báo cáo kết quả', {}, T)
    const release = button('Giải phóng khóa')
    expect(release.disabled).toBe(true)
    fireEvent.change(screen.getByPlaceholderText(/ảnh thiếu lát cắt/), { target: { value: 'BS đọc nghỉ ca' } })
    fireEvent.click(button('Giải phóng khóa'))
    expect(await screen.findByText('Giải phóng khóa: thành công', {}, T)).toBeTruthy()
    expect(studyOf(4).status).toBe('UNREAD')
    expect(studyOf(4).reading_user).toBeNull()
  })

  it('ca đã duyệt: BS duyệt thấy "Mở lại ca" và thông tin người viết, người duyệt', async () => {
    setup(1, 'bsduyet')
    expect(await screen.findByText('Người duyệt: BS. Duyệt (demo)', {}, T)).toBeTruthy()
    expect(screen.getByText('Đã duyệt · v1')).toBeTruthy()
    expect(button('Mở lại ca').disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Duyệt' })).toBeNull()
  })

  it('đóng khi chưa sửa gì thì đóng ngay; đã gõ thì hỏi trước, "Ở lại" giữ modal', async () => {
    setup(4, 'bscdha')
    await waitFor(() => expect(technique().value).not.toBe(''), T)
    fireEvent.click(button('Đóng'))
    expect(closed).toHaveBeenCalledTimes(1)

    fireEvent.change(conclusion(), { target: { value: 'Đang gõ dở' } })
    fireEvent.click(button('Đóng'))
    expect(closed).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Thoát mà chưa lưu báo cáo?', {}, T)).toBeTruthy()
  })

  it('gợi ý AI từ cửa sổ OHIF: hỏi trước khi ghi đè trường đã có nội dung', async () => {
    const ohif = { closed: false, postMessage: vi.fn() } as unknown as Window
    registerOhifWindow(ohif)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    setup(4, 'bscdha')
    await waitFor(() => expect(technique().value).toMatch(/MRI sọ não/), T)
    const send = (fields: Record<string, string>) => window.dispatchEvent(new MessageEvent('message', {
      origin: getOhifOrigin()!,
      source: ohif,
      data: { v: 1, type: 'AI_DRAFT_APPLY', mode: 'edit', studyInstanceUID: '1.2.826.0.1.3680043.8.498.10000004', fields },
    }))

    // Bác sĩ từ chối ghi đè phần Kỹ thuật. Bộ nhận thông điệp gắn trong effect sau khi báo cáo tải xong;
    // gửi lại tới khi nó trả lời (thông điệp gửi trước lúc đó bị bỏ qua, không gọi confirm).
    await waitFor(() => {
      send({ technique: 'Kỹ thuật do AI gợi ý', findings: 'Mô tả AI' })
      expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Kỹ thuật'))
    }, T)
    expect(technique().value).toMatch(/MRI sọ não/)

    // Đồng ý thì ghi vào form và đánh dấu có thay đổi chưa lưu
    send({ technique: 'Kỹ thuật do AI gợi ý', findings: 'Mô tả AI' })
    await waitFor(() => expect(technique().value).toBe('Kỹ thuật do AI gợi ý'), T)
    expect(field(/Mô tả hình ảnh/).value).toBe('Mô tả AI')
    expect(screen.getByText('Có thay đổi chưa lưu')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(technique()), T)
  })
})
