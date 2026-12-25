import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/shared/api/client'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { ReportDto, StudyDto } from '@/shared/api/dto'
import { logPrintEvent } from '../api/printApi'
import { printInBrowser } from './printFlow'
import { preparePrint } from './printSheet'
import type { PrintSheet } from './sheet'

/* Luồng in của trình duyệt chạy với mock server thật; chỉ thay phần mở hộp thoại in (jsdom không có). */

const frame = { print: vi.fn(), dispose: vi.fn() }
vi.mock('./printSheet', () => ({ preparePrint: vi.fn(async () => frame) }))

const ALL = ['OVERVIEW', 'LABS', 'FUNCTIONAL', 'DRUGS', 'SURGERY'] as const
const login = (username: string) =>
  api.request({ method: 'POST', path: '/auth/login', body: { username, password: DEMO_PASSWORD } })

const sheets = () => vi.mocked(preparePrint).mock.calls.at(-1)![0] as PrintSheet[]
/** Seed đã có sẵn dòng PRINT cũ, chỉ xét các dòng phát sinh trong test. */
let seededAudits = new Set<number>()
const printAudits = () => mockDbForTests.auditLogs.filter(a => a.action === 'PRINT' && !seededAudits.has(a.id))

/** Ca đã duyệt trong seed (study 1) và bệnh nhân của ca đó. */
function approvedCase() {
  const db = mockDbForTests
  const study = db.studies.find((s: StudyDto) => s.id === 1)!
  return { studyId: study.id, patientId: db.orders.find(o => o.id === study.order_id)!.patient_id }
}
const reportOf = (studyId: number) => mockDbForTests.reports.find((r: ReportDto) => r.study_id === studyId)!

describe('printInBrowser', () => {
  beforeEach(async () => {
    resetMockState()
    vi.clearAllMocks()
    await login('ktv')
    seededAudits = new Set(mockDbForTests.auditLogs.map(a => a.id))
  })
  afterEach(() => vi.restoreAllMocks())

  it('đã duyệt: in đủ năm tờ, ghi một dòng audit PRINT rồi mới mở hộp thoại', async () => {
    const job = approvedCase()
    frame.print.mockImplementation(() => expect(printAudits()).toHaveLength(1))
    const result = await printInBrowser({ ...job, sections: [...ALL], printedBy: 'KTV. Người Bấm In' })

    expect(result).toEqual({ printed: [...ALL], reportSkipped: false })
    expect(frame.print).toHaveBeenCalledOnce()
    expect(sheets().map(s => s.form_code)).toEqual(['PK-01', 'PK-02', 'PK-03', 'PK-04', 'PK-05'])
    expect(printAudits()[0]).toMatchObject({ entity_type: 'STUDY', entity_id: job.studyId, patient_id: job.patientId })
  })

  it('người in khác người đọc: tên ký là người đọc, giờ chỉ định là giờ Việt Nam', async () => {
    const job = approvedCase()
    await printInBrowser({ ...job, sections: ['FUNCTIONAL'], printedBy: 'KTV. Người Bấm In' })
    const [sheet] = sheets()
    expect(sheet.signature.name).toBe(reportOf(job.studyId).created_by!.full_name)
    expect(sheet.signature.name).not.toBe('KTV. Người Bấm In')
    expect(sheet.printed_by).toBe('KTV. Người Bấm In')
    expect(mockDbForTests.orders.find(o => o.patient_id === job.patientId)!.ordered_at).toBe('2026-10-29T02:10:00')
    expect(Object.fromEntries(sheet.patient)['Thời gian chỉ định']).toBe('29/10/2026 09:10')
  })

  const unapproved: [string, () => void][] = [
    ['chưa có báo cáo', () => { const db = mockDbForTests; db.reports.splice(0, db.reports.length) }],
    ['DRAFT', () => { reportOf(1).status = 'DRAFT' }],
    ['FINAL', () => { reportOf(1).status = 'FINAL' }],
    ['RETURNED', () => { reportOf(1).status = 'RETURNED' }],
    ['đã duyệt rồi mở lại', () => {
      mockDbForTests.reports.push({ ...reportOf(1), id: 9999, version: 2, status: 'DRAFT' })
    }],
  ]

  it.each(unapproved)('%s: không in tờ chẩn đoán hình ảnh, máy chủ trả 422 và không ghi audit', async (_, arrange) => {
    const job = approvedCase()
    arrange()
    await expect(printInBrowser({ ...job, sections: ['FUNCTIONAL'], printedBy: 'KTV' }))
      .rejects.toThrow('Báo cáo chưa được duyệt, chưa thể in')
    expect(frame.print).not.toHaveBeenCalled()

    const denied = { status: 422, code: 'PRINT_REPORT_NOT_APPROVED' }
    await expect(logPrintEvent(job.patientId, job.studyId, ['LABS', 'FUNCTIONAL'])).rejects.toMatchObject(denied)
    await expect(api.requestBlob({
      method: 'GET', path: `/patients/${job.patientId}/print-documents`,
      query: { study_id: job.studyId, section: 'FUNCTIONAL' },
    })).rejects.toMatchObject(denied)
    expect(printAudits()).toHaveLength(0)
  })

  it.each(unapproved)('%s: in tất cả vẫn ra bốn phần còn lại và báo rõ', async (_, arrange) => {
    const job = approvedCase()
    arrange()
    const result = await printInBrowser({ ...job, sections: [...ALL], printedBy: 'KTV' })
    expect(result).toEqual({ printed: ['OVERVIEW', 'LABS', 'DRUGS', 'SURGERY'], reportSkipped: true })
    expect(sheets().map(s => s.form_code)).toEqual(['PK-01', 'PK-02', 'PK-04', 'PK-05'])
    expect(frame.print).toHaveBeenCalledOnce()
  })

  it('báo cáo bị mở lại đúng lúc đang dựng phiếu: máy chủ từ chối, bỏ phiếu, không mở hộp thoại', async () => {
    vi.mocked(preparePrint).mockImplementationOnce(async () => { reportOf(1).status = 'RETURNED'; return frame })
    await expect(printInBrowser({ ...approvedCase(), sections: ['FUNCTIONAL', 'LABS'], printedBy: 'KTV' }))
      .rejects.toThrow('Báo cáo chưa được duyệt, chưa thể in')
    expect(frame.dispose).toHaveBeenCalledOnce()
    expect(frame.print).not.toHaveBeenCalled()
    expect(printAudits()).toHaveLength(0)
  })

  it('không có snapshot: bốn phần in câu báo, tờ chẩn đoán hình ảnh vẫn in', async () => {
    const request = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(async req => {
      if (!req.path.endsWith('/clinical-snapshot')) return request(req)
      const { ApiError } = await import('@/shared/api/http')
      throw new ApiError(404, 'CLINICAL_SNAPSHOT_NOT_FOUND', 'chưa có dữ liệu')
    })
    await printInBrowser({ ...approvedCase(), sections: [...ALL], printedBy: 'KTV' })
    expect(sheets().map(s => s.sections[0].kind)).toEqual(['EMPTY', 'EMPTY', 'FIELDS', 'EMPTY', 'EMPTY'])
  })

  it('không được xem dữ liệu lâm sàng (403): báo lỗi, không in như thể chưa có dữ liệu', async () => {
    const request = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(async req => {
      if (!req.path.endsWith('/clinical-snapshot')) return request(req)
      const { ApiError } = await import('@/shared/api/http')
      throw new ApiError(403, 'FORBIDDEN', 'Không được xem dữ liệu lâm sàng của chỉ định này')
    })
    await expect(printInBrowser({ ...approvedCase(), sections: ['LABS'], printedBy: 'KTV' })).rejects.toThrow('Không được xem')
    expect(frame.print).not.toHaveBeenCalled()
    expect(printAudits()).toHaveLength(0)
  })

  it('không in được ca chụp của bệnh nhân khác', async () => {
    const { studyId, patientId } = approvedCase()
    await expect(logPrintEvent(patientId + 1, studyId, ['LABS']))
      .rejects.toMatchObject({ status: 400, code: 'STUDY_PATIENT_MISMATCH' })
  })
})
