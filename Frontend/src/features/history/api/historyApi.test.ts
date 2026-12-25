import { beforeEach, describe, expect, it } from 'vitest'
import * as http from '@/shared/api/client'
import type { AuditLogDto, PageDto, PatientTimelineDto } from '@/shared/api/dto'
import { ApiError } from '@/shared/api/http'
import { toPatientTimeline } from '@/shared/api/mappers'
import { createMockClient, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import { readClinical } from '../lib/timeline'
import { fetchPatientTimeline } from './historyApi'

/* ------------------------------------------------------------------------------------------
 * IN-27 "Lịch sử khám". Mock server phải khớp hợp đồng `GET /patients/{id}/timeline`: mới nhất trước, đủ ca chụp
 * và báo cáo mới nhất, D34 (CLINICIAN chỉ thấy lâm sàng của chỉ định do mình chỉ định — còn lại
 * `clinical = null` + `clinical_restricted = true`, KHÔNG 403), 404 khi không có bệnh nhân, ghi audit READ.
 *
 * Seed mock (V16) có BN 4 (Phạm Thị Thu Hà) với 3 lần khám: chỉ định 4 và 40 do 'BS. Lâm Sàng (demo)' (`bslamsang`),
 * chỉ định 39 do 'BS. Trần Quốc Bảo'. BN 3 có 3 lần khám, cả ba do bác sĩ khác. Bệnh nhân mới tạo thì chưa có lần khám nào.
 * ---------------------------------------------------------------------------------------- */

type Client = ReturnType<typeof createMockClient>

async function loginAs(client: Client, username: string) {
  await client.request({ method: 'POST', path: '/auth/login', body: { username, password: DEMO_PASSWORD } })
}

const getTimeline = (client: Client, patientId: number) =>
  client.request<PatientTimelineDto>({ method: 'GET', path: `/patients/${patientId}/timeline` })

describe('GET /patients/{id}/timeline (mock server)', () => {
  let client: Client
  beforeEach(() => {
    resetMockState()
    client = createMockClient()
  })

  it('chưa đăng nhập → 401', async () => {
    const err = await getTimeline(client, 4).then(() => null, (e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(401)
  })

  it('không có bệnh nhân → 404 PATIENT_NOT_FOUND', async () => {
    await loginAs(client, 'admin')
    const err = await getTimeline(client, 99999).then(() => null, (e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(404)
    expect((err as ApiError).code).toBe('PATIENT_NOT_FOUND')
  })

  it('trả bệnh nhân + các lần khám mới nhất trước, mỗi lần kèm ca chụp và báo cáo', async () => {
    await loginAs(client, 'admin')
    const t = await getTimeline(client, 4)
    expect(t.patient.id).toBe(4)
    expect(t.patient.full_name).toBe('Phạm Thị Thu Hà')
    expect(t.encounters.map(e => e.order_id)).toEqual([4, 40, 39])
    const dates = t.encounters.map(e => e.ordered_at)
    expect([...dates].sort().reverse()).toEqual(dates)

    const latest = t.encounters[0]
    expect(latest.patient_class).toBe('OUTPATIENT')
    expect(latest.ordering_department_name).toBe('Ngoại tổng hợp')
    expect(latest.studies).toHaveLength(1)
    expect(latest.studies[0]).toMatchObject({ study_id: 5, modality: 'US', service_name: 'Siêu âm ổ bụng', status: 'UNREAD' })
    expect(latest.studies[0].report).toBeNull() // ca 5 chưa có báo cáo

    const old = t.encounters[1]
    expect(old.studies[0].report).toMatchObject({ version: 1, status: 'APPROVED' })
    expect(old.studies[0].report?.conclusion).toContain('Bùn túi mật')
    expect(old.studies[0].report?.approved_at).not.toBeNull()
  })

  it('lần khám nội trú có buồng/giường, một lần khám nhiều ca chụp', async () => {
    await loginAs(client, 'admin')
    const t = await getTimeline(client, 1)
    expect(t.encounters.map(e => e.order_id)).toEqual([1, 35, 34])
    const inpatient = t.encounters[1]
    expect(inpatient.patient_class).toBe('INPATIENT')
    expect(inpatient.room).toBe('203')
    expect(inpatient.bed).toBe('203.2')
    expect(inpatient.studies.map(s => s.study_id)).toEqual([38, 39])
  })

  it('has_image: chỉ ca có ảnh thật trong PACS demo mới true; UID giả hoặc chưa có UID thì false', async () => {
    await loginAs(client, 'admin')
    const bn1 = await getTimeline(client, 1) // CT + CR đã duyệt, UID giả
    expect(bn1.encounters.flatMap(e => e.studies).filter(s => s.status === 'APPROVED').every(s => s.has_image === false)).toBe(true)
    const studies = (await Promise.all([3, 9, 11].map(id => getTimeline(client, id)))).flatMap(t => t.encounters.flatMap(e => e.studies))
    const mri = studies.find(s => s.study_id === 4 || s.study_id === 10 || s.study_id === 11)
    expect(mri?.has_image).toBe(true)
    expect(studies.filter(s => s.status === 'SCHEDULED').every(s => s.has_image === false)).toBe(true)
  })

  it('bệnh nhân chưa có lần khám → encounters rỗng (không phải lỗi)', async () => {
    // Sau V17 mọi bệnh nhân seed đều có chỉ định, nên tạo bệnh nhân mới (chưa có chỉ định nào).
    await loginAs(client, 'ktv')
    const created = await client.request<{ id: number }>({
      method: 'POST', path: '/patients',
      body: { full_name: 'Bệnh Nhân Mới Tạo', dob_precision: 'DAY', date_of_birth: '1990-01-01', gender: 'M', social_insurance_no: 'GD4010199009999' },
    })
    const t = await getTimeline(client, created.id)
    expect(t.patient.id).toBe(created.id)
    expect(t.encounters).toEqual([])
  })

  it.each(['admin', 'ktv', 'bscdha', 'bsduyet'])('%s thấy lâm sàng của mọi lần khám', async username => {
    await loginAs(client, username)
    const t = await getTimeline(client, 4)
    for (const e of t.encounters) {
      expect(e.clinical_restricted).toBe(false)
      expect(e.clinical).not.toBeNull()
      expect(e.clinical?.version_no).toBe(1)
    }
  })

  it('D34: CLINICIAN chỉ thấy lâm sàng của chỉ định do mình chỉ định, còn lại clinical = null + clinical_restricted', async () => {
    await loginAs(client, 'bslamsang')
    const t = await getTimeline(client, 4) // KHÔNG ném 403
    const byOrder = Object.fromEntries(t.encounters.map(e => [e.order_id, e]))

    for (const own of [4, 40]) {
      expect(byOrder[own].clinical_restricted).toBe(false)
      expect(byOrder[own].clinical?.payload).toBeTruthy()
    }
    expect(byOrder[39].clinical_restricted).toBe(true)
    expect(byOrder[39].clinical).toBeNull()
    // Phần đầu chỉ định, ca chụp và báo cáo vẫn thấy.
    expect(byOrder[39].ordering_doctor_name).toBe('BS. Trần Quốc Bảo')
    expect(byOrder[39].clinical_diagnosis).toBe('Khám sức khỏe định kỳ, đầy bụng thỉnh thoảng')
    expect(byOrder[39].studies[0].report?.conclusion).toBeTruthy()
  })

  it('D34: BN chỉ có chỉ định của bác sĩ khác → mọi lần khám đều bị ẩn lâm sàng', async () => {
    await loginAs(client, 'bslamsang')
    const t = await getTimeline(client, 3)
    expect(t.encounters).toHaveLength(3)
    expect(t.encounters.every(e => e.clinical === null && e.clinical_restricted)).toBe(true)
  })

  it('chỉ định chưa có snapshot → clinical = null nhưng KHÔNG bị coi là hạn chế', async () => {
    // Chỉ định tạo mới qua API (KTV) chưa có snapshot nào.
    await loginAs(client, 'ktv')
    const created = await client.request<{ id: number }>({
      method: 'POST', path: '/imaging-orders',
      body: {
        patient_id: 5, ordering_department_id: 7, ordering_doctor_name: 'BS. Thử Nghiệm', patient_class: 'OUTPATIENT',
        studies: [{ service_item_id: 1 }],
      },
    })
    const t = await getTimeline(client, 5)
    const e = t.encounters.find(x => x.order_id === created.id)
    expect(e).toBeDefined()
    expect(e?.clinical).toBeNull()
    expect(e?.clinical_restricted).toBe(false)
  })

  it('ghi audit_log READ kèm patient_id', async () => {
    await loginAs(client, 'bscdha')
    await getTimeline(client, 4)
    await loginAs(client, 'admin')
    const page = await client.request<PageDto<AuditLogDto>>({
      method: 'GET', path: '/audit-logs', query: { entity_type: 'PATIENT' },
    })
    expect(page.items.some(a => a.action === 'READ' && a.patient_id === 4 && a.actor_username === 'bscdha')).toBe(true)
  })
})

describe('toPatientTimeline (mapper)', () => {
  const dto: PatientTimelineDto = {
    patient: {
      id: 9, patient_code: 'BN-TEST', full_name: 'Bệnh Nhân Thử', dob_precision: 'YEAR', date_of_birth: '1960-01-01',
      gender: 'F', age: 66,
    },
    encounters: [{
      order_id: 7, order_code: 'PH7', ordered_at: '2026-05-01T01:00:00', patient_class: 'INPATIENT',
      ordering_department_name: 'Nội tổng hợp',
      studies: [{
        study_id: 70, accession_number: 'ACC70', modality: 'CT', service_name: 'Chụp CT ngực', status: 'READ',
        report: { version: 2, status: 'FINAL', conclusion: 'KL', created_at: '2026-05-01T03:00:00' },
      }],
      clinical: { version_no: 3, source: 'MANUAL', updated_by: 'bslamsang', payload: { overview: { 'Lý do khám': 'Ho' } } },
      clinical_restricted: false,
    }],
  }

  it('đổi snake_case → camelCase, trường thiếu thành null/mặc định', () => {
    const t = toPatientTimeline(dto)
    expect(t.patient.fullName).toBe('Bệnh Nhân Thử')
    expect(t.patient.ageApproximate).toBe(true) // suy từ dob_precision = YEAR khi backend không gửi
    const e = t.encounters[0]
    expect(e).toMatchObject({
      orderId: 7, orderCode: 'PH7', visitCode: null, patientClass: 'INPATIENT', orderingDoctorName: null,
      clinicalDiagnosis: null, room: null, bed: null, clinicalRestricted: false,
    })
    expect(e.studies[0]).toMatchObject({ studyId: 70, accessionNumber: 'ACC70', completedAt: null, scheduledAt: null })
    expect(e.studies[0].report).toMatchObject({
      version: 2, status: 'FINAL', conclusion: 'KL', technique: null, approvedAt: null, createdAt: '2026-05-01T03:00:00',
    })
    expect(e.clinical).toMatchObject({ versionNo: 3, source: 'MANUAL', updatedBy: 'bslamsang', updatedAt: null })
    expect(readClinical(e.clinical!).overview['Lý do khám']).toBe('Ho')
  })

  it('clinical_restricted = true thì không bao giờ giữ dữ liệu lâm sàng, dù backend lỡ gửi kèm', () => {
    const t = toPatientTimeline({
      ...dto,
      encounters: [{ ...dto.encounters[0], clinical_restricted: true }],
    })
    expect(t.encounters[0].clinicalRestricted).toBe(true)
    expect(t.encounters[0].clinical).toBeNull()
  })

  it('thiếu mảng studies/encounters → mảng rỗng, không ném lỗi; báo cáo null giữ null', () => {
    const t = toPatientTimeline({
      patient: dto.patient,
      encounters: [{
        order_id: 1, order_code: 'PH1', ordered_at: '2026-01-01T00:00:00', patient_class: 'OUTPATIENT',
        studies: undefined as unknown as [],
        clinical: null,
      }],
    })
    expect(t.encounters[0].studies).toEqual([])
    expect(t.encounters[0].clinical).toBeNull()
    expect(t.encounters[0].clinicalRestricted).toBe(false)
    expect(toPatientTimeline({ patient: dto.patient, encounters: undefined as unknown as [] }).encounters).toEqual([])
  })
})

// Tầng api dùng client dùng chung `api`: kiểm tra nó chuyển đúng DTO → kiểu miền.
describe('fetchPatientTimeline', () => {
  beforeEach(() => resetMockState())

  it('trả kiểu miền camelCase qua tầng api của feature', async () => {
    await http.api.request({ method: 'POST', path: '/auth/login', body: { username: 'bslamsang', password: DEMO_PASSWORD } })
    const t = await fetchPatientTimeline(4)
    expect(t.patient.patientCode).toBe('BN2608516')
    expect(t.encounters.map(e => e.orderId)).toEqual([4, 40, 39])
    expect(t.encounters.map(e => e.clinicalRestricted)).toEqual([false, false, true])
    expect(t.encounters[2].clinical).toBeNull()
    expect(t.encounters[1].studies[0].report?.status).toBe('APPROVED')
  })

  it('404 PATIENT_NOT_FOUND được ném nguyên vẹn để màn hình báo lỗi', async () => {
    await http.api.request({ method: 'POST', path: '/auth/login', body: { username: 'admin', password: DEMO_PASSWORD } })
    await expect(fetchPatientTimeline(424242)).rejects.toMatchObject({ status: 404, code: 'PATIENT_NOT_FOUND' })
  })
})
