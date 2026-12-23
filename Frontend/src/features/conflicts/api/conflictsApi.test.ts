import { beforeEach, describe, expect, it } from 'vitest'
import { ApiError } from '@/shared/api/http'
import { toIdentityConflict } from '@/shared/api/mappers'
import { createMockClient, mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { IdentityConflictDto, PageDto } from '@/shared/api/dto'
import { api as sharedApi } from '@/shared/api/client'
import {
  toConflictQuery, DEFAULT_CONFLICT_FILTERS, fetchConflict, fetchConflicts, resolveConflict,
} from './conflictsApi'

/* ------------------------------------------------------------------------------------------
 * Màn "Danh sách lệch dữ liệu" (`conflict.resolve`).
 *
 * Mock server phải khớp `service/impl/IdentityConflictServiceImpl` của backend: vai trò được gọi,
 * mã lỗi, HTTP status, và việc `TAKE_HIS`/`MANUAL_EDIT` **đổi thật** hồ sơ `patient`.
 *
 * Seed (`shared/api/mock/seed.ts`, chép V13 mục 7): #1 `date_of_birth` 1958↔1952 của bệnh nhân 2
 * (chưa gắn chỉ định), #2 `full_name` của bệnh nhân 3, #3 `gender` M↔F của bệnh nhân 7.
 * ---------------------------------------------------------------------------------------- */

type Client = ReturnType<typeof createMockClient>

async function loginAs(client: Client, username: string) {
  await client.request({ method: 'POST', path: '/auth/login', body: { username, password: DEMO_PASSWORD } })
}

async function expectApiError(promise: Promise<unknown>, status: number, code: string) {
  const err = await promise.then(() => null, (e: unknown) => e)
  expect(err).toBeInstanceOf(ApiError)
  expect((err as ApiError).status).toBe(status)
  expect((err as ApiError).code).toBe(code)
}

const resolveReq = (client: Client, id: number, body: Record<string, unknown>) =>
  client.request<IdentityConflictDto>({ method: 'POST', path: `/identity-conflicts/${id}/resolution`, body })

const listReq = (client: Client, query?: Record<string, string | number>) =>
  client.request<PageDto<IdentityConflictDto>>({ method: 'GET', path: '/identity-conflicts', query })

describe('tầng api: đổi bộ lọc sang query của openapi', () => {
  it('bỏ trường rỗng, giữ đúng tên tham số snake_case', () => {
    expect(toConflictQuery(DEFAULT_CONFLICT_FILTERS)).toEqual({
      resolution: 'PENDING',
      source: undefined,
      field_name: undefined,
      page: 1,
      page_size: 20,
      sort: undefined,
    })
    expect(toConflictQuery({
      ...DEFAULT_CONFLICT_FILTERS, resolution: '', source: 'HIS', fieldName: ' gender ', sort: 'detected_at:asc',
    })).toMatchObject({ resolution: undefined, source: 'HIS', field_name: 'gender', sort: 'detected_at:asc' })
  })

  it('mapper đọc được cả `resolved_by` dạng object và dạng phẳng `resolved_by_user_id`', () => {
    const nested = toIdentityConflict({
      id: 9, patient_id: 2, order_id: null, source: 'HIS', field_name: 'date_of_birth',
      ris_value: '1958', his_value: '1952', detected_at: '2026-10-31T03:00:00Z',
      resolution: 'KEEP_RIS', resolved_by: { id: 3, username: 'ktv', full_name: 'KTV. Kỹ Thuật' },
      resolved_at: '2026-12-08T02:00:00Z',
    })
    expect(nested.resolvedBy?.fullName).toBe('KTV. Kỹ Thuật')
    expect(nested.orderId).toBeNull()

    const flat = toIdentityConflict({
      id: 9, source: 'MANUAL', field_name: 'phone', detected_at: '2026-12-01T00:00:00Z',
      resolution: 'MANUAL_EDIT', resolved_by_user_id: 1,
    })
    expect(flat.resolvedBy?.id).toBe(1)
    expect(flat.patientId).toBeNull()
    expect(flat.risValue).toBeNull()
  })
})

describe('mock: GET /identity-conflicts khớp hợp đồng và quyền', () => {
  let client: Client

  beforeEach(() => {
    resetMockState()
    client = createMockClient()
  })

  it('chưa đăng nhập trả 401 như backend', async () => {
    await expectApiError(listReq(client), 401, 'UNAUTHORIZED')
  })

  it('vai trò không có conflict.resolve bị 403 (BS CĐHA)', async () => {
    await loginAs(client, 'bscdha')
    await expectApiError(listReq(client), 403, 'FORBIDDEN')
  })

  it('KTV và Admin đọc được, mặc định mới phát hiện trước', async () => {
    await loginAs(client, 'ktv')
    const page = await listReq(client)
    expect(page.total).toBe(3)
    expect(page.items.map(c => c.id)).toEqual([3, 2, 1])

    await loginAs(client, 'admin')
    const asc = await listReq(client, { sort: 'detected_at:asc' })
    expect(asc.items.map(c => c.id)).toEqual([1, 2, 3])
  })

  it('lọc theo trạng thái xử lý, nguồn và trường', async () => {
    await loginAs(client, 'ktv')
    expect((await listReq(client, { resolution: 'PENDING' })).total).toBe(3)
    expect((await listReq(client, { resolution: 'KEEP_RIS' })).total).toBe(0)
    expect((await listReq(client, { source: 'MANUAL' })).total).toBe(0)
    const byField = await listReq(client, { field_name: 'gender' })
    expect(byField.items.map(c => c.id)).toEqual([3])
    expect((await listReq(client, { patient_id: 2 })).items.map(c => c.id)).toEqual([1])
  })

  it('GET /identity-conflicts/{id} trả 404 khi không có', async () => {
    await loginAs(client, 'ktv')
    expect((await client.request<IdentityConflictDto>({ method: 'GET', path: '/identity-conflicts/2' })).field_name)
      .toBe('full_name')
    await expectApiError(
      client.request({ method: 'GET', path: '/identity-conflicts/999' }), 404, 'IDENTITY_CONFLICT_NOT_FOUND')
  })
})

describe('mock: POST /identity-conflicts/{id}/resolution khớp IdentityConflictServiceImpl', () => {
  let client: Client

  beforeEach(() => {
    resetMockState()
    client = createMockClient()
  })

  it('KEEP_RIS chỉ đánh dấu, không đổi hồ sơ bệnh nhân', async () => {
    await loginAs(client, 'ktv')
    const before = mockDbForTests.patients.find(p => p.id === 3)!.full_name
    const updated = await resolveReq(client, 2, { resolution: 'KEEP_RIS' })
    expect(updated.resolution).toBe('KEEP_RIS')
    expect(updated.resolved_by?.id).toBe(3)
    expect(updated.resolved_at).toBeTruthy()
    expect(mockDbForTests.patients.find(p => p.id === 3)!.full_name).toBe(before)
  })

  it('TAKE_HIS ghi giá trị HIS vào hồ sơ bệnh nhân', async () => {
    await loginAs(client, 'ktv')
    await resolveReq(client, 2, { resolution: 'TAKE_HIS' })
    expect(mockDbForTests.patients.find(p => p.id === 3)!.full_name).toBe('Trần Quốc Thanh')

    await resolveReq(client, 3, { resolution: 'TAKE_HIS' })
    expect(mockDbForTests.patients.find(p => p.id === 7)!.gender).toBe('F')
  })

  it('TAKE_HIS trên lệch ngày sinh suy đúng độ chính xác theo độ dài giá trị', async () => {
    await loginAs(client, 'admin')
    await resolveReq(client, 1, { resolution: 'TAKE_HIS' })
    const patient = mockDbForTests.patients.find(p => p.id === 2)!
    expect(patient.date_of_birth).toBe('1952-01-01')
    expect(patient.dob_precision).toBe('YEAR')
  })

  it('MANUAL_EDIT bắt buộc manual_value, và lưu giá trị nhập tay', async () => {
    await loginAs(client, 'ktv')
    await expectApiError(resolveReq(client, 1, { resolution: 'MANUAL_EDIT' }), 400, 'VALIDATION_ERROR')
    await expectApiError(
      resolveReq(client, 1, { resolution: 'MANUAL_EDIT', manual_value: '   ' }), 400, 'VALIDATION_ERROR')

    await resolveReq(client, 1, { resolution: 'MANUAL_EDIT', manual_value: '1958-03-15' })
    const patient = mockDbForTests.patients.find(p => p.id === 2)!
    expect(patient.date_of_birth).toBe('1958-03-15')
    expect(patient.dob_precision).toBe('DAY')
  })

  it('ngày sinh không parse được, ngày không tồn tại, hoặc ở tương lai đều là 422', async () => {
    await loginAs(client, 'ktv')
    for (const value of ['15/03/1958', '1958-02-30', '2099-01-01', '1800']) {
      await expectApiError(
        resolveReq(client, 1, { resolution: 'MANUAL_EDIT', manual_value: value }),
        422, 'IDENTITY_CONFLICT_VALUE_INVALID')
    }
    // Vẫn còn PENDING: mọi lần gửi trên đều bị chặn trước khi ghi.
    expect((await client.request<IdentityConflictDto>({ method: 'GET', path: '/identity-conflicts/1' })).resolution)
      .toBe('PENDING')
  })

  it('giới tính ngoài M/F là 422 (kể cả O/U — chỉ Nam/Nữ, 2026-12-23)', async () => {
    await loginAs(client, 'ktv')
    for (const value of ['Nam', 'O', 'U', 'o']) {
      await expectApiError(
        resolveReq(client, 3, { resolution: 'MANUAL_EDIT', manual_value: value }),
        422, 'IDENTITY_CONFLICT_VALUE_INVALID')
    }
    expect(mockDbForTests.patients.find(p => p.id === 7)!.gender).toBe('M')
    expect(mockDbForTests.conflicts.find(c => c.id === 3)!.resolution).toBe('PENDING')
  })

  it('TAKE_HIS khi bên HIS gửi giới tính O/U là 422, hồ sơ giữ nguyên', async () => {
    await loginAs(client, 'ktv')
    for (const his of ['O', 'U']) {
      mockDbForTests.conflicts.find(c => c.id === 3)!.his_value = his
      await expectApiError(resolveReq(client, 3, { resolution: 'TAKE_HIS' }), 422, 'IDENTITY_CONFLICT_VALUE_INVALID')
    }
    expect(mockDbForTests.patients.find(p => p.id === 7)!.gender).toBe('M')
    // Không áp được giá trị HIS thì vẫn giữ RIS được.
    expect((await resolveReq(client, 3, { resolution: 'KEEP_RIS' })).resolution).toBe('KEEP_RIS')
  })

  it('MANUAL_EDIT giới tính chữ thường m/f được chuẩn hóa thành M/F', async () => {
    await loginAs(client, 'ktv')
    await resolveReq(client, 3, { resolution: 'MANUAL_EDIT', manual_value: 'f' })
    expect(mockDbForTests.patients.find(p => p.id === 7)!.gender).toBe('F')
  })

  it('xử lý lại một dòng đã xử lý là 409', async () => {
    await loginAs(client, 'ktv')
    await resolveReq(client, 2, { resolution: 'KEEP_RIS' })
    await expectApiError(
      resolveReq(client, 2, { resolution: 'TAKE_HIS' }), 409, 'IDENTITY_CONFLICT_ALREADY_RESOLVED')
  })

  it('resolution = PENDING bị 400, vai trò thiếu quyền bị 403', async () => {
    await loginAs(client, 'ktv')
    await expectApiError(resolveReq(client, 2, { resolution: 'PENDING' }), 400, 'VALIDATION_ERROR')
    await loginAs(client, 'bslamsang')
    await expectApiError(resolveReq(client, 2, { resolution: 'KEEP_RIS' }), 403, 'FORBIDDEN')
  })

  it('dòng lệch chưa gắn bệnh nhân không áp được giá trị (422), vẫn KEEP_RIS được', async () => {
    await loginAs(client, 'ktv')
    mockDbForTests.conflicts.find(c => c.id === 1)!.patient_id = null
    await expectApiError(
      resolveReq(client, 1, { resolution: 'TAKE_HIS' }), 422, 'IDENTITY_CONFLICT_PATIENT_NOT_LINKED')
    expect((await resolveReq(client, 1, { resolution: 'KEEP_RIS' })).resolution).toBe('KEEP_RIS')
  })

  it('TAKE_HIS khi bên HIS không có giá trị là 422', async () => {
    await loginAs(client, 'ktv')
    mockDbForTests.conflicts.find(c => c.id === 2)!.his_value = null
    await expectApiError(
      resolveReq(client, 2, { resolution: 'TAKE_HIS' }), 422, 'IDENTITY_CONFLICT_VALUE_INVALID')
  })

  it('trường backend chưa áp tự động được là 422', async () => {
    await loginAs(client, 'ktv')
    mockDbForTests.conflicts.find(c => c.id === 2)!.field_name = 'visit_code'
    await expectApiError(
      resolveReq(client, 2, { resolution: 'TAKE_HIS' }), 422, 'IDENTITY_CONFLICT_FIELD_UNSUPPORTED')
  })

  it('áp mã bệnh nhân hoặc BHXH đã thuộc hồ sơ khác là 409', async () => {
    await loginAs(client, 'ktv')
    const other = mockDbForTests.patients.find(p => p.id === 1)!
    const conflict = mockDbForTests.conflicts.find(c => c.id === 2)!
    conflict.field_name = 'patient_code'
    conflict.his_value = other.patient_code
    await expectApiError(resolveReq(client, 2, { resolution: 'TAKE_HIS' }), 409, 'PATIENT_DUPLICATE_CODE')

    conflict.field_name = 'social_insurance_no'
    conflict.his_value = other.social_insurance_no
    await expectApiError(resolveReq(client, 2, { resolution: 'TAKE_HIS' }), 409, 'PATIENT_SUSPECTED_DUPLICATE')
  })
})

describe('mock: GET /patients/{id} cho dòng lệch chỉ có patient_id', () => {
  let client: Client

  beforeEach(() => {
    resetMockState()
    client = createMockClient()
  })

  it('trả hồ sơ kèm tuổi đã tính, 404 khi không có', async () => {
    await loginAs(client, 'ktv')
    const patient = await client.request<{ patient_code: string; age: number | null; age_approximate: boolean }>({
      method: 'GET', path: '/patients/2',
    })
    expect(patient.patient_code).toBe('BN2608473')
    // Bệnh nhân 2 chỉ có năm sinh (dob_precision YEAR) nên tuổi là xấp xỉ.
    expect(patient.age_approximate).toBe(true)
    await expectApiError(client.request({ method: 'GET', path: '/patients/9999' }), 404, 'PATIENT_NOT_FOUND')
  })
})

describe('tầng api qua client dùng chung: fetchConflicts / fetchConflict / resolveConflict', () => {
  beforeEach(async () => {
    resetMockState()
    await sharedApi.request({ method: 'POST', path: '/auth/login', body: { username: 'ktv', password: DEMO_PASSWORD } })
  })

  it('đọc danh sách và một dòng ở dạng kiểu miền, xử lý xong trả kết quả mới', async () => {
    const page = await fetchConflicts({ ...DEFAULT_CONFLICT_FILTERS, fieldName: ' gender ' })
    expect(page.total).toBe(1)
    expect(page.items[0]).toMatchObject({ id: 3, patientId: 7, orderId: 8, fieldName: 'gender', risValue: 'M', hisValue: 'F' })

    const one = await fetchConflict(2)
    expect(one).toMatchObject({ id: 2, fieldName: 'full_name', resolution: 'PENDING', resolvedBy: null })

    const done = await resolveConflict(2, { resolution: 'KEEP_RIS', manual_value: null, note: 'đã rà' })
    expect(done.resolution).toBe('KEEP_RIS')
    expect(done.resolvedBy?.fullName).toBe('KTV. Kỹ Thuật (demo)')
    expect(mockDbForTests.conflicts.find(c => c.id === 2)?.resolution).toBe('KEEP_RIS')
  })
})
