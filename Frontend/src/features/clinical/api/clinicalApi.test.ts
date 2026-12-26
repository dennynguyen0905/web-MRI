import { beforeEach, describe, expect, it } from 'vitest'
import { ApiError } from '@/shared/api/http'
import type { AuditLogDto, PageDto } from '@/shared/api/dto'
import { createMockClient, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import { toClinicalSnapshot } from '../lib/snapshotEdit'
import {
  fetchClinicalSnapshot, fetchSnapshotVersion, fetchSnapshotVersions, saveClinicalSnapshot,
} from './clinicalApi'
import * as http from '@/shared/api/client'

/* ------------------------------------------------------------------------------------------
 * Sửa thông tin lâm sàng + lịch sử phiên bản (V15). Mock server phải khớp `ClinicalSnapshotServiceImpl`:
 * ai được sửa (chỉ CLINICIAN, ca của mình — D34; ADMIN chỉ xem), 409 khi base_version lệch, 400 khi sai dữ liệu,
 * mỗi lần sửa ghi một phiên bản mới (kèm bản gốc), tab chẩn đoán chức năng không bị đụng tới.
 *
 * Chỉ định 4 do 'BS. Lâm Sàng (demo)' (tài khoản `bslamsang`) chỉ định; chỉ định 1 do bác sĩ khác.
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

const put = (client: Client, orderId: number, body: Record<string, unknown>) =>
  client.request({ method: 'PUT', path: `/imaging-orders/${orderId}/clinical-snapshot`, body })

const validBody = (over: Record<string, unknown> = {}) => ({
  base_version: 1,
  overview: { 'Bệnh sử': 'Đau hạ sườn phải 3 ngày' },
  labs: [{ ten: 'CRP: 12 mg/L', trang_thai: 'Tăng' }],
  drugs: [{ ten: 'Paracetamol 500 mg', so_luong: 20, don_vi: 'viên' }],
  surgery: [{ ten: 'Cắt ruột thừa', ngay: '2024-05-02', ghi_chu: 'Không biến chứng' }],
  change_note: 'Cập nhật sau khám',
  ...over,
})

describe('sửa thông tin lâm sàng (mock server)', () => {
  let client: Client
  beforeEach(() => {
    resetMockState()
    client = createMockClient()
  })

  it('GET trả phiên bản 1, nguồn SEED, chưa ai sửa', async () => {
    await loginAs(client, 'admin')
    const s = await client.request<{ version_no: number; source: string; updated_by: string | null }>({
      method: 'GET', path: '/imaging-orders/4/clinical-snapshot',
    })
    expect(s.version_no).toBe(1)
    expect(s.source).toBe('SEED')
    expect(s.updated_by).toBeNull()
  })

  it('CLINICIAN sửa được: phiên bản tăng, nguồn MANUAL, tab chẩn đoán chức năng giữ nguyên, stt do server đánh', async () => {
    await loginAs(client, 'bslamsang')
    const before = await client.request<{ payload: { functional: unknown } }>({
      method: 'GET', path: '/imaging-orders/4/clinical-snapshot',
    })
    const saved = await put(client, 4, validBody()) as {
      version_no: number; source: string; updated_by: string
      payload: { functional: unknown; labs: { stt: number }[]; surgery: { ten: string }[] }
    }
    expect(saved.version_no).toBe(2)
    expect(saved.source).toBe('MANUAL')
    expect(saved.updated_by).toBe('bslamsang')
    expect(saved.payload.functional).toEqual(before.payload.functional)
    expect(saved.payload.labs[0].stt).toBe(1)
    expect(saved.payload.surgery[0].ten).toBe('Cắt ruột thừa')
  })

  it('CLINICIAN sửa được chỉ định của chính mình nhưng không sửa/đọc chỉ định của bác sĩ khác (D34)', async () => {
    await loginAs(client, 'bslamsang')
    await put(client, 4, validBody())
    await expectApiError(put(client, 1, validBody()), 403, 'FORBIDDEN')
    await expectApiError(
      client.request({ method: 'GET', path: '/imaging-orders/1/clinical-snapshot/versions' }), 403, 'FORBIDDEN')
  })

  it.each(['admin', 'ktv', 'bscdha', 'bsduyet'])('%s chỉ xem: PUT bị 403', async username => {
    await loginAs(client, username)
    await expectApiError(put(client, 4, validBody()), 403, 'FORBIDDEN')
    // vẫn xem được
    await client.request({ method: 'GET', path: '/imaging-orders/4/clinical-snapshot' })
  })

  it('base_version cũ → 409 CLINICAL_SNAPSHOT_VERSION_CONFLICT và không ghi gì', async () => {
    await loginAs(client, 'bslamsang')
    await put(client, 4, validBody())
    await expectApiError(put(client, 4, validBody({ base_version: 1 })), 409, 'CLINICAL_SNAPSHOT_VERSION_CONFLICT')
    const versions = await fetchVersions(client, 4)
    expect(versions).toHaveLength(2)
  })

  it('dữ liệu sai → 400 VALIDATION_ERROR', async () => {
    await loginAs(client, 'bslamsang')
    const bad: Record<string, unknown>[] = [
      validBody({ base_version: -1 }),
      validBody({ drugs: [{ ten: 'A', so_luong: 0, don_vi: 'viên' }] }),
      validBody({ drugs: [{ ten: 'A', so_luong: 1.5, don_vi: 'viên' }] }),
      validBody({ labs: [{ ten: '', trang_thai: 'Tăng' }] }),
      validBody({ surgery: [{ ten: 'Mổ', ngay: '02/05/2024' }] }),
      validBody({ overview: undefined }),
      validBody({ change_note: 'x'.repeat(501) }),
    ]
    for (const body of bad) await expectApiError(put(client, 4, body), 400, 'VALIDATION_ERROR')
  })

  it('chỉ định không tồn tại → 404 IMAGING_ORDER_NOT_FOUND', async () => {
    await loginAs(client, 'bslamsang')
    await expectApiError(put(client, 99999, validBody({ base_version: 0 })), 404, 'IMAGING_ORDER_NOT_FOUND')
  })

  it('chỉ định chưa có dữ liệu lâm sàng: GET 404, PUT base_version 0 tạo phiên bản 1, base khác 0 → 409', async () => {
    await loginAs(client, 'bslamsang')
    // Chỉ định mới (không có snapshot trong seed).
    const order = await client.request<{ id: number }>({
      method: 'POST', path: '/imaging-orders',
      body: {
        patient_id: 1, ordering_department_id: 6, ordering_doctor_name: 'BS. Lâm Sàng (demo)',
        patient_class: 'OUTPATIENT', studies: [{ service_item_id: 1 }],
      },
    })
    await expectApiError(
      client.request({ method: 'GET', path: `/imaging-orders/${order.id}/clinical-snapshot` }),
      404, 'CLINICAL_SNAPSHOT_NOT_FOUND')
    await expectApiError(put(client, order.id, validBody({ base_version: 1 })), 409, 'CLINICAL_SNAPSHOT_VERSION_CONFLICT')
    const created = await put(client, order.id, validBody({ base_version: 0 })) as { version_no: number; source: string }
    expect(created.version_no).toBe(1)
    expect(created.source).toBe('MANUAL')
  })

  it('lịch sử: bản gốc là phiên bản 1, mới nhất trước, đúng một bản hiện hành, xem lại được nội dung cũ', async () => {
    await loginAs(client, 'bslamsang')
    const original = await fetchClinicalSnapshot(4)
    await put(client, 4, validBody())
    await put(client, 4, validBody({ base_version: 2, change_note: null, drugs: [] }))

    const list = await fetchVersions(client, 4)
    expect(list.map(v => v.version_no)).toEqual([3, 2, 1])
    expect(list.filter(v => v.current).map(v => v.version_no)).toEqual([3])
    expect(list[2].source).toBe('SEED')
    expect(list[2].change_note).toBe('Bản gốc')
    expect(list[1].change_note).toBe('Cập nhật sau khám')
    expect(list[1].edited_by).toBe('bslamsang')

    const v1 = await client.request<{ payload: { overview: Record<string, string> }; current: boolean }>({
      method: 'GET', path: '/imaging-orders/4/clinical-snapshot/versions/1',
    })
    expect(v1.current).toBe(false)
    expect(v1.payload.overview).toEqual(original.overview)

    await expectApiError(
      client.request({ method: 'GET', path: '/imaging-orders/4/clinical-snapshot/versions/9' }),
      404, 'CLINICAL_SNAPSHOT_VERSION_NOT_FOUND')
  })

  it('khôi phục = ghi nội dung phiên bản cũ thành phiên bản mới, lịch sử cũ giữ nguyên', async () => {
    await loginAs(client, 'bslamsang')
    await put(client, 4, validBody())
    const v1 = await client.request<{ payload: Record<string, unknown> }>({
      method: 'GET', path: '/imaging-orders/4/clinical-snapshot/versions/1',
    })
    const restored = await put(client, 4, {
      base_version: 2,
      overview: v1.payload.overview, labs: v1.payload.labs, drugs: v1.payload.drugs, surgery: v1.payload.surgery ?? [],
      change_note: 'Khôi phục phiên bản 1',
    }) as { version_no: number; payload: { overview: unknown } }
    expect(restored.version_no).toBe(3)
    expect(restored.payload.overview).toEqual(v1.payload.overview)
    expect(await fetchVersions(client, 4)).toHaveLength(3)
  })

  it('mỗi lần sửa ghi audit_log UPDATE CLINICAL_SNAPSHOT', async () => {
    await loginAs(client, 'bslamsang')
    await put(client, 4, validBody())
    await loginAs(client, 'admin') // chỉ ADMIN xem được audit_log
    const page = await client.request<PageDto<AuditLogDto>>({
      method: 'GET', path: '/audit-logs', query: { entity_type: 'CLINICAL_SNAPSHOT' },
    })
    expect(page.items.some(a => a.action === 'UPDATE' && a.entity_id === 4)).toBe(true)
  })

  it('resetMockState trả lại bản gốc', async () => {
    await loginAs(client, 'bslamsang')
    await put(client, 4, validBody())
    resetMockState()
    const fresh = createMockClient()
    await loginAs(fresh, 'admin')
    const s = await fresh.request<{ version_no: number }>({ method: 'GET', path: '/imaging-orders/4/clinical-snapshot' })
    expect(s.version_no).toBe(1)
  })
})

async function fetchVersions(client: Client, orderId: number) {
  return client.request<{
    version_no: number; source: string; edited_by: string | null; change_note: string | null; current: boolean
  }[]>({ method: 'GET', path: `/imaging-orders/${orderId}/clinical-snapshot/versions` })
}

// Tầng api dùng client dùng chung `api`: kiểm tra nó chuyển đúng về DTO/kiểu của feature.
describe('tầng api của feature clinical', () => {
  beforeEach(() => resetMockState())

  it('đọc, sửa, đọc lịch sử qua các hàm của feature', async () => {
    await http.api.request({ method: 'POST', path: '/auth/login', body: { username: 'bslamsang', password: DEMO_PASSWORD } })
    const base = await fetchClinicalSnapshot(4)
    expect(base.versionNo).toBe(1)
    const saved = await saveClinicalSnapshot(4, base, { drugs: [{ ten: 'Omeprazol 20 mg', so_luong: 14, don_vi: 'viên' }] }, 'Thêm thuốc')
    expect(saved.versionNo).toBe(2)
    expect(saved.drugs).toEqual([{ ten: 'Omeprazol 20 mg', so_luong: 14, don_vi: 'viên' }])
    expect(saved.overview).toEqual(base.overview) // phần không sửa giữ nguyên
    const list = await fetchSnapshotVersions(4)
    expect(list.map(v => v.versionNo)).toEqual([2, 1])
    const old = await fetchSnapshotVersion(4, 1)
    expect(old.current).toBe(false)
    expect(old.content.drugs).toEqual(base.drugs)
    expect(toClinicalSnapshot({ order_id: 4, source: 'MANUAL', fetched_at: 'x', payload: {} }).versionNo).toBe(1)
  })
})
