import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { login } from '@/features/auth/api/authApi'
import { api } from '@/shared/api/client'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { seedCount } from '@/test/seed'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import { downloadPatientsCsv, logListExportEvent } from './exportApi'
import {
  MAX_LIST_ROWS, fetchAllWorklistRows, fetchBeds, fetchDepartments, fetchDevices, fetchRooms, fetchServiceItems,
  fetchStatusCounts, fetchStudy, fetchWorklist, toWorklistQuery, type WorklistFilters,
} from './worklistApi'

const BASE: WorklistFilters = {
  timeField: 'SCHEDULED', dateFrom: '', dateTo: '', statuses: [], departmentIds: [], deviceIds: [],
  modalities: [], serviceItemIds: [], bodyParts: [], patientClass: '', patientCode: '', fullName: '', visitCode: '', orderCode: '', page: 1, pageSize: 20, sort: '',
}

const blobText = (b: Blob) => new Promise<string>(resolve => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result))
  r.readAsText(b)
})

describe('toWorklistQuery', () => {
  it('bỏ các trường rỗng, cắt khoảng trắng và giữ mảng khi có giá trị', () => {
    expect(toWorklistQuery(BASE)).toEqual({
      time_field: 'SCHEDULED', date_from: undefined, date_to: undefined, status: undefined,
      department_id: undefined, device_id: undefined, modality: undefined, service_item_id: undefined, body_part: undefined, patient_class: undefined,
      patient_code: undefined, full_name: undefined, visit_code: undefined, order_code: undefined,
      page: 1, page_size: 20, sort: undefined,
    })
    expect(toWorklistQuery({
      ...BASE, dateFrom: '2026-11-01', dateTo: '2026-11-30', statuses: ['READ'], departmentIds: [1],
      deviceIds: [2, 3], modalities: ['CR', 'DX'], serviceItemIds: [2], bodyParts: ['Ngực'], patientClass: 'INPATIENT', patientCode: ' BN1 ', fullName: ' An ',
      visitCode: ' LS ', orderCode: ' PH ', sort: 'status,asc',
    })).toMatchObject({
      date_from: '2026-11-01', date_to: '2026-11-30', status: ['READ'], department_id: [1],
      device_id: [2, 3], modality: ['CR', 'DX'], service_item_id: [2], body_part: ['Ngực'], patient_class: 'INPATIENT', patient_code: 'BN1', full_name: 'An',
      visit_code: 'LS', order_code: 'PH', sort: 'status,asc',
    })
  })

  it('không bao giờ gửi tham số `tab`: mỗi tab worklist chỉ là một danh sách `status`', () => {
    expect(toWorklistQuery(BASE)).not.toHaveProperty('tab')
    expect(toWorklistQuery({ ...BASE, statuses: ['SCHEDULED', 'UNREAD', 'READING'] })).not.toHaveProperty('tab')
  })

})

describe('worklistApi + exportApi (qua mock server)', () => {
  it('ô đếm trạng thái của mock áp cùng bộ lọc với worklist, bỏ tab/trạng thái', async () => {
    const all = await api.request<{ total: number }>({ method: 'GET', path: '/studies/status-counts' })
    const mr = await api.request<{ total: number }>({
      method: 'GET', path: '/studies/status-counts', query: { modality: 'MR', tab: 'PENDING' },
    })
    expect(mr.total).toBe((await fetchWorklist({ ...BASE, pageSize: 200, modalities: ['MR'] })).total)
    expect(mr.total).toBeLessThan(all.total)
  })



  beforeEach(async () => {
    resetMockState()
    await login('bslamsang', DEMO_PASSWORD)
  })
  afterEach(() => vi.restoreAllMocks())

  it('lấy worklist, số đếm, một ca và dữ liệu tham chiếu đã đổi sang kiểu miền', async () => {
    const page = await fetchWorklist({ ...BASE, statuses: ['SCHEDULED'] })
    expect(page.total).toBe(seedCount('SCHEDULED'))
    expect(page.items.every(r => r.study.status === 'SCHEDULED')).toBe(true)
    const counts = await fetchStatusCounts()
    expect(counts.byStatus.SCHEDULED).toBe(seedCount('SCHEDULED'))
    const one = await fetchStudy(7)
    expect(one.patient.fullName).toBe('Hoàng Văn Nam')
    expect((await fetchDepartments()).find(d => d.id === 2)?.parentId).toBe(1)
    expect((await fetchDevices()).map(d => d.code)).toContain('MR-01')
    expect((await fetchServiceItems()).find(s => s.code === 'US-BUNG')?.bodyPart).toBe('Bụng')
  })

  it('buồng theo khoa (hoặc tất cả) và giường của một buồng', async () => {
    const all = await fetchRooms(null)
    const noi = await fetchRooms(7)
    expect(all.length).toBeGreaterThan(noi.length)
    expect(noi.length).toBeGreaterThan(0)
    expect(noi.every(r => r.departmentId === 7)).toBe(true)
    const beds = await fetchBeds(noi[0].id)
    expect(beds.length).toBeGreaterThan(0)
    expect(beds.every(b => b.roomId === noi[0].id && b.code.startsWith(`${noi[0].code}.`))).toBe(true)
  })

  it('fetchAllWorklistRows: gom mọi dòng khớp bộ lọc, mỗi lần 200 dòng (giới hạn của backend)', async () => {
    const spy = vi.spyOn(api, 'request')
    const review = ['READ', 'APPROVING'] as const
    const { total } = await fetchWorklist({ ...BASE, statuses: [...review] })
    const rows = await fetchAllWorklistRows({ ...BASE, statuses: [...review], page: 3, pageSize: 20 })
    expect(total).toBe(seedCount(...review))
    expect(rows).toHaveLength(total)
    expect(rows.every(r => (review as readonly string[]).includes(r.study.status))).toBe(true)
    const pageCalls = spy.mock.calls.map(([r]) => r).filter(r => r.path === '/studies' && r.query?.page_size === 200)
    expect(pageCalls).toHaveLength(1)
    expect(pageCalls[0].query).toMatchObject({ page: 1, status: ['READ', 'APPROVING'] })
    expect(pageCalls[0].query).not.toHaveProperty('tab')
  })

  it('fetchAllWorklistRows: nhiều trang thì gọi lần lượt tới đủ tổng; dừng ở trần 5000 dòng', async () => {
    const page = (n: number, total: number) => ({
      page: n, page_size: 200, total,
      items: Array.from({ length: Math.min(200, total - (n - 1) * 200) }, () => ({})),
    })
    const spy = vi.spyOn(api, 'request').mockImplementation(async req => page(Number(req.query?.page), 450) as never)
    vi.spyOn(await import('@/shared/api/mappers'), 'toWorklistRow').mockImplementation(d => d as never)
    expect(await fetchAllWorklistRows(BASE)).toHaveLength(450)
    expect(spy.mock.calls.map(([r]) => r.query?.page)).toEqual([1, 2, 3])

    spy.mockImplementation(async req => page(Number(req.query?.page), 1_000_000) as never)
    expect(await fetchAllWorklistRows(BASE)).toHaveLength(MAX_LIST_ROWS)
  })

  it('fetchAllWorklistRows: trang rỗng thì dừng (tổng báo sai không làm lặp vô hạn)', async () => {
    const spy = vi.spyOn(api, 'request').mockResolvedValue({ page: 1, page_size: 200, total: 999, items: [] } as never)
    expect(await fetchAllWorklistRows(BASE)).toEqual([])
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('xuất CSV bệnh nhân: lọc theo mã/họ tên, bỏ tham số rỗng', async () => {
    const spy = vi.spyOn(api, 'requestBlob')
    const { blob, filename } = await downloadPatientsCsv({ patientCode: ' BN2608553 ', fullName: '', q: '  ', sort: '' })
    expect(filename).toMatch(/^danh-sach-benh-nhan_.*\.csv$/)
    expect(spy.mock.calls[0][0].query).toEqual({ q: undefined, patient_code: 'BN2608553', full_name: undefined, sort: undefined })
    const text = await blobText(blob)
    expect(text).toContain('Hoàng Văn Nam')
    expect(text).not.toContain('Nguyễn Văn Hùng')

    await downloadPatientsCsv()
    expect(spy.mock.calls[1][0].query).toEqual({ q: undefined, patient_code: undefined, full_name: undefined, sort: undefined })
    await downloadPatientsCsv({ q: 'Hùng', sort: 'full_name,asc' })
    expect(spy.mock.calls[2][0].query).toMatchObject({ q: 'Hùng', sort: 'full_name,asc' })
  })

  it('ghi nhận một lần xuất/in danh sách, patient_id mặc định null', async () => {
    const spy = vi.spyOn(api, 'request')
    await logListExportEvent({ target: 'PATIENTS', mode: 'EXPORT', rowCount: 12 })
    expect(spy.mock.calls[0][0]).toEqual({
      method: 'POST', path: '/patients/export-events',
      body: { target: 'PATIENTS', mode: 'EXPORT', row_count: 12, patient_id: null },
    })
    await expect(logListExportEvent({ target: 'STUDIES', mode: 'PRINT', rowCount: 1, patientId: 99999 }))
      .rejects.toMatchObject({ status: 404 })
  })
})
