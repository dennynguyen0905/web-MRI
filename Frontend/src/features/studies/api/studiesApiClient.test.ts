import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/shared/api/client'
import { ApiError } from '@/shared/api/http'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import { reportClientError } from './clientLogApi'
import { uploadStudyImages } from './imageUploadApi'
import {
  browseLocalFolders, fetchNeuroViewStatus, pollRisCaseIngest, startRisCaseIngest, surveyLocalCaseFolder,
} from './neuroviewApi'
import {
  addStudyToOrder, createImagingOrder, createPatient, fetchPatient, searchImagingOrders, searchPatients,
  transitionStudy, updateImagingOrder, updatePatient, updateStudy,
} from './studiesApi'
import { fetchViewerLink, openStudyViewer } from './viewerApi'
import { isKnownOhifWindow, registerOhifWindow } from '../lib/ohifWindowRegistry'

/*
 * Tầng `api` của feature studies gọi qua `api` dùng chung — trong test là mock server chạy trong
 * trình duyệt, chép đúng contract backend. Các test dưới đây kiểm phần ánh xạ snake_case ↔ camelCase
 * và đường đi lỗi của từng hàm, không kiểm lại luật nghiệp vụ đã có ở `studiesApi.test.ts`.
 */

const login = (username: string) =>
  api.request({ method: 'POST', path: '/auth/login', body: { username, password: DEMO_PASSWORD } })

function dicomFile(name = 'IM_0001.dcm'): File {
  const bytes = new Uint8Array(200)
  const magic = 'DICM'
  for (let i = 0; i < magic.length; i++) bytes[128 + i] = magic.charCodeAt(i)
  return new File([bytes], name, { type: 'application/dicom' })
}

describe('studiesApi: bệnh nhân', () => {
  beforeEach(async () => {
    resetMockState()
    await login('bslamsang')
  })

  it('createPatient không gửi patient_code thì backend tự cấp mã; ánh xạ đủ trường sang camelCase', async () => {
    const p = await createPatient({
      fullName: 'Trần Thị Thử', dateOfBirth: '1990-02-03', dobPrecision: 'DAY', gender: 'F',
      socialInsuranceNo: 'BHXHCLIENT01', phone: '0911000111', address: 'Hà Nội',
    })
    expect(p.id).toBeGreaterThan(0)
    expect(p.patientCode).toMatch(/^BN/)
    expect(p.fullName).toBe('Trần Thị Thử')
    expect(p.gender).toBe('F')
    expect(p.socialInsuranceNo).toBe('BHXHCLIENT01')
    expect(p.phone).toBe('0911000111')
  })

  it('createPatient gửi kèm patient_code thì giữ nguyên mã đó', async () => {
    const p = await createPatient({
      patientCode: 'BNTEST0001', fullName: 'Lê Văn Mã', dateOfBirth: '1970', dobPrecision: 'YEAR', gender: 'M',
      socialInsuranceNo: 'BHXHCLIENT02', phone: null, address: null,
    })
    expect(p.patientCode).toBe('BNTEST0001')
  })

  it('createPatient thiếu Mã BHXH hoặc giới tính ngoài Nam/Nữ thì ném ApiError 400', async () => {
    const base = {
      fullName: 'Đỗ Văn Thiếu', dateOfBirth: '1980-01-01', dobPrecision: 'DAY' as const, gender: 'M' as const,
      socialInsuranceNo: 'BHXHCLIENT03', phone: null, address: null,
    }
    await expect(createPatient({ ...base, socialInsuranceNo: '' })).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' })
    await expect(createPatient({ ...base, gender: 'O' })).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' })
    await expect(createPatient({ ...base, gender: 'U' })).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' })
  })

  it('updatePatient đổi số điện thoại, fetchPatient đọc lại đúng giá trị', async () => {
    const updated = await updatePatient(1, { phone: '0988777666' })
    expect(updated.phone).toBe('0988777666')
    const again = await fetchPatient(1)
    expect(again.phone).toBe('0988777666')
    expect(again.patientCode).toBe(updated.patientCode)
  })

  it('searchPatients lọc theo mã bệnh nhân và trả trang có tổng số', async () => {
    const seed = await fetchPatient(1)
    const page = await searchPatients({ patientCode: seed.patientCode })
    expect(page.items.map(p => p.id)).toContain(1)
    expect(page.total).toBeGreaterThanOrEqual(1)
  })

  it('fetchPatient với id không tồn tại ném ApiError 404', async () => {
    await expect(fetchPatient(99999)).rejects.toMatchObject({ status: 404 })
  })
})

describe('studiesApi: chỉ định và ca chụp', () => {
  beforeEach(async () => {
    resetMockState()
  })

  it('createImagingOrder tạo chỉ định kèm ca chụp; addStudyToOrder thêm ca thứ hai', async () => {
    await login('bslamsang')
    const order = await createImagingOrder({
      patientId: 1, visitCode: null, orderingDepartmentId: 7, orderingDoctorName: 'BS. Thử Nghiệm',
      patientClass: 'OUTPATIENT', room: null, bed: null, clinicalDiagnosis: 'Đau đầu', orderedAt: null,
      studies: [{ serviceItemId: 1, deviceId: 1, scheduledAt: '2026-12-20T08:00:00' }],
    })
    expect(order.id).toBeGreaterThan(0)
    expect(order.orderingDoctorName).toBe('BS. Thử Nghiệm')
    expect(order.patientClass).toBe('OUTPATIENT')

    const study = await addStudyToOrder(order.id, { serviceItemId: 2, deviceId: null, scheduledAt: '2026-12-20T09:00:00' })
    expect(study.orderId).toBe(order.id)
    expect(study.status).toBe('SCHEDULED')
    expect(study.deviceId).toBeNull()

    const found = await searchImagingOrders({ orderCode: order.orderCode })
    expect(found.items.map(o => o.id)).toEqual([order.id])
  })

  it('updateImagingOrder đổi chẩn đoán và bác sĩ chỉ định', async () => {
    await login('ktv')
    const updated = await updateImagingOrder(1, { clinicalDiagnosis: 'Chẩn đoán mới', orderingDoctorName: 'BS. Mới' })
    expect(updated.clinicalDiagnosis).toBe('Chẩn đoán mới')
    expect(updated.orderingDoctorName).toBe('BS. Mới')
  })

  it('updateImagingOrder: bác sĩ ghi tên mình lên chỉ định của người khác thì 403 (D34)', async () => {
    await login('ktv')
    await updateImagingOrder(1, { orderingDoctorName: 'BS. Người Khác' })
    await login('bslamsang')
    await expect(updateImagingOrder(1, { orderingDoctorName: 'BS. Lâm Sàng (demo)' }))
      .rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' })
  })

  it('updateStudy chỉ gửi trường có trong input: KTV đặt UID và đổi máy chụp', async () => {
    await login('ktv')
    const uid = '1.2.826.0.1.3680043.10.1338.555.1'
    const s = await updateStudy(7, { studyInstanceUid: uid, deviceId: 2 })
    expect(s.studyInstanceUid).toBe(uid)
    expect(s.deviceId).toBe(2)
    const s2 = await updateStudy(7, { scheduledAt: '2026-12-21T10:00:00', serviceItemId: 2 })
    expect(s2.serviceItemId).toBe(2)
    // Trường không gửi thì giữ nguyên.
    expect(s2.studyInstanceUid).toBe(uid)
  })

  it('transitionStudy trả study + history_entry; ca không có báo cáo thì report = null', async () => {
    await login('ktv')
    const result = await transitionStudy(7, 'CANCELLED', 'Bệnh nhân đổi chỉ định')
    expect(result.study.status).toBe('CANCELLED')
    expect(result.historyEntry.toStatus).toBe('CANCELLED')
    expect(result.historyEntry.reason).toBe('Bệnh nhân đổi chỉ định')
    expect(result.report).toBeNull()
  })

  it('transitionStudy T3 trả kèm báo cáo nháp đã ánh xạ', async () => {
    await login('bscdha')
    const result = await transitionStudy(5, 'READING', null)
    expect(result.study.status).toBe('READING')
    expect(result.report?.status).toBe('DRAFT')
  })

  it('transitionStudy bị từ chối thì ném ApiError giữ nguyên mã lỗi backend', async () => {
    await login('bslamsang')
    const err = await transitionStudy(5, 'READING', null).catch(e => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(403)
  })
})

describe('imageUploadApi.uploadStudyImages', () => {
  beforeEach(async () => {
    resetMockState()
    await login('ktv')
  })

  it('gửi file kèm UID mong đợi, báo tiến độ và đổi kết quả sang camelCase', async () => {
    const uid = '1.2.826.0.1.3680043.10.1338.700.9'
    const ratios: number[] = []
    const res = await uploadStudyImages(7, [dicomFile(), new File([new Uint8Array(10).fill(1)], 'ghi-chu.txt')], {
      expectedStudyInstanceUid: uid,
      onProgress: r => ratios.push(r),
    })
    expect(res.studyId).toBe(7)
    expect(res.studyInstanceUid).toBe(uid)
    expect(res.instancesReceived).toBe(1)
    expect(res.rejected.map(r => r.filename)).toEqual(['ghi-chu.txt'])
    expect(res.studyStatus).toBe('SCHEDULED')
    expect(ratios[ratios.length - 1]).toBe(1)
    expect(mockDbForTests.studies.find(s => s.id === 7)?.study_instance_uid).toBe(uid)
  })

  it('không có UID mong đợi vẫn tải được; ca đã hủy thì ném ApiError 409', async () => {
    const res = await uploadStudyImages(7, [dicomFile('a.dcm')])
    expect(res.instancesReceived).toBe(1)
    await expect(uploadStudyImages(12, [dicomFile('b.dcm')])).rejects.toMatchObject({ status: 409 })
  })
})

describe('clientLogApi.reportClientError', () => {
  afterEach(() => vi.restoreAllMocks())

  it('gửi log lên backend với khóa snake_case, giá trị thiếu thành null', async () => {
    resetMockState()
    await login('ktv')
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await reportClientError({ source: 'nifti-to-dicom', message: 'Lỗi thử' })
    expect(spy).toHaveBeenCalledWith('[mock client-log]', {
      source: 'nifti-to-dicom', message: 'Lỗi thử', detail: null, study_id: null,
    })
    await reportClientError({ source: 's', message: 'm', detail: 'chi tiết', studyId: 7 })
    expect(spy).toHaveBeenLastCalledWith('[mock client-log]', { source: 's', message: 'm', detail: 'chi tiết', study_id: 7 })
  })

  it('gửi log thất bại (chưa đăng nhập) thì không ném lỗi, chỉ ghi console', async () => {
    resetMockState()
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(reportClientError({ source: 's', message: 'm' })).resolves.toBeUndefined()
    expect(spy.mock.calls[0][0]).toBe('[client-log] không gửi được log lên backend:')
    expect(spy.mock.calls[0][1]).toBeInstanceOf(ApiError)
  })
})

describe('viewerApi', () => {
  const notify = () => ({ error: vi.fn(), warning: vi.fn() })

  beforeEach(async () => {
    resetMockState()
    await login('bscdha')
  })
  afterEach(() => vi.restoreAllMocks())

  it('fetchViewerLink trả deep-link /mo-ca?uid=... của ca đã có ảnh', async () => {
    const link = await fetchViewerLink(5)
    expect(link.study_id).toBe(5)
    expect(link.viewer_url).toContain(`/mo-ca?uid=${encodeURIComponent(link.study_instance_uid)}`)
  })

  it('openStudyViewer mở tab mới không kèm noopener và đăng ký cửa sổ OHIF', async () => {
    const fakeWin = { closed: false } as unknown as Window
    const open = vi.spyOn(window, 'open').mockReturnValue(fakeWin)
    const n = notify()
    await openStudyViewer(5, n)
    expect(open).toHaveBeenCalledTimes(1)
    expect(open.mock.calls[0][0]).toContain('/mo-ca?uid=')
    expect(open.mock.calls[0][1]).toBe('_blank')
    expect(open.mock.calls[0]).toHaveLength(2)
    expect(isKnownOhifWindow(fakeWin as unknown as MessageEventSource)).toBe(true)
    expect(n.warning).not.toHaveBeenCalled()
    expect(n.error).not.toHaveBeenCalled()
  })

  it('trình duyệt chặn popup thì báo warning hướng dẫn cho phép cửa sổ bật lên', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    const n = notify()
    await openStudyViewer(5, n)
    expect(n.warning).toHaveBeenCalledWith('Trình duyệt chặn cửa sổ xem ảnh', [expect.stringContaining('Cho phép cửa sổ bật lên')])
  })

  it('ca chưa có ảnh (422) thì báo lỗi kèm thông điệp backend, không mở tab', async () => {
    const open = vi.spyOn(window, 'open')
    const n = notify()
    await openStudyViewer(7, n)
    expect(open).not.toHaveBeenCalled()
    expect(n.error).toHaveBeenCalledWith('Không mở được viewer', [expect.stringContaining('chưa có ảnh')])
  })

  it('máy chủ trả viewer_url rỗng thì báo không nhận được đường dẫn', async () => {
    vi.spyOn(api, 'request').mockResolvedValueOnce({ study_id: 5, study_instance_uid: '1.2', viewer_url: '' })
    const open = vi.spyOn(window, 'open')
    const n = notify()
    await openStudyViewer(5, n)
    expect(open).not.toHaveBeenCalled()
    expect(n.error).toHaveBeenCalledWith('Không mở được viewer', ['Không nhận được đường dẫn xem ảnh từ máy chủ.'])
  })

  it('lỗi không phải Error thì dùng thông điệp mặc định', async () => {
    vi.spyOn(api, 'request').mockRejectedValueOnce('mất mạng')
    const n = notify()
    await openStudyViewer(5, n)
    expect(n.error).toHaveBeenCalledWith('Không mở được viewer', ['Không thể mở viewer xem ảnh.'])
  })
})

describe('ohifWindowRegistry', () => {
  it('chỉ nhận đúng cửa sổ đã đăng ký; cửa sổ đã đóng bị loại; null không bao giờ khớp', () => {
    const a = { closed: false } as unknown as Window
    const b = { closed: false } as unknown as Window
    const stranger = { closed: false } as unknown as MessageEventSource
    registerOhifWindow(a)
    registerOhifWindow(b)
    registerOhifWindow(null)
    expect(isKnownOhifWindow(null)).toBe(false)
    expect(isKnownOhifWindow(stranger)).toBe(false)
    expect(isKnownOhifWindow(b as unknown as MessageEventSource)).toBe(true)
    ;(a as unknown as { closed: boolean }).closed = true
    expect(isKnownOhifWindow(a as unknown as MessageEventSource)).toBe(false)
  })
})

describe('neuroviewApi: gọi máy chủ NeuroView cục bộ', () => {
  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

  afterEach(() => vi.unstubAllGlobals())

  it('fetchNeuroViewStatus trả trạng thái sẵn sàng', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ sanSang: true, dangChay: null, tenThietBi: 'GPU thử' }))
    vi.stubGlobal('fetch', fetchMock)
    const st = await fetchNeuroViewStatus()
    expect(st.sanSang).toBe(true)
    expect(fetchMock.mock.calls[0][0]).toBe('http://127.0.0.1:8899/api/ai-san-sang')
  })

  it('browseLocalFolders mã hóa đường dẫn trên query', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ hien_tai: 'D:/du lieu', cha: 'D:/', thu_muc_con: [], goi_y: [] }))
    vi.stubGlobal('fetch', fetchMock)
    const res = await browseLocalFolders('D:/du lieu')
    expect(res.hien_tai).toBe('D:/du lieu')
    expect(fetchMock.mock.calls[0][0]).toBe('http://127.0.0.1:8899/api/ai/duyet-thu-muc?path=D%3A%2Fdu%20lieu')
  })

  it('browseLocalFolders không truyền đường dẫn thì gửi path rỗng', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ hien_tai: '/', cha: '', thu_muc_con: [], goi_y: [] }))
    vi.stubGlobal('fetch', fetchMock)
    await browseLocalFolders()
    expect(fetchMock.mock.calls[0][0]).toMatch(/path=$/)
  })

  it('surveyLocalCaseFolder và startRisCaseIngest gửi POST JSON đúng khóa', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ tho: '/ca1', thieu: [] }))
      .mockResolvedValueOnce(jsonResponse({ ma: 'job-1', tenCa: 'ca1' }))
    vi.stubGlobal('fetch', fetchMock)
    const survey = await surveyLocalCaseFolder('/ca1')
    expect(survey.tho).toBe('/ca1')
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ tho: '/ca1' })
    expect(fetchMock.mock.calls[0][1].method).toBe('POST')

    const started = await startRisCaseIngest({
      tho: '/ca1', accessionNumber: 'ACC1', studyId: 7, patientCode: 'BN1', patientName: 'Tên Thử', studyDescription: 'MRI sọ',
    })
    expect(started.ma).toBe('job-1')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      tho: '/ca1', accession_number: 'ACC1', study_id: 7, patient_code: 'BN1', patient_name: 'Tên Thử', study_description: 'MRI sọ',
    })
  })

  it('pollRisCaseIngest mã hóa mã công việc', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ tenCa: 'x', buoc: '', tyLe: 0.5, loiNhan: '', xong: false, loi: null, ketQua: null }))
    vi.stubGlobal('fetch', fetchMock)
    const st = await pollRisCaseIngest('a/b')
    expect(st.tyLe).toBe(0.5)
    expect(fetchMock.mock.calls[0][0]).toBe('http://127.0.0.1:8899/api/ris/nap-ca/a%2Fb')
  })

  it('máy chủ trả lỗi có trường loi thì ném đúng thông điệp đó', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ loi: 'Thư mục không tồn tại' }, 400)))
    await expect(surveyLocalCaseFolder('/khong-co')).rejects.toThrow('Thư mục không tồn tại')
  })

  it('máy chủ trả lỗi không có JSON thì ném thông điệp kèm mã HTTP', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('oops', { status: 500 })))
    await expect(pollRisCaseIngest('x')).rejects.toThrow('Máy chủ NeuroView trả về lỗi 500')
  })

  it('mất kết nối (Failed to fetch) thì đổi sang thông điệp hướng dẫn bật dịch vụ cổng 8899', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(fetchNeuroViewStatus()).rejects.toThrow(/Không kết nối được máy chủ NeuroView tại http:\/\/127\.0\.0\.1:8899.*8899/)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue('không phải Error'))
    await expect(startRisCaseIngest({
      tho: '', accessionNumber: '', studyId: 1, patientCode: '', patientName: '', studyDescription: '',
    })).rejects.toThrow(/Không kết nối được máy chủ NeuroView/)
  })
})
