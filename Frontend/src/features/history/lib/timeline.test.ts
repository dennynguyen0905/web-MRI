import { describe, expect, it } from 'vitest'
import type { TimelineClinical, TimelineEncounter, TimelineReport } from '@/shared/lib/types'
import {
  bedLabel, groupByMonth, readClinical, reportDetailSections, sortEncountersNewestFirst, studyHasImage, timelineStats,
} from './timeline'

const enc = (orderId: number, orderedAt: string, over: Partial<TimelineEncounter> = {}): TimelineEncounter => ({
  orderId,
  orderCode: `PH${orderId}`,
  visitCode: null,
  orderedAt,
  patientClass: 'OUTPATIENT',
  orderingDepartmentName: 'Nội tổng hợp',
  orderingDoctorName: null,
  clinicalDiagnosis: null,
  room: null,
  bed: null,
  studies: [],
  clinical: null,
  clinicalRestricted: false,
  ...over,
})

const ids = (list: TimelineEncounter[]) => list.map(e => e.orderId)

describe('sortEncountersNewestFirst', () => {
  it('mới nhất trước, cùng thời điểm thì id lớn hơn trước', () => {
    const out = sortEncountersNewestFirst([
      enc(1, '2026-03-10T08:00:00'),
      enc(2, '2026-11-02T08:00:00'),
      enc(3, '2026-11-02T08:00:00'),
      enc(4, '2026-07-15T08:00:00'),
    ])
    expect(ids(out)).toEqual([3, 2, 4, 1])
  })

  it('không đổi mảng gốc; thời gian hỏng xếp cuối', () => {
    const input = [enc(1, 'không phải ngày'), enc(2, '2026-01-01T00:00:00')]
    const out = sortEncountersNewestFirst(input)
    expect(ids(out)).toEqual([2, 1])
    expect(ids(input)).toEqual([1, 2])
  })
})

describe('groupByMonth', () => {
  it('gom các lần khám cùng tháng, tháng mới nhất trước', () => {
    const groups = groupByMonth([
      enc(1, '2026-06-05T08:00:00'),
      enc(2, '2026-09-18T08:00:00'),
      enc(3, '2026-09-03T08:00:00'),
      enc(4, '2025-12-20T08:00:00'),
    ])
    expect(groups.map(g => g.key)).toEqual(['2026-09', '2026-06', '2025-12'])
    expect(groups.map(g => g.label)).toEqual(['Tháng 09/2026', 'Tháng 06/2026', 'Tháng 12/2025'])
    expect(ids(groups[0].encounters)).toEqual([2, 3])
  })

  it('danh sách rỗng → không có nhóm; thời gian hỏng vào nhóm "Không rõ thời gian"', () => {
    expect(groupByMonth([])).toEqual([])
    const groups = groupByMonth([enc(1, '2026-06-05T08:00:00'), enc(2, '')])
    expect(groups.map(g => g.key)).toEqual(['2026-06', 'unknown'])
    expect(groups[1].label).toBe('Không rõ thời gian')
  })
})

describe('timelineStats', () => {
  it('đếm lần khám, ca chụp, nội/ngoại trú', () => {
    const study = { studyId: 1, accessionNumber: 'A', modality: 'MR', serviceName: 'x', status: 'APPROVED',
      hasImage: null, scheduledAt: null, completedAt: null, report: null } as const
    const stats = timelineStats([
      enc(1, '2026-01-01T00:00:00', { studies: [study, { ...study, studyId: 2 }] }),
      enc(2, '2026-02-01T00:00:00', { patientClass: 'INPATIENT', studies: [{ ...study, studyId: 3 }] }),
      enc(3, '2026-03-01T00:00:00'),
    ])
    expect(stats).toEqual({ encounters: 3, studies: 3, inpatient: 1, outpatient: 2 })
  })
})

describe('studyHasImage', () => {
  it('chỉ ca SCHEDULED và CANCELLED là chưa có ảnh', () => {
    expect(studyHasImage('SCHEDULED')).toBe(false)
    expect(studyHasImage('CANCELLED')).toBe(false)
    for (const s of ['UNREAD', 'READING', 'READ', 'APPROVING', 'APPROVED'] as const) expect(studyHasImage(s)).toBe(true)
  })

  it('has_image của backend (hỏi PACS) được ưu tiên hơn trạng thái ca', () => {
    expect(studyHasImage('APPROVED', false)).toBe(false) // đã duyệt nhưng PACS không có ảnh (UID giả của seed)
    expect(studyHasImage('SCHEDULED', true)).toBe(true)
    expect(studyHasImage('APPROVED', null)).toBe(true) // PACS không trả lời → dựa vào trạng thái
  })
})

describe('bedLabel', () => {
  it('ghép buồng và giường; ngoại trú thì null', () => {
    expect(bedLabel({ room: '204', bed: '204.1' })).toBe('Buồng 204 · Giường 204.1')
    expect(bedLabel({ room: '204', bed: null })).toBe('Buồng 204')
    expect(bedLabel({ room: null, bed: '  ' })).toBeNull()
  })
})

describe('reportDetailSections', () => {
  const report = (over: Partial<TimelineReport>): TimelineReport => ({
    version: 1, status: 'APPROVED', technique: null, findings: null, diagnosis: null, conclusion: 'KL',
    recommendation: null, createdAt: '2026-01-01T00:00:00', approvedAt: null, ...over,
  })

  it('đúng thứ tự Kỹ thuật, Mô tả, Chẩn đoán, Khuyến nghị; bỏ mục trống và không lặp kết luận', () => {
    const out = reportDetailSections(report({ technique: 'KT', findings: ' mô tả ', diagnosis: '  ', recommendation: 'KN' }))
    expect(out).toEqual([
      { label: 'Kỹ thuật', value: 'KT' },
      { label: 'Mô tả', value: 'mô tả' },
      { label: 'Khuyến nghị', value: 'KN' },
    ])
  })

  it('báo cáo chưa có nội dung chi tiết → không có mục nào', () => {
    expect(reportDetailSections(report({}))).toEqual([])
  })
})

describe('readClinical', () => {
  const clinical = (payload: Record<string, unknown>): TimelineClinical => ({
    versionNo: 1, source: 'SEED', updatedAt: null, updatedBy: null, payload,
  })

  it('đọc đủ các phần và báo không rỗng', () => {
    const data = readClinical(clinical({
      overview: { 'Lý do khám': 'Đau đầu' },
      labs: [{ stt: 1, ten: 'CRP', trang_thai: 'Tăng' }],
      drugs: [{ ten: 'Paracetamol', so_luong: 10, don_vi: 'viên' }],
      surgery: [{ ten: 'Cắt ruột thừa', ngay: '2024-05-02', ghi_chu: null }],
      functional: [{ ten_dich_vu: 'Điện tim', ket_qua: 'Bình thường' }],
    }))
    expect(data.empty).toBe(false)
    expect(data.overview['Lý do khám']).toBe('Đau đầu')
    expect(data.labs).toHaveLength(1)
    expect(data.drugs[0].so_luong).toBe(10)
    expect(data.surgery[0].ngay).toBe('2024-05-02')
    expect(data.functional[0].ten_dich_vu).toBe('Điện tim')
  })

  it('payload thiếu khóa hoặc rỗng → empty', () => {
    expect(readClinical(clinical({})).empty).toBe(true)
    expect(readClinical(clinical({ overview: {}, labs: [], drugs: [], surgery: [], functional: [] })).empty).toBe(true)
  })
})
