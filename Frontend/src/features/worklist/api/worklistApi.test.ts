import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { login } from '@/features/auth/api/authApi'
import { api } from '@/shared/api/client'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import { downloadPatientsCsv, downloadStudiesCsv, logListExportEvent } from './exportApi'
import {
  fetchBeds, fetchDepartments, fetchDevices, fetchRooms, fetchServiceItems, fetchStatusCounts, fetchStudy, fetchWorklist,
  fetchWards, toWorklistQuery, type WorklistFilters,
} from './worklistApi'

const BASE: WorklistFilters = {
  tab: '', timeField: 'SCHEDULED', dateFrom: '', dateTo: '', statuses: [], departmentIds: [], deviceIds: [], wardDepartmentIds: [], rooms: [], beds: [],
  modality: '', patientClass: '', patientCode: '', fullName: '', visitCode: '', orderCode: '', page: 1, pageSize: 20, sort: '',
}

const blobText = (b: Blob) => new Promise<string>(resolve => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result))
  r.readAsText(b)
})

describe('toWorklistQuery', () => {
  it('bỏ các trường rỗng, cắt khoảng trắng và giữ mảng khi có giá trị', () => {
    expect(toWorklistQuery(BASE)).toEqual({
      tab: undefined, time_field: 'SCHEDULED', date_from: undefined, date_to: undefined, status: undefined,
      department_id: undefined, device_id: undefined, modality: undefined, patient_class: undefined,
      patient_code: undefined, full_name: undefined, visit_code: undefined, order_code: undefined,
      page: 1, page_size: 20, sort: undefined,
    })
    expect(toWorklistQuery({
      ...BASE, tab: 'DONE', dateFrom: '2026-11-01', dateTo: '2026-11-30', statuses: ['READ'], departmentIds: [1],
      deviceIds: [2, 3], modality: 'CT', patientClass: 'INPATIENT', patientCode: ' BN1 ', fullName: ' An ',
      visitCode: ' LS ', orderCode: ' PH ', sort: 'status,asc',
    })).toMatchObject({
      tab: 'DONE', date_from: '2026-11-01', date_to: '2026-11-30', status: ['READ'], department_id: [1],
      device_id: [2, 3], modality: 'CT', patient_class: 'INPATIENT', patient_code: 'BN1', full_name: 'An',
      visit_code: 'LS', order_code: 'PH', sort: 'status,asc',
    })
  })

  it('cây khoa lâm sàng: gửi ordering_department_id, room, bed khi có chọn; bỏ khi rỗng', () => {
    const empty = toWorklistQuery(BASE)
    expect('ordering_department_id' in empty && empty.ordering_department_id).toBeFalsy()
    expect(empty.room).toBeUndefined()
    expect(empty.bed).toBeUndefined()
    expect(toWorklistQuery({ ...BASE, wardDepartmentIds: [6], rooms: ['201'], beds: ['302.1'] })).toMatchObject({
      ordering_department_id: [6], room: ['201'], bed: ['302.1'],
    })
  })
})

describe('worklistApi + exportApi (qua mock server)', () => {
  it('lọc theo khoa chỉ định / buồng / giường gộp OR; số ca ở mỗi nút của /wards khớp đúng bộ lọc', async () => {
    const WIDE = { ...BASE, pageSize: 200 }
    const all = (await fetchWorklist(WIDE)).total
    const wards = await fetchWards(WIDE)
    expect(wards.map(w => w.code)).toEqual(['CC', 'NOI', 'NGOAI'])
    expect(wards.every(w => w.rooms.length > 0 && w.rooms.every(r => r.beds.length === r.bedCount))).toBe(true)
    expect(wards.reduce((n, w) => n + w.occupiedBedCount, 0)).toBeGreaterThan(0)

    // Bấm vào nút nào thì bảng ra đúng số ca ghi cạnh nút đó.
    for (const ward of wards) {
      expect((await fetchWorklist({ ...WIDE, wardDepartmentIds: [ward.departmentId] })).total).toBe(ward.studyCount)
      for (const room of ward.rooms) {
        expect((await fetchWorklist({ ...WIDE, rooms: [room.code] })).total).toBe(room.studyCount)
        for (const bed of room.beds) {
          expect((await fetchWorklist({ ...WIDE, beds: [bed.code] })).total).toBe(bed.studyCount)
        }
      }
    }

    // Gộp OR: khoa Cấp cứu + buồng 204 ra ít nhất bằng từng phần, không bị rỗng.
    const cc = wards[0].studyCount
    const r204 = wards[1].rooms.find(r => r.code === '204')!.studyCount
    const union = (await fetchWorklist({ ...WIDE, wardDepartmentIds: [6], rooms: ['204'] })).total
    expect(union).toBeGreaterThanOrEqual(Math.max(cc, r204))
    expect(union).toBeLessThanOrEqual(cc + r204)

    // Chỉ toàn giá trị rỗng: không lọc vị trí; mã có khoảng trắng hai đầu vẫn khớp.
    expect((await fetchWorklist({ ...WIDE, rooms: ['  '], beds: [''] })).total).toBe(all)
    expect((await fetchWorklist({ ...WIDE, beds: [' 302.1 '] })).total)
      .toBe(wards[2].rooms.find(r => r.code === '302')!.beds.find(b => b.code === '302.1')!.studyCount)
  }, 30_000) // ~55 lời gọi nối tiếp, mock trễ 120 ms mỗi lời gọi.

  it('/wards theo bộ lọc worklist (tab, trạng thái) và bỏ qua vị trí đang chọn', async () => {
    const pending = await fetchWards({ ...BASE, tab: 'PENDING' })
    const done = await fetchWards({ ...BASE, tab: 'DONE' })
    const both = await fetchWards(BASE)
    both.forEach((w, i) => expect(pending[i].studyCount + done[i].studyCount).toBe(w.studyCount))
    // Vị trí đang chọn không làm đổi cây.
    const withLocation = await fetchWards({ ...BASE, wardDepartmentIds: [6], rooms: ['204'], beds: ['302.1'] })
    expect(withLocation.map(w => w.studyCount)).toEqual(both.map(w => w.studyCount))
  })

  it('ô đếm trạng thái của mock áp cùng bộ lọc với worklist, bỏ tab/trạng thái', async () => {
    const all = await api.request<{ total: number }>({ method: 'GET', path: '/studies/status-counts' })
    const ward = await api.request<{ total: number }>({
      method: 'GET', path: '/studies/status-counts', query: { ordering_department_id: [6], tab: 'PENDING' },
    })
    expect(ward.total).toBe((await fetchWorklist({ ...BASE, pageSize: 200, wardDepartmentIds: [6] })).total)
    expect(ward.total).toBeLessThan(all.total)
  })


  beforeEach(async () => {
    resetMockState()
    await login('bslamsang', DEMO_PASSWORD)
  })
  afterEach(() => vi.restoreAllMocks())

  it('lấy worklist, số đếm, một ca và dữ liệu tham chiếu đã đổi sang kiểu miền', async () => {
    const page = await fetchWorklist({ ...BASE, tab: 'PENDING' })
    expect(page.total).toBe(8)
    expect(page.items.every(r => r.study.status === 'SCHEDULED')).toBe(true)
    const counts = await fetchStatusCounts()
    expect(counts.byStatus.SCHEDULED).toBe(8)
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

  it('xuất CSV ca chụp luôn lấy trang 1 với tối đa 5000 dòng', async () => {
    const spy = vi.spyOn(api, 'requestBlob')
    const { blob, filename } = await downloadStudiesCsv({ ...BASE, tab: 'PENDING', page: 3, pageSize: 20 })
    expect(filename).toMatch(/\.csv$/)
    expect(spy.mock.calls[0][0].query).toMatchObject({ tab: 'PENDING', page: 1, page_size: 5000 })
    const text = await blobText(blob)
    expect(text).toContain('Hoàng Văn Nam')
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
