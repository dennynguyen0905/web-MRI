import { beforeEach, describe, expect, it } from 'vitest'
import { toReport, toStatusHistoryEntry, toStudy, toWorklistRow } from '@/shared/api/mappers'
import { ApiError } from '@/shared/api/http'
import { createMockClient, mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { TransitionResultDto } from '@/shared/api/dto'

describe('mappers: đồng bộ DTO Backend ↔ Frontend', () => {
  it('mappers tương thích cả DTO của mock (nested UserRef) và DTO của Backend (id/username phẳng)', () => {
    const historyEntry = toStatusHistoryEntry({
      id: 10,
      study_id: 5,
      from_status: 'UNREAD',
      to_status: 'READING',
      transition_code: 'T3',
      changed_by_user_id: 4,
      changed_by_username: 'bsdoc',
      changed_at: '2026-11-12T08:00:00',
      reason: null,
      note: null,
    })
    expect(historyEntry.changedBy.id).toBe(4)
    expect(historyEntry.changedBy.fullName).toContain('bsdoc')

    const report = toReport({
      id: 1,
      study_id: 5,
      version: 1,
      status: 'DRAFT',
      origin: 'MANUAL',
      technique: 'MRI sọ não',
      conclusion: 'Bình thường',
      created_by_user_id: 4,
      created_at: '2026-11-12T08:05:00',
      approved_by_user_id: null,
      approved_at: null,
    })
    expect(report.createdBy.id).toBe(4)
    expect(report.technique).toBe('MRI sọ não')

    const study = toStudy({
      id: 5,
      accession_number: '2026111200001',
      order_id: 2,
      service_item_id: 1,
      device_id: 1,
      status: 'READING',
      scheduled_at: '2026-11-12T07:30:00',
      reading_user_id: 4,
    })
    expect(study.readingUser?.id).toBe(4)

    // Tương thích với StudyDetailResponse phẳng từ GET /studies/{id} của Backend
    const row = toWorklistRow({
      id: 5,
      accession_number: '2026111200001',
      order_id: 2,
      service_item_id: 1,
      device_id: 1,
      status: 'READING',
      scheduled_at: '2026-11-12T07:30:00',
      order: {
        id: 2,
        order_code: 'PH20261112001',
        patient_id: 1,
        source: 'MANUAL',
        sync_status: 'NOT_SYNCED',
        ordering_department_id: 1,
        ordering_doctor_name: 'BS. Lâm Sàng',
        patient_class: 'OUTPATIENT',
        ordered_at: '2026-11-12T07:00:00',
      },
      patient: {
        id: 1,
        patient_code: 'TEST0001',
        full_name: 'Nguyễn Văn Giả',
        dob_precision: 'DAY',
        gender: 'M',
      },
      service_item: {
        id: 1,
        code: 'MR-SN',
        name: 'Chụp MRI sọ não',
        modality: 'MR',
        body_part: 'Sọ não',
      },
      current_report: {
        version: 1,
        status: 'DRAFT',
        technique: 'KT',
        conclusion: 'KL',
      },
    } as never)
    expect(row.study.accessionNumber).toBe('2026111200001')
    expect(row.reportSummary?.technique).toBe('KT')
  })
})

/* ------------------------------------------------------------------------------------------
 * Mock server chuyển trạng thái — phải khớp `StudyTransitionServiceImpl.transition` của backend (mã lỗi,
 * HTTP status, vai trò, người giữ ca). Mỗi test bắt đầu lại từ seed (`resetMockState`).
 *
 * Seed dùng ở đây (`shared/api/mock/seed.ts`):
 * - ca #2 READ (người đọc #4 bscdha, báo cáo FINAL)   - ca #3 APPROVING (bsduyet #5 đang duyệt)
 * - ca #4 READING (bscdha giữ, báo cáo DRAFT thiếu kết luận)
 * - ca #5 UNREAD (có UID, chưa có báo cáo)           - ca #6 UNREAD (có UID)
 * - ca #7 SCHEDULED (chưa có UID)
 * ---------------------------------------------------------------------------------------- */

type Client = ReturnType<typeof createMockClient>

async function loginAs(client: Client, username: string) {
  await client.request({ method: 'POST', path: '/auth/login', body: { username, password: DEMO_PASSWORD } })
}

function transitionReq(client: Client, studyId: number, toStatus: string, reason: string | null = null) {
  return client.request<TransitionResultDto>({
    method: 'POST',
    path: `/studies/${studyId}/transitions`,
    body: { to_status: toStatus, reason },
  })
}

async function expectApiError(promise: Promise<unknown>, status: number, code: string) {
  const err = await promise.then(() => null, (e: unknown) => e)
  expect(err).toBeInstanceOf(ApiError)
  expect((err as ApiError).status).toBe(status)
  expect((err as ApiError).code).toBe(code)
}

const FULL_REPORT = {
  technique: 'CT 64 dãy không tiêm',
  findings: 'Nhu mô bình thường',
  diagnosis: 'Bình thường',
  conclusion: 'Chưa thấy bất thường',
  recommendation: null,
}

describe('mock: chuyển trạng thái khớp backend', () => {
  let client: Client

  beforeEach(() => {
    resetMockState()
    client = createMockClient()
  })

  it('T10: KTV hủy ca chưa có ảnh, có lý do', async () => {
    await loginAs(client, 'ktv')
    const res = await transitionReq(client, 7, 'CANCELLED', 'Bệnh nhân đổi lịch khám')
    expect(res.study.status).toBe('CANCELLED')
    expect(res.history_entry.transition_code).toBe('T10')
    expect(res.history_entry.reason).toBe('Bệnh nhân đổi lịch khám')
  })

  it('T10: ca đã có ảnh trả 422 CANNOT_CANCEL_STUDY_WITH_IMAGE', async () => {
    await loginAs(client, 'ktv')
    // Ca #6 đang UNREAD nên dựng một ca SCHEDULED có UID trước: KTV điền UID cho ca #8.
    await client.request({ method: 'PATCH', path: '/studies/8', body: { study_instance_uid: '1.2.3.999' } })
    await expectApiError(transitionReq(client, 8, 'CANCELLED', 'Thử hủy'), 422, 'CANNOT_CANCEL_STUDY_WITH_IMAGE')
  })

  it('nhánh ngoại lệ thiếu lý do (hoặc chỉ khoảng trắng) trả 422 TRANSITION_REASON_REQUIRED', async () => {
    await loginAs(client, 'ktv')
    await expectApiError(transitionReq(client, 7, 'CANCELLED', '   '), 422, 'TRANSITION_REASON_REQUIRED')
  })

  it('chuyển không có trong state machine trả 409 INVALID_TRANSITION', async () => {
    await loginAs(client, 'bscdha')
    await expectApiError(transitionReq(client, 5, 'APPROVED'), 409, 'INVALID_TRANSITION')
  })

  it('sai vai trò trả 403 FORBIDDEN (CLINICIAN mở đọc, BS CĐHA làm T2)', async () => {
    await loginAs(client, 'bslamsang')
    await expectApiError(transitionReq(client, 5, 'READING'), 403, 'FORBIDDEN')

    // Vai trò được kiểm trước điều kiện UID, giống backend.
    await loginAs(client, 'bscdha')
    await expectApiError(transitionReq(client, 7, 'UNREAD'), 403, 'FORBIDDEN')
  })

  it('T2 chưa có UID trả 422 STUDY_NO_DICOM_IMAGE', async () => {
    await loginAs(client, 'ktv')
    await expectApiError(transitionReq(client, 7, 'UNREAD'), 422, 'STUDY_NO_DICOM_IMAGE')
  })

  it('T2 đặt completed_at (kết thúc chụp, openapi Study.completed_at)', async () => {
    await loginAs(client, 'ktv')
    await client.request({ method: 'PATCH', path: '/studies/8', body: { study_instance_uid: '1.2.3.997' } })
    const res = await transitionReq(client, 8, 'UNREAD')
    expect(res.study.status).toBe('UNREAD')
    expect(res.study.completed_at).not.toBeNull()
  })

  it('T3 không đặt started_at (mở đọc không phải bắt đầu chụp)', async () => {
    const study = mockDbForTests.studies.find(s => s.id === 5)!
    study.started_at = null
    await loginAs(client, 'bscdha')
    const t3 = await transitionReq(client, 5, 'READING')
    expect(t3.study.started_at).toBeNull()
  })

  it('T3 tạo DRAFT v1 và giữ khóa; T4 bỏ dở bắt buộc lý do và nhả khóa', async () => {
    await loginAs(client, 'bscdha')
    const t3 = await transitionReq(client, 5, 'READING')
    expect(t3.study.status).toBe('READING')
    expect(t3.study.reading_user?.id).toBe(4)
    expect(t3.report?.status).toBe('DRAFT')
    expect(t3.report?.version).toBe(1)

    await expectApiError(transitionReq(client, 5, 'UNREAD'), 422, 'TRANSITION_REASON_REQUIRED')
    const t4 = await transitionReq(client, 5, 'UNREAD', 'Bàn giao ca trực')
    expect(t4.study.status).toBe('UNREAD')
    expect(t4.study.reading_user).toBeNull()
  })

  it('T3 khi ca đang bị BS khác giữ trả 409 STUDY_LOCKED_BY_ANOTHER', async () => {
    await loginAs(client, 'bscdha')
    await transitionReq(client, 5, 'READING')
    // Dữ liệu lệch: ca về UNREAD nhưng vẫn còn reading_user của BS khác — T3 phải từ chối.
    const study = mockDbForTests.studies.find(s => s.id === 5)!
    study.status = 'UNREAD'
    await loginAs(client, 'bscdha2')
    await expectApiError(transitionReq(client, 5, 'READING'), 409, 'STUDY_LOCKED_BY_ANOTHER')
  })

  it('T4 / T5 / lưu nháp bởi BS không giữ ca trả 403 REPORT_NOT_HOLDER', async () => {
    await loginAs(client, 'bscdha2')
    await expectApiError(transitionReq(client, 4, 'UNREAD', 'Thử bỏ dở'), 403, 'REPORT_NOT_HOLDER')
    await expectApiError(transitionReq(client, 4, 'READ'), 403, 'REPORT_NOT_HOLDER')
    await expectApiError(
      client.request({ method: 'PUT', path: '/studies/4/reports/current', body: FULL_REPORT }),
      403, 'REPORT_NOT_HOLDER')
  })

  it('T5 thiếu kết luận trả 422 REPORT_INCOMPLETE; lưu đủ rồi chốt thì báo cáo thành FINAL', async () => {
    await loginAs(client, 'bscdha')
    await expectApiError(transitionReq(client, 4, 'READ'), 422, 'REPORT_INCOMPLETE')

    await client.request({ method: 'PUT', path: '/studies/4/reports/current', body: FULL_REPORT })
    const t5 = await transitionReq(client, 4, 'READ')
    expect(t5.study.status).toBe('READ')
    expect(t5.report?.status).toBe('FINAL')
  })

  it('lưu nháp khi ca không ở READING trả 409 STUDY_NOT_READING', async () => {
    await loginAs(client, 'bscdha')
    await client.request({ method: 'PUT', path: '/studies/4/reports/current', body: FULL_REPORT })
    await transitionReq(client, 4, 'READ')
    // Ca #4 giờ READ — vẫn là người giữ ca nhưng không còn sửa được.
    await expectApiError(
      client.request({ method: 'PUT', path: '/studies/4/reports/current', body: FULL_REPORT }),
      409, 'STUDY_NOT_READING')
  })

  it('T6 → T7: duyệt giữ nguyên completed_at và chuyển báo cáo sang APPROVED', async () => {
    await loginAs(client, 'bsduyet')
    const t6 = await transitionReq(client, 2, 'APPROVING')
    expect(t6.study.approving_user?.id).toBe(5)
    const completedBefore = t6.study.completed_at

    const t7 = await transitionReq(client, 2, 'APPROVED')
    expect(t7.study.status).toBe('APPROVED')
    expect(t7.study.completed_at).toBe(completedBefore)
    expect(t7.report?.status).toBe('APPROVED')
    expect(t7.report?.approved_by?.id).toBe(5)
  })

  it('T7 / T8 bởi BS duyệt khác người đang mở duyệt trả 403 NOT_APPROVING_HOLDER', async () => {
    await loginAs(client, 'bsduyet2')
    await expectApiError(transitionReq(client, 3, 'APPROVED'), 403, 'NOT_APPROVING_HOLDER')
    await expectApiError(transitionReq(client, 3, 'READING', 'Trả lại hộ'), 403, 'NOT_APPROVING_HOLDER')
  })

  it('T7 bởi ADMIN trả 403 ADMIN_CANNOT_APPROVE', async () => {
    await loginAs(client, 'admin')
    await expectApiError(transitionReq(client, 3, 'APPROVED'), 403, 'ADMIN_CANNOT_APPROVE')
  })

  it('T7 khi ca không có báo cáo (dữ liệu lệch) trả 422 REPORT_INCOMPLETE', async () => {
    const idx = mockDbForTests.reports.findIndex(r => r.study_id === 3)
    mockDbForTests.reports.splice(idx, 1)
    await loginAs(client, 'bsduyet')
    await expectApiError(transitionReq(client, 3, 'APPROVED'), 422, 'REPORT_INCOMPLETE')
  })

  it('T8 bởi người đang duyệt: báo cáo RETURNED; T4 rồi T3 lại vẫn giữ RETURNED', async () => {
    await loginAs(client, 'bsduyet')
    const t8 = await transitionReq(client, 3, 'READING', 'Cần bổ sung mô tả xoang')
    expect(t8.study.status).toBe('READING')
    expect(t8.study.approving_user).toBeNull()
    expect(t8.study.reading_user?.id).toBe(4)
    expect(t8.report?.status).toBe('RETURNED')

    await loginAs(client, 'bscdha')
    await transitionReq(client, 3, 'UNREAD', 'Tạm dừng')
    const t3 = await transitionReq(client, 3, 'READING')
    expect(t3.report?.status).toBe('RETURNED')
    expect(t3.report?.version).toBe(t8.report?.version)
  })

  it('T9: mở lại ca đã duyệt giữ completed_at và tạo DRAFT version + 1 chép nội dung', async () => {
    await loginAs(client, 'bsduyet')
    await transitionReq(client, 2, 'APPROVING')
    const t7 = await transitionReq(client, 2, 'APPROVED')

    await expectApiError(transitionReq(client, 2, 'READING'), 422, 'TRANSITION_REASON_REQUIRED')
    const t9 = await transitionReq(client, 2, 'READING', 'Cần bổ sung hội chẩn')
    expect(t9.study.status).toBe('READING')
    expect(t9.study.completed_at).toBe(t7.study.completed_at)
    expect(t9.report?.status).toBe('DRAFT')
    expect(t9.report?.version).toBe(t7.report!.version + 1)
    expect(t9.report?.conclusion).toBe(t7.report?.conclusion)
    // Tác giả bản mới là người đọc cũ, không phải người mở lại.
    expect(t9.report?.created_by?.id).toBe(4)
  })
})

describe('mock: PATCH khớp luật định danh của backend', () => {
  let client: Client

  beforeEach(() => {
    resetMockState()
    client = createMockClient()
  })

  it('CLINICIAN gửi trường định danh bị 403, chỉ gửi SĐT thì được', async () => {
    await loginAs(client, 'bslamsang')
    await expectApiError(
      client.request({ method: 'PATCH', path: '/patients/1', body: { full_name: 'Tên mới', phone: '0900000000' } }),
      403, 'FORBIDDEN')
    const ok = await client.request<{ phone: string }>({
      method: 'PATCH', path: '/patients/1', body: { phone: '0900000000' },
    })
    expect(ok.phone).toBe('0900000000')
  })

  it('CLINICIAN đặt study_instance_uid bị 403, KTV thì được', async () => {
    await loginAs(client, 'bslamsang')
    await expectApiError(
      client.request({ method: 'PATCH', path: '/studies/8', body: { study_instance_uid: '1.2.3.4' } }),
      403, 'FORBIDDEN')
    await loginAs(client, 'ktv')
    const ok = await client.request<{ study_instance_uid: string }>({
      method: 'PATCH', path: '/studies/8', body: { study_instance_uid: '1.2.3.4' },
    })
    expect(ok.study_instance_uid).toBe('1.2.3.4')
  })

  it('chưa đăng nhập trả 401 UNAUTHORIZED như backend', async () => {
    await expectApiError(client.request({ method: 'GET', path: '/studies' }), 401, 'UNAUTHORIZED')
  })
})

/**
 * Mã bệnh nhân do hệ thống cấp, không gõ tay (`rule.PatientCodeGenerator` của backend):
 * "BN" + YYMMDD + 3 chữ số tăng dần trong ngày. Mock phải cấp giống backend, nếu không thì giao diện
 * chạy được ở chế độ `mock` mà hỏng khi nối thật.
 */
describe('mock: POST /patients tự cấp mã theo thứ tự trong ngày', () => {
  let client: Client

  const expectedPrefix = () => {
    const d = new Date()
    const pad = (n: number) => String(n).padStart(2, '0')
    return `BN${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
  }

  beforeEach(() => {
    resetMockState()
    client = createMockClient()
  })

  it('không gửi patient_code vẫn tạo được, mã tăng dần trong ngày', async () => {
    await loginAs(client, 'ktv')
    const body = {
      full_name: 'Nguyễn Văn Test', dob_precision: 'DAY', gender: 'M', phone: '0912345678', social_insurance_no: 'BHXHTEST001',
    }
    const first = await client.request<{ patient_code: string; phone: string }>({
      method: 'POST', path: '/patients', body,
    })
    const second = await client.request<{ patient_code: string }>({
      method: 'POST', path: '/patients',
      body: { ...body, full_name: 'Trần Thị Test', gender: 'F', social_insurance_no: 'BHXHTEST002' },
    })

    expect(first.patient_code).toBe(`${expectedPrefix()}001`)
    expect(second.patient_code).toBe(`${expectedPrefix()}002`)
    expect(first.phone).toBe('0912345678')
  })

  it('vẫn nhận patient_code gửi kèm (hồ sơ đã có mã từ HIS) và vẫn chặn trùng mã', async () => {
    await loginAs(client, 'ktv')
    const body = {
      patient_code: 'BN9999001', full_name: 'Lê Văn Test', dob_precision: 'DAY', gender: 'M', social_insurance_no: 'BHXHTEST003',
    }
    const created = await client.request<{ patient_code: string }>({ method: 'POST', path: '/patients', body })
    expect(created.patient_code).toBe('BN9999001')
    // Khác BHXH để chắc chắn lỗi là do trùng mã bệnh nhân, không phải trùng BHXH.
    await expectApiError(
      client.request({ method: 'POST', path: '/patients', body: { ...body, social_insurance_no: 'BHXHTEST004' } }),
      409, 'PATIENT_DUPLICATE_CODE')
  })

  it('thiếu họ tên vẫn là 400 VALIDATION_ERROR', async () => {
    await loginAs(client, 'ktv')
    await expectApiError(
      client.request({
        method: 'POST', path: '/patients', body: { dob_precision: 'DAY', gender: 'M', social_insurance_no: 'BHXHTEST005' },
      }),
      400, 'VALIDATION_ERROR')
  })
})

/**
 * Luật hồ sơ bệnh nhân (quyết định của nhóm, 2026-12-23), khớp `rule.PatientIdentityRule` backend:
 * giới tính chỉ Nam (M) / Nữ (F); Mã BHXH bắt buộc khi tạo và không được xóa trắng khi sửa.
 */
describe('mock: POST/PATCH /patients — giới tính chỉ M/F, Mã BHXH bắt buộc', () => {
  let client: Client
  const valid = (over: Record<string, unknown> = {}) => ({
    full_name: 'Phạm Văn Luật', dob_precision: 'DAY', date_of_birth: '1985-05-05', gender: 'M',
    social_insurance_no: 'BHXHRULE001', ...over,
  })

  beforeEach(async () => {
    resetMockState()
    client = createMockClient()
    await loginAs(client, 'ktv')
  })

  it.each(['O', 'U', 'X', ''])('POST giới tính %j thì 400 VALIDATION_ERROR, không tạo hồ sơ', async gender => {
    const before = await client.request<{ total: number }>({ method: 'GET', path: '/patients', query: {} })
    await expectApiError(
      client.request({ method: 'POST', path: '/patients', body: valid({ gender }) }), 400, 'VALIDATION_ERROR')
    const after = await client.request<{ total: number }>({ method: 'GET', path: '/patients', query: {} })
    expect(after.total).toBe(before.total)
  })

  it('POST giới tính O báo đúng thông điệp chỉ nhận Nam/Nữ', async () => {
    await expect(client.request({ method: 'POST', path: '/patients', body: valid({ gender: 'O' }) }))
      .rejects.toMatchObject({ status: 400, message: 'Giới tính chỉ nhận Nam (M) hoặc Nữ (F).' })
  })

  it('POST giới tính M và F đều tạo được', async () => {
    const m = await client.request<{ gender: string }>({ method: 'POST', path: '/patients', body: valid() })
    const f = await client.request<{ gender: string }>({
      method: 'POST', path: '/patients', body: valid({ full_name: 'Phạm Thị Luật', gender: 'F', social_insurance_no: 'BHXHRULE002' }),
    })
    expect([m.gender, f.gender]).toEqual(['M', 'F'])
  })

  it.each([
    ['thiếu hẳn', undefined],
    ['null', null],
    ['chuỗi rỗng', ''],
    ['toàn khoảng trắng', '   '],
  ])('POST Mã BHXH %s thì 400 VALIDATION_ERROR', async (_label, value) => {
    const body: Record<string, unknown> = valid({ social_insurance_no: value })
    if (value === undefined) delete body.social_insurance_no
    const err = await client.request({ method: 'POST', path: '/patients', body }).catch(e => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' })
    expect((err as ApiError).details.map(d => d.field)).toContain('social_insurance_no')
  })

  it('PATCH giới tính O/U thì 400; đổi giữa M và F thì được', async () => {
    const p = await client.request<{ id: number }>({ method: 'POST', path: '/patients', body: valid() })
    for (const gender of ['O', 'U']) {
      await expectApiError(
        client.request({ method: 'PATCH', path: `/patients/${p.id}`, body: { gender } }), 400, 'VALIDATION_ERROR')
    }
    const ok = await client.request<{ gender: string }>({ method: 'PATCH', path: `/patients/${p.id}`, body: { gender: 'F' } })
    expect(ok.gender).toBe('F')
  })

  it('PATCH xóa trắng Mã BHXH thì 400 và hồ sơ giữ nguyên mã cũ', async () => {
    const p = await client.request<{ id: number }>({ method: 'POST', path: '/patients', body: valid() })
    for (const blank of ['', '   ']) {
      await expectApiError(
        client.request({ method: 'PATCH', path: `/patients/${p.id}`, body: { social_insurance_no: blank } }),
        400, 'VALIDATION_ERROR')
    }
    const again = await client.request<{ social_insurance_no: string }>({ method: 'GET', path: `/patients/${p.id}` })
    expect(again.social_insurance_no).toBe('BHXHRULE001')
  })
})

/**
 * Trùng số điện thoại (khớp `PatientDuplicateSupport` + `GET /patients?phone=` của backend): chỉ trùng số
 * thì cho qua và chỉ cảnh báo mềm ở UI; trùng cả số, họ tên và ngày sinh thì 409
 * `PATIENT_SUSPECTED_DUPLICATE_PHONE`. Backend có bộ test tương ứng ở `PatientControllerTest`.
 */
describe('mock: trùng số điện thoại khớp backend', () => {
  let client: Client
  let bhxhSeq = 0

  const person = (over: Record<string, unknown> = {}) => ({
    full_name: 'Nguyễn Văn Trùng', date_of_birth: '1980-01-01', dob_precision: 'DAY', gender: 'M',
    phone: '0912 345 678',
    // Mã BHXH bắt buộc (2026-12-23); mỗi hồ sơ một mã riêng để không vướng 409 trùng BHXH.
    social_insurance_no: `BHXHDUP${String(++bhxhSeq).padStart(3, '0')}`, ...over,
  })

  beforeEach(async () => {
    resetMockState()
    client = createMockClient()
    await loginAs(client, 'ktv')
  })

  it('GET /patients?phone= khớp nguyên số qua các định dạng, số không hợp lệ thì trả rỗng', async () => {
    const created = await client.request<{ id: number }>({ method: 'POST', path: '/patients', body: person() })
    await client.request({ method: 'POST', path: '/patients', body: person({ full_name: 'Người Khác', phone: '0912345679' }) })

    const hit = await client.request<{ total: number; items: { id: number }[] }>({
      method: 'GET', path: '/patients', query: { phone: '+84912345678' },
    })
    expect(hit.items.map(p => p.id)).toEqual([created.id])

    const invalid = await client.request<{ total: number }>({ method: 'GET', path: '/patients', query: { phone: '123' } })
    expect(invalid.total).toBe(0)
  })

  it('chỉ trùng số điện thoại (khác họ tên hoặc ngày sinh) vẫn tạo được', async () => {
    const post = (body: ReturnType<typeof person>) =>
      client.request<{ patient_code: string }>({ method: 'POST', path: '/patients', body })
    const created = [
      await post(person()),
      await post(person({ full_name: 'Nguyễn Văn Con', date_of_birth: '2010-03-03' })),
      await post(person({ date_of_birth: '1999-09-09' })),
    ]
    // Cả ba đều được tạo thành hồ sơ riêng, mỗi hồ sơ một mã.
    expect(new Set(created.map(c => c.patient_code)).size).toBe(3)
  })

  it('trùng cả số điện thoại, họ tên (không dấu, khác hoa thường) và ngày sinh thì 409', async () => {
    await client.request({ method: 'POST', path: '/patients', body: person() })
    await expectApiError(
      client.request({ method: 'POST', path: '/patients', body: person({ full_name: 'NGUYEN VAN TRUNG', phone: '+84912345678' }) }),
      409, 'PATIENT_SUSPECTED_DUPLICATE_PHONE')
  })

  it('PATCH: đổi số thành bộ ba trùng người khác thì 409; sửa địa chỉ hồ sơ đã trùng từ trước thì không', async () => {
    await client.request({ method: 'POST', path: '/patients', body: person() })
    const other = await client.request<{ id: number }>({
      method: 'POST', path: '/patients', body: person({ phone: '0988888888' }),
    })
    await expectApiError(
      client.request({ method: 'PATCH', path: `/patients/${other.id}`, body: { phone: '0912345678' } }),
      409, 'PATIENT_SUSPECTED_DUPLICATE_PHONE')

    // Chỉ sửa địa chỉ, không đụng ba trường (số điện thoại, họ tên, ngày sinh) → không bị chặn.
    const dup = await client.request<{ id: number }>({
      method: 'POST', path: '/patients', body: person({ phone: '0977777777', date_of_birth: '1980-01-01', full_name: 'Bản Sao' }),
    })
    const ok = await client.request<{ address: string }>({
      method: 'PATCH', path: `/patients/${dup.id}`, body: { address: 'Địa chỉ giả mới' },
    })
    expect(ok.address).toBe('Địa chỉ giả mới')
  })
})

/**
 * Mock buồng / giường khớp backend (`doc/17-quan-ly-buong-giuong.md`): cùng mã lỗi, cùng thứ tự kiểm
 * với `BedAssignmentServiceImpl` — khi mock lệch backend thì giao diện chạy được ở mock nhưng hỏng khi
 * nối thật. Backend có bộ test tương ứng ở `BedControllerTest` và `ImagingOrderBedLocationTest`.
 */
describe('mock: buồng / giường khớp backend', () => {
  let client: Client

  type RoomRow = { id: number; code: string; floor_no: number; department_id: number; is_full: boolean }
  type BedRow = { id: number; room_id: number; code: string; bed_no: number; is_occupied: boolean }

  beforeEach(() => {
    resetMockState()
    client = createMockClient()
  })

  const rooms = (query: Record<string, string | number | boolean> = {}) =>
    client.request<RoomRow[]>({ method: 'GET', path: '/rooms', query })

  async function bedsOf(roomCode: string, availableOnly = false) {
    const room = (await rooms()).find(r => r.code === roomCode)!
    return client.request<BedRow[]>({
      method: 'GET', path: `/rooms/${room.id}/beds`, query: availableOnly ? { available_only: true } : {},
    })
  }

  async function bedId(code: string) {
    return (await bedsOf(code.split('.')[0])).find(b => b.code === code)!.id
  }

  const assign = async (code: string, patientId: number) =>
    client.request<{ bed_code: string; room_code: string; released_at: string | null }>({
      method: 'POST', path: `/beds/${await bedId(code)}/assignments`, body: { patient_id: patientId },
    })

  const release = async (code: string) =>
    client.request<{ released_at: string | null }>({ method: 'POST', path: `/beds/${await bedId(code)}/release` })

  const order = (
    over: Record<string, unknown>,
  ) => client.request<{ id: number; room: string | null; bed: string | null }>({
    method: 'POST',
    path: '/imaging-orders',
    body: {
      patient_id: 1,
      ordering_department_id: 7,
      ordering_doctor_name: 'BS. Lâm Sàng (demo)',
      patient_class: 'INPATIENT',
      studies: [{ service_item_id: 1, scheduled_at: '2026-12-10T08:00:00' }],
      ...over,
    },
  })

  it('seed khớp V12: 10 buồng theo tầng, mỗi buồng 4 giường, hai ca nội trú cũ đã đổi mã theo quy tắc mới', async () => {
    await loginAs(client, 'bslamsang')
    const all = await rooms()
    expect(all.map(r => r.code)).toEqual(['101', '102', '103', '201', '202', '203', '204', '301', '302', '303'])
    expect(all.every(r => !r.is_full)).toBe(true)
    expect((await rooms({ department_id: 7 })).map(r => r.code)).toEqual(['201', '202', '203', '204'])

    const beds = await bedsOf('201')
    expect(beds.map(b => b.code)).toEqual(['201.1', '201.2', '201.3', '201.4'])
    expect(beds.find(b => b.code === '201.3')!.is_occupied).toBe(true)
    expect((await bedsOf('202')).find(b => b.code === '202.1')!.is_occupied).toBe(true)
    expect((await bedsOf('201', true)).map(b => b.code)).toEqual(['201.1', '201.2', '201.4'])

    // Chỉ định 2 và 3 (hai ca nội trú V7) đã đổi từ 'P101'/'3' và 'P102'/'1' sang mã theo quy tắc mới.
    const orders = await client.request<{ items: { id: number; room: string | null; bed: string | null }[] }>({
      method: 'GET', path: '/imaging-orders',
    })
    const byId = (id: number) => orders.items.find(o => o.id === id)!
    expect([byId(2).room, byId(2).bed]).toEqual(['201', '201.3'])
    expect([byId(3).room, byId(3).bed]).toEqual(['202', '202.1'])
  })

  it('GET /rooms/{id}/beds trả 404 ROOM_NOT_FOUND khi buồng không tồn tại', async () => {
    await loginAs(client, 'bslamsang')
    await expectApiError(client.request({ method: 'GET', path: '/rooms/999/beds' }), 404, 'ROOM_NOT_FOUND')
  })

  it('tạo chỉ định nội trú chọn giường hợp lệ thì giường có người', async () => {
    await loginAs(client, 'bslamsang')
    const created = await order({ room: ' 201 ', bed: '201.1' })
    expect([created.room, created.bed]).toEqual(['201', '201.1'])
    expect((await bedsOf('201')).find(b => b.code === '201.1')!.is_occupied).toBe(true)
  })

  it('nội trú không chọn giường vẫn tạo được; chuỗi rỗng coi như không chọn', async () => {
    await loginAs(client, 'bslamsang')
    expect((await order({})).room).toBeNull()
    expect((await order({ patient_id: 4, patient_class: 'OUTPATIENT', room: '', bed: '  ' })).bed).toBeNull()
  })

  it('luật kiểm: ngoại trú, thiếu một nửa, sai quy tắc, ngoài danh mục, khác khoa, giường có người', async () => {
    await loginAs(client, 'bslamsang')
    await expectApiError(order({ patient_class: 'OUTPATIENT', room: '201', bed: '201.1' }), 422, 'ORDER_LOCATION_ONLY_INPATIENT')
    await expectApiError(order({ room: '201' }), 422, 'ORDER_LOCATION_INCOMPLETE')
    await expectApiError(order({ bed: '201.1' }), 422, 'ORDER_LOCATION_INCOMPLETE')
    await expectApiError(order({ room: 'P101', bed: '3' }), 422, 'ROOM_CODE_INVALID')
    await expectApiError(order({ room: '201', bed: '3' }), 422, 'BED_CODE_INVALID')
    await expectApiError(order({ room: '201', bed: '202.1' }), 422, 'BED_NOT_IN_ROOM')
    await expectApiError(order({ room: '299', bed: '299.1' }), 422, 'ROOM_NOT_FOUND')
    await expectApiError(order({ room: '201', bed: '201.9' }), 422, 'BED_NOT_FOUND')
    await expectApiError(order({ room: '301', bed: '301.1' }), 422, 'ROOM_NOT_IN_DEPARTMENT')
    await expectApiError(order({ room: '201', bed: '201.3' }), 409, 'BED_OCCUPIED')
  })

  it('KTV không được chọn giường (403) nhưng tạo chỉ định không giường vẫn được', async () => {
    await loginAs(client, 'ktv')
    await expectApiError(order({ room: '201', bed: '201.1' }), 403, 'FORBIDDEN')
    expect((await order({})).room).toBeNull()
  })

  it('lấp đầy buồng thì is_full bật và buồng biến khỏi available_only; trả giường thì hết đầy', async () => {
    await loginAs(client, 'bslamsang')
    const patients = [1, 4, 5, 6]
    const targets = ['203.1', '203.2', '203.3', '203.4']
    for (let i = 0; i < 4; i++) await assign(targets[i], patients[i])

    expect((await rooms()).find(r => r.code === '203')!.is_full).toBe(true)
    expect((await rooms({ department_id: 7, available_only: true })).map(r => r.code)).toEqual(['201', '202', '204'])

    await release('203.2')
    expect((await rooms()).find(r => r.code === '203')!.is_full).toBe(false)
    expect((await rooms({ available_only: true })).map(r => r.code)).toContain('203')
  })

  it('chuyển giường: giường cũ trống, buồng cũ hết đầy, giường đang có người khác trả 409', async () => {
    await loginAs(client, 'bslamsang')
    await assign('203.1', 1)
    await assign('203.2', 4)
    await assign('203.3', 5)
    await assign('203.4', 6)
    expect((await rooms()).find(r => r.code === '203')!.is_full).toBe(true)

    // Bệnh nhân 2 đang ở 201.3 sang 204.1: 201.3 trống ra.
    const moved = await assign('204.1', 2)
    expect([moved.bed_code, moved.room_code]).toEqual(['204.1', '204'])
    expect((await bedsOf('201')).find(b => b.code === '201.3')!.is_occupied).toBe(false)

    await expectApiError(assign('203.1', 2), 409, 'BED_OCCUPIED')
    expect((await bedsOf('204')).find(b => b.code === '204.1')!.is_occupied).toBe(true)
  })

  it('xếp lại đúng giường đang nằm là idempotent; trả giường trống trả 409 BED_NOT_OCCUPIED', async () => {
    await loginAs(client, 'bslamsang')
    const first = await assign('201.3', 2)
    expect(first.released_at).toBeNull()
    await expectApiError(release('201.1'), 409, 'BED_NOT_OCCUPIED')
    expect((await release('201.3')).released_at).not.toBeNull()
  })

  it('chỉ ADMIN và CLINICIAN được xếp / trả giường', async () => {
    await loginAs(client, 'ktv')
    await expectApiError(assign('201.1', 1), 403, 'FORBIDDEN')
    await expectApiError(release('201.3'), 403, 'FORBIDDEN')
    await loginAs(client, 'bscdha')
    await expectApiError(assign('201.1', 1), 403, 'FORBIDDEN')
    await loginAs(client, 'admin')
    await assign('201.1', 1)
  })

  it('PATCH chỉ định: gửi giường mới là chuyển giường; chỉ gửi buồng thì 422', async () => {
    await loginAs(client, 'bslamsang')
    const patch = (body: Record<string, unknown>) => client.request<{ room: string; bed: string }>({
      method: 'PATCH', path: '/imaging-orders/2', body,
    })

    const moved = await patch({ bed: '201.4' })
    expect([moved.room, moved.bed]).toEqual(['201', '201.4'])
    const beds = await bedsOf('201')
    expect(beds.find(b => b.code === '201.3')!.is_occupied).toBe(false)
    expect(beds.find(b => b.code === '201.4')!.is_occupied).toBe(true)

    await expectApiError(patch({ room: '202' }), 422, 'ORDER_LOCATION_INCOMPLETE')
    await expectApiError(patch({ bed: '202.1' }), 422, 'BED_NOT_IN_ROOM')
    // Giường 202.1 đang có bệnh nhân 3: đổi buồng + giường sang đó bị 409.
    await expectApiError(patch({ room: '202', bed: '202.1' }), 409, 'BED_OCCUPIED')
    expect((await patch({ room: '202', bed: '202.2' })).bed).toBe('202.2')
  })

  it('PATCH chuyển sang ngoại trú tự trả giường, xóa buồng/giường, buồng hết đầy', async () => {
    await loginAs(client, 'bslamsang')
    const patch = (id: number, body: Record<string, unknown>) =>
      client.request<{ patient_class: string; room: string | null; bed: string | null }>({
        method: 'PATCH', path: `/imaging-orders/${id}`, body,
      })

    const res = await patch(2, { patient_class: 'OUTPATIENT' })
    expect([res.patient_class, res.room, res.bed]).toEqual(['OUTPATIENT', null, null])
    expect((await bedsOf('201')).find(b => b.code === '201.3')!.is_occupied).toBe(false)
    // Giường 202.1 của chỉ định 3 không bị đụng tới.
    expect((await bedsOf('202')).find(b => b.code === '202.1')!.is_occupied).toBe(true)
  })

  it('KTV chuyển sang ngoại trú vẫn trả giường (hệ quả giữ dữ liệu nhất quán, không cần bed.assign)', async () => {
    await loginAs(client, 'ktv')
    await client.request({ method: 'PATCH', path: '/imaging-orders/3', body: { patient_class: 'OUTPATIENT' } })
    await loginAs(client, 'bslamsang')
    expect((await bedsOf('202')).find(b => b.code === '202.1')!.is_occupied).toBe(false)
  })

  it('PATCH gán giường cho chỉ định ngoại trú trả 422; đổi sang nội trú cùng lúc thì được', async () => {
    await loginAs(client, 'bslamsang')
    const patch = (body: Record<string, unknown>) => client.request({ method: 'PATCH', path: '/imaging-orders/4', body })
    await expectApiError(patch({ room: '301', bed: '301.1' }), 422, 'ORDER_LOCATION_ONLY_INPATIENT')
    await patch({ patient_class: 'INPATIENT', room: '301', bed: '301.1' })
    expect((await bedsOf('301')).find(b => b.code === '301.1')!.is_occupied).toBe(true)
  })
})
