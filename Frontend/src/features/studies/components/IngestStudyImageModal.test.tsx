import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCurrentUser } from '@/features/auth/hooks/useAuth'
import { fetchStudy } from '@/features/worklist/api/worklistApi'
import { api } from '@/shared/api/client'
import { ApiError, type HttpRequest } from '@/shared/api/http'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { StudyStatus, WorklistRow } from '@/shared/lib/types'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import type {
  BrowseLocalFoldersResponse, PollRisIngestResponse, SurveyCaseFolderResponse,
} from '../api/neuroviewApi'
import { IngestStudyImageModal } from './IngestStudyImageModal'

/*
 * "Nạp dữ liệu ảnh MRI vào hồ sơ bệnh nhân": duyệt thư mục qua máy chủ NeuroView cục bộ (giả lập
 * bằng `fetch` giả), khảo sát đủ 4 chuỗi xung, nạp ảnh rồi gắn `study_instance_uid` + T2 trên mock RIS.
 * Toàn bộ đường dẫn/tên ca là dữ liệu bịa.
 */

const NEW_UID = '1.2.826.0.1.3680043.10.1338.888.1'

const seq = (ten: string, thu_muc: string) => ({
  ten_viet: ten, thu_muc, duong_dan: `/du-lieu/ca00005/${thu_muc}`, mo_ta: '', so_anh: 155, day_mm: 1, axial: true,
})

const FULL_SURVEY: SurveyCaseFolderResponse = {
  tho: '/du-lieu/ca00005',
  chon: { t1n: seq('T1', 't1n'), t1c: seq('T1 sau tiêm', 't1c'), t2w: seq('T2', 't2w'), t2f: seq('FLAIR', 't2f') },
  thieu: [],
}

const ROOT_DIR: BrowseLocalFoldersResponse = {
  hien_tai: '/du-lieu',
  cha: '/',
  thu_muc_con: [
    { ten: 'ca00005', duong_dan: '/du-lieu/ca00005' },
    { ten: 'ca01748', duong_dan: '/du-lieu/ca01748' },
  ],
  goi_y: [{ nhan: 'Thư mục mẫu', duong_dan: '/mau' }],
  so_tep_nii: 3,
  so_tep_dcm: 12,
}

const DONE_POLL: PollRisIngestResponse = {
  tenCa: 'ca00005', buoc: 'xong', tyLe: 1, loiNhan: 'Xong', xong: true, loi: null,
  ketQua: {
    xong: true, ten_ca: 'ca00005', study_instance_uid: NEW_UID, patient_id: 'BN', patient_name: 'X',
    accession_number: 'A', so_chuoi: 4, so_anh: 620, giay: 3, viewer_url: 'http://127.0.0.1:8899/mo-ca',
  },
}

interface Server {
  status?: unknown | Error
  browse?: (path: string) => BrowseLocalFoldersResponse | Error
  survey?: (tho: string) => SurveyCaseFolderResponse | Error
  start?: unknown | Error
  poll?: PollRisIngestResponse | Error
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

/** `fetch` giả đóng vai máy chủ NeuroView; ghi lại mọi lời gọi để kiểm. */
function stubNeuroView(server: Server) {
  const calls: { url: string; body?: unknown }[] = []
  const reply = (v: unknown) => (v instanceof Error ? Promise.reject(v) : Promise.resolve(json(v)))
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ url, body })
    const u = new URL(url)
    if (u.pathname === '/api/ai-san-sang') return reply(server.status ?? { sanSang: true, dangChay: null })
    if (u.pathname === '/api/ai/duyet-thu-muc') {
      const path = u.searchParams.get('path') ?? ''
      return reply(server.browse ? server.browse(path) : ROOT_DIR)
    }
    if (u.pathname === '/api/ai/chon-thu-muc') return reply(server.survey ? server.survey(body.tho) : FULL_SURVEY)
    if (u.pathname === '/api/ris/nap-ca') return reply(server.start ?? { ma: 'job-1', tenCa: 'ca00005' })
    if (u.pathname.startsWith('/api/ris/nap-ca/')) return reply(server.poll ?? DONE_POLL)
    return Promise.resolve(json({ loi: 'không có' }, 404))
  })
  vi.stubGlobal('fetch', fetchMock)
  return calls
}

async function loadRow(id: number): Promise<WorklistRow> {
  await api.request({ method: 'POST', path: '/auth/login', body: { username: 'admin', password: DEMO_PASSWORD } })
  return fetchStudy(id)
}

function Harness({ row, open, onClose, onIngested }: {
  row: WorklistRow | null; open: boolean; onClose: () => void; onIngested: (s?: StudyStatus) => void
}) {
  const user = useCurrentUser()
  return <IngestStudyImageModal open={open} onClose={onClose} row={row} user={user} onIngested={onIngested} />
}

async function renderModal(username: SeedUsername, row: WorklistRow | null, open = true) {
  const onClose = vi.fn()
  const onIngested = vi.fn()
  renderWithProviders(<Harness row={row} open={open} onClose={onClose} onIngested={onIngested} />, { username })
  if (open && row) {
    await screen.findByText('Nạp dữ liệu ảnh MRI vào hồ sơ bệnh nhân', {}, { timeout: 3000 })
  }
  return { onClose, onIngested }
}

const ingestButton = () =>
  screen.getByRole('button', { name: /Nạp vào hồ sơ bệnh nhân|Đang nạp ảnh…/ }) as HTMLButtonElement
const pathInput = () => screen.getByPlaceholderText(/Nhập hoặc dán đường dẫn/) as HTMLInputElement

async function pickReadyFolder() {
  fireEvent.click(await screen.findByText('ca00005', {}, { timeout: 3000 }))
  await screen.findByText('Đủ 4 chuỗi xung MRI hợp lệ — sẵn sàng nạp vào hồ sơ', {}, { timeout: 3000 })
}

describe('IngestStudyImageModal', () => {
  beforeEach(() => resetMockState())
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('đóng hoặc không có ca thì không hiển thị và không gọi NeuroView', async () => {
    const calls = stubNeuroView({})
    const row = await loadRow(7)
    await renderModal('ktv', row, false)
    await renderModal('ktv', null, true)
    await new Promise(r => setTimeout(r, 300))
    expect(screen.queryByText('Nạp dữ liệu ảnh MRI vào hồ sơ bệnh nhân')).toBeNull()
    expect(calls).toHaveLength(0)
  })

  it('mở ra: hiện thông tin ca, phần cứng AI, lối tắt, danh sách thư mục con và số tệp', async () => {
    stubNeuroView({ status: { sanSang: true, dangChay: null, tenThietBi: 'GPU Thử 8GB' } })
    const row = await loadRow(7)
    await renderModal('ktv', row)
    expect(screen.getByText(row.patient.fullName)).toBeTruthy()
    expect(await screen.findByText('Phần cứng AI cục bộ: GPU Thử 8GB', {}, { timeout: 3000 })).toBeTruthy()
    expect(await screen.findByText('ca01748', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText(/2 thư mục con · 3 tệp NIfTI · 12 tệp DICOM/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Thư mục mẫu' })).toBeTruthy()
    expect(pathInput().value).toBe('/du-lieu')
    expect(ingestButton().disabled).toBe(true)
    expect(ingestButton().title).toMatch(/đủ 4 chuỗi xung/)
  })

  it('không lấy được trạng thái NeuroView thì chân hộp thoại hiện địa chỉ máy chủ', async () => {
    stubNeuroView({ status: new TypeError('Failed to fetch') })
    const row = await loadRow(7)
    await renderModal('ktv', row)
    expect(await screen.findByText('Máy chủ NeuroView: http://127.0.0.1:8899', {}, { timeout: 3000 })).toBeTruthy()
  })

  it('lọc nhanh tên thư mục; không khớp thì gợi ý kiểm tra thư mục hiện tại', async () => {
    stubNeuroView({})
    const row = await loadRow(7)
    await renderModal('ktv', row)
    await screen.findByText('ca00005', {}, { timeout: 3000 })
    const filter = screen.getByPlaceholderText(/Lọc nhanh tên thư mục/)
    fireEvent.change(filter, { target: { value: '01748' } })
    expect(screen.queryByText('ca00005')).toBeNull()
    expect(screen.getByText('ca01748')).toBeTruthy()
    fireEvent.change(filter, { target: { value: 'zzz' } })
    expect(screen.getByText(/Không có thư mục con khớp/)).toBeTruthy()
  })

  it('KTV chọn thư mục đủ 4 chuỗi rồi nạp: gắn UID, chuyển T2 sang UNREAD, báo thành công và đóng', async () => {
    const calls = stubNeuroView({})
    const row = await loadRow(7)
    const { onIngested, onClose } = await renderModal('ktv', row)
    await pickReadyFolder()
    expect(screen.getByText(/T1 sau tiêm:/)).toBeTruthy()
    expect(ingestButton().disabled).toBe(false)

    fireEvent.click(ingestButton())
    expect(await screen.findByText(/Đang gửi yêu cầu nạp bộ ảnh/)).toBeTruthy()
    expect(await screen.findByText('Đã nạp ảnh chụp vào hồ sơ bệnh nhân', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText(/4 chuỗi · 620 ảnh/)).toBeTruthy()
    expect(screen.getByText(/Ca chụp đã chuyển sang Chờ đọc/)).toBeTruthy()
    expect(onIngested).toHaveBeenCalledWith('UNREAD')
    expect(onClose).toHaveBeenCalled()

    const start = calls.find(c => c.url.endsWith('/api/ris/nap-ca'))!
    expect(start.body).toMatchObject({
      tho: '/du-lieu/ca00005', accession_number: row.study.accessionNumber, study_id: 7,
      patient_code: row.patient.patientCode,
    })
    const study = mockDbForTests.studies.find(s => s.id === 7)!
    expect(study.study_instance_uid).toBe(NEW_UID)
    expect(study.status).toBe('UNREAD')
  })

  it('ca đã có ảnh (không ở SCHEDULED) thì chỉ cập nhật UID, không chuyển trạng thái', async () => {
    stubNeuroView({})
    const row = await loadRow(5)
    const { onIngested } = await renderModal('ktv', row)
    await pickReadyFolder()
    fireEvent.click(ingestButton())
    expect(await screen.findByText(/Đã cập nhật bộ ảnh mới/, {}, { timeout: 3000 })).toBeTruthy()
    expect(onIngested).toHaveBeenCalledWith(undefined)
    const study = mockDbForTests.studies.find(s => s.id === 5)!
    expect(study.study_instance_uid).toBe(NEW_UID)
    expect(study.status).toBe('UNREAD')
  })

  it('NeuroView báo lỗi khi xử lý thì hiện lỗi, bỏ thanh tiến độ, không gọi onIngested', async () => {
    stubNeuroView({ poll: { ...DONE_POLL, xong: false, ketQua: null, loi: 'Thiếu dung lượng đĩa' } })
    const row = await loadRow(7)
    const { onIngested } = await renderModal('ktv', row)
    await pickReadyFolder()
    fireEvent.click(ingestButton())
    expect(await screen.findByText('Không nạp được ảnh chụp', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getAllByText('Thiếu dung lượng đĩa').length).toBeGreaterThan(0)
    expect(onIngested).not.toHaveBeenCalled()
    expect(mockDbForTests.studies.find(s => s.id === 7)!.status).toBe('SCHEDULED')
  })

  it('nạp xong mà không có StudyInstanceUID thì báo lỗi rõ ràng', async () => {
    stubNeuroView({ poll: { ...DONE_POLL, ketQua: { ...DONE_POLL.ketQua!, study_instance_uid: '' } } })
    const row = await loadRow(7)
    await renderModal('ktv', row)
    await pickReadyFolder()
    fireEvent.click(ingestButton())
    expect((await screen.findAllByText('Máy chủ NeuroView không trả về StudyInstanceUID sau khi nạp ảnh.', {}, { timeout: 3000 })).length)
      .toBeGreaterThan(0)
  })

  it('RIS từ chối gắn UID (403) thì thông điệp nói rõ không có quyền cập nhật ảnh', async () => {
    stubNeuroView({})
    const row = await loadRow(7)
    await renderModal('ktv', row)
    await pickReadyFolder()
    const original = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(((req: HttpRequest) => (req.method === 'PATCH'
      ? Promise.reject(new ApiError(403, 'FORBIDDEN', 'Sai vai trò'))
      : original(req))) as typeof api.request)
    fireEvent.click(ingestButton())
    expect((await screen.findAllByText(/Bạn không có quyền cập nhật ảnh cho hồ sơ này\. Sai vai trò/, {}, { timeout: 3000 })).length)
      .toBeGreaterThan(0)
  })

  it('RIS trả lỗi khác thì hiện nguyên thông điệp của máy chủ', async () => {
    stubNeuroView({})
    const row = await loadRow(7)
    await renderModal('ktv', row)
    await pickReadyFolder()
    const original = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(((req: HttpRequest) => (req.method === 'PATCH'
      ? Promise.reject(new ApiError(409, 'CONFLICT', 'Ca đang bị sửa'))
      : original(req))) as typeof api.request)
    fireEvent.click(ingestButton())
    expect((await screen.findAllByText('Ca đang bị sửa', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
  })

  it('mất kết nối NeuroView giữa lúc theo dõi tiến độ thì hiện lỗi đó', async () => {
    stubNeuroView({})
    const row = await loadRow(7)
    await renderModal('ktv', row)
    await pickReadyFolder()
    vi.stubGlobal('fetch', vi.fn((url: string) => (url.endsWith('/api/ris/nap-ca')
      ? Promise.resolve(json({ ma: 'job', tenCa: 'x' }))
      : Promise.reject(new Error('Ổ đĩa bị ngắt')))))
    fireEvent.click(ingestButton())
    expect((await screen.findAllByText('Ổ đĩa bị ngắt', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
  })

  it('lỗi không phải Error từ RIS thì dùng thông điệp mặc định', async () => {
    stubNeuroView({})
    const row = await loadRow(7)
    await renderModal('ktv', row)
    await pickReadyFolder()
    const original = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(((req: HttpRequest) => (req.method === 'PATCH'
      ? Promise.reject('không rõ')
      : original(req))) as typeof api.request)
    fireEvent.click(ingestButton())
    expect((await screen.findAllByText('Nạp ảnh chụp thất bại.', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
  })

  it('thư mục thiếu chuỗi xung thì cảnh báo thiếu gì và khóa nút nạp', async () => {
    stubNeuroView({ survey: tho => ({ tho, chon: { t1n: seq('T1', 't1n') }, thieu: ['t2f', 'khac'] }) })
    const row = await loadRow(7)
    await renderModal('ktv', row)
    fireEvent.click(await screen.findByText('ca01748', {}, { timeout: 3000 }))
    expect(await screen.findByText(/thiếu: T2 FLAIR, khac/, {}, { timeout: 3000 })).toBeTruthy()
    expect(ingestButton().disabled).toBe(true)
  })

  it('khảo sát trả trường loi thì hiện đúng thông điệp đó', async () => {
    stubNeuroView({ survey: tho => ({ tho, loi: 'Không đọc được thư mục ca' }) })
    const row = await loadRow(7)
    await renderModal('ktv', row)
    await screen.findByText('ca00005', {}, { timeout: 3000 })
    fireEvent.click(screen.getByRole('button', { name: /Kiểm tra thư mục này/ }))
    expect(await screen.findByText('Không đọc được thư mục ca', {}, { timeout: 3000 })).toBeTruthy()
  })

  it('khảo sát thất bại (mất kết nối) thì hiện lỗi kết nối NeuroView', async () => {
    stubNeuroView({ survey: () => new TypeError('Failed to fetch') })
    const row = await loadRow(7)
    await renderModal('ktv', row)
    fireEvent.click(await screen.findByText('ca00005', {}, { timeout: 3000 }))
    expect(await screen.findByText(/Không kết nối được máy chủ NeuroView/, {}, { timeout: 3000 })).toBeTruthy()
  })

  it('đọc danh sách thư mục thất bại thì hiện lỗi', async () => {
    stubNeuroView({ browse: () => new Error('Quyền truy cập bị từ chối') })
    const row = await loadRow(7)
    await renderModal('ktv', row)
    expect(await screen.findByText('Quyền truy cập bị từ chối', {}, { timeout: 3000 })).toBeTruthy()
  })

  it('điều hướng: lối tắt, nút Lên, nháy đúp vào thư mục, nhập đường dẫn rồi Enter/Mở thì tự khảo sát', async () => {
    const calls = stubNeuroView({
      browse: path => (path === '/du-lieu/ca00005'
        ? { hien_tai: path, cha: '/du-lieu', thu_muc_con: [], goi_y: [], so_tep_nii: 4 }
        : path === '/mau'
          ? { hien_tai: '/mau', cha: '', thu_muc_con: [{ ten: 'mau1', duong_dan: '/mau/mau1' }], goi_y: [] }
          : { ...ROOT_DIR, hien_tai: path || '/du-lieu' }),
    })
    const row = await loadRow(7)
    await renderModal('ktv', row)

    fireEvent.click(await screen.findByRole('button', { name: 'Thư mục mẫu' }, { timeout: 3000 }))
    expect(await screen.findByText('mau1', {}, { timeout: 3000 })).toBeTruthy()
    // Thư mục gốc của lối tắt không có cha: nút "Lên" khóa.
    expect((screen.getByRole('button', { name: /Lên/ }) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(pathInput(), { target: { value: '/du-lieu/ca00005' } })
    fireEvent.keyDown(pathInput(), { key: 'Enter' })
    expect(await screen.findByText('Đủ 4 chuỗi xung MRI hợp lệ — sẵn sàng nạp vào hồ sơ', {}, { timeout: 3000 })).toBeTruthy()
    expect(calls.some(c => c.url.endsWith('/api/ai/chon-thu-muc') && (c.body as { tho: string }).tho === '/du-lieu/ca00005')).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /Lên/ }))
    expect(await screen.findByText('ca01748', {}, { timeout: 3000 })).toBeTruthy()

    fireEvent.doubleClick(screen.getByText('ca00005'))
    await waitFor(() => expect(pathInput().value).toBe('/du-lieu/ca00005'), { timeout: 3000 })

    fireEvent.change(pathInput(), { target: { value: '   ' } })
    expect((screen.getByRole('button', { name: 'Mở' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(pathInput(), { target: { value: '/du-lieu' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mở' }))
    expect(await screen.findByText('ca01748', {}, { timeout: 3000 })).toBeTruthy()
    fireEvent.keyDown(pathInput(), { key: 'a' })
  })

  it('BS CĐHA không có quyền nạp ảnh: báo thiếu quyền và khóa nút dù thư mục đủ chuỗi', async () => {
    stubNeuroView({})
    const row = await loadRow(7)
    await renderModal('bscdha', row)
    expect(screen.getByText(/Tài khoản hiện tại không có quyền nạp ảnh chụp/)).toBeTruthy()
    await pickReadyFolder()
    expect(ingestButton().disabled).toBe(true)
    expect(ingestButton().title.length).toBeGreaterThan(0)
  })

  it('bấm Hủy bỏ gọi onClose', async () => {
    stubNeuroView({})
    const row = await loadRow(7)
    const { onClose } = await renderModal('ktv', row)
    fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }))
    expect(onClose).toHaveBeenCalled()
  })
})
