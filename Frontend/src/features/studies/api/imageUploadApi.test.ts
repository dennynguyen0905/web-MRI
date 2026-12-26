import { beforeEach, describe, expect, it } from 'vitest'
import { ApiError } from '@/shared/api/http'
import { createMockClient, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { StudyImageUploadResultDto } from '@/shared/api/dto'

/**
 * Khóa hành vi của `POST /studies/{id}/images` trong mock server — đây là bản mô tả chạy được của
 * contract mà backend phải cài (xem `doc/api/openapi.yaml`, operationId `uploadStudyImages`):
 * chỉ KTV (ADMIN cũng bị 403), ca đã hủy thì từ chối, file không phải DICOM bị loại, và **không** tự chuyển
 * trạng thái ca (T2 vẫn do người dùng bấm, R-03).
 */

type Client = ReturnType<typeof createMockClient>

const SCHEDULED_STUDY = 7   // SCHEDULED, chưa có study_instance_uid (seed)
const CANCELLED_STUDY = 12  // CANCELLED (seed)
const UID_IN_FILE = '1.2.826.0.1.3680043.10.1338.700.1'

async function loginAs(client: Client, username: string) {
  await client.request({ method: 'POST', path: '/auth/login', body: { username, password: DEMO_PASSWORD } })
}

/** File DICOM giả: chỉ cần 128 byte preamble + "DICM" để qua bước kiểm magic của mock. */
function dicomFile(name = 'IM_0001.dcm'): File {
  const bytes = new Uint8Array(200)
  const magic = 'DICM'
  for (let i = 0; i < magic.length; i++) bytes[128 + i] = magic.charCodeAt(i)
  return new File([bytes], name, { type: 'application/dicom' })
}

const plainFile = (name = 'anh.png') => new File([new Uint8Array(200).fill(0x41)], name)

function formOf(files: File[], expectedUid?: string): FormData {
  const form = new FormData()
  for (const f of files) form.append('files', f, f.name)
  if (expectedUid) form.append('expected_study_instance_uid', expectedUid)
  return form
}

const upload = (client: Client, studyId: number, form: FormData) =>
  client.requestUpload<StudyImageUploadResultDto>({
    method: 'POST',
    path: `/studies/${studyId}/images`,
    form,
  })

describe('POST /studies/{id}/images (mock)', () => {
  let client: Client

  beforeEach(() => {
    resetMockState()
    client = createMockClient()
  })

  it('KTV tải được ảnh lên và ca nhận study_instance_uid từ file', async () => {
    await loginAs(client, 'ktv')
    const result = await upload(client, SCHEDULED_STUDY, formOf([dicomFile()], UID_IN_FILE))

    expect(result.study_instance_uid).toBe(UID_IN_FILE)
    expect(result.instances_received).toBe(1)
    expect(result.rejected).toEqual([])

    // Ghi thật vào ca chụp: nút "Xem ảnh chụp" và T2 phải mở ra ngay sau khi tải.
    const row = await client.request<{ study: { study_instance_uid: string | null; status: string } }>({
      method: 'GET', path: `/studies/${SCHEDULED_STUDY}`,
    })
    expect(row.study.study_instance_uid).toBe(UID_IN_FILE)
    // ...nhưng trạng thái KHÔNG tự đổi — T2 vẫn là một bước người dùng bấm.
    expect(row.study.status).toBe('SCHEDULED')
  })

  it('tải thêm chuỗi vào ca đã có ảnh thì giữ nguyên UID cũ', async () => {
    await loginAs(client, 'ktv')
    await upload(client, SCHEDULED_STUDY, formOf([dicomFile()], UID_IN_FILE))
    const second = await upload(client, SCHEDULED_STUDY, formOf([dicomFile('IM_0002.dcm')], 'uid-khac'))
    expect(second.study_instance_uid).toBe(UID_IN_FILE)
  })

  it('vai trò không phải KTV (kể cả ADMIN) bị 403', async () => {
    for (const username of ['admin', 'bslamsang', 'bscdha', 'bsduyet']) {
      resetMockState()
      const c = createMockClient()
      await loginAs(c, username)
      await expect(upload(c, SCHEDULED_STUDY, formOf([dicomFile()]))).rejects.toMatchObject({
        status: 403,
      })
    }
  })

  it('chưa đăng nhập thì 401', async () => {
    await expect(upload(client, SCHEDULED_STUDY, formOf([dicomFile()]))).rejects.toMatchObject({
      status: 401,
    })
  })

  it('ca đã hủy không nhận thêm ảnh (409)', async () => {
    await loginAs(client, 'ktv')
    await expect(upload(client, CANCELLED_STUDY, formOf([dicomFile()]))).rejects.toMatchObject({
      status: 409,
      code: 'STUDY_CANCELLED',
    })
  })

  it('ca không tồn tại thì 404', async () => {
    await loginAs(client, 'ktv')
    await expect(upload(client, 999999, formOf([dicomFile()]))).rejects.toMatchObject({ status: 404 })
  })

  it('không gửi file nào thì 422', async () => {
    await loginAs(client, 'ktv')
    await expect(upload(client, SCHEDULED_STUDY, formOf([]))).rejects.toMatchObject({
      status: 422,
      code: 'NO_FILES',
    })
  })

  it('file không phải DICOM bị loại kèm lý do; chỉ có file rác thì 422', async () => {
    await loginAs(client, 'ktv')

    const mixed = await upload(client, SCHEDULED_STUDY, formOf([dicomFile(), plainFile()], UID_IN_FILE))
    expect(mixed.instances_received).toBe(1)
    expect(mixed.rejected).toHaveLength(1)
    expect(mixed.rejected[0].filename).toBe('anh.png')

    resetMockState()
    const c = createMockClient()
    await loginAs(c, 'ktv')
    await expect(upload(c, SCHEDULED_STUDY, formOf([plainFile()]))).rejects.toMatchObject({
      status: 422,
      code: 'NO_VALID_DICOM',
    })
  })

  it('file .zip được nhận mà không cần magic DICM (PACS tự giải nén)', async () => {
    await loginAs(client, 'ktv')
    const zip = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0])], 'chuoi-ax-t2.zip')
    const result = await upload(client, SCHEDULED_STUDY, formOf([zip]))
    expect(result.instances_received).toBe(1)
    expect(result.rejected).toEqual([])
    expect(result.study_instance_uid).toMatch(/^1\.2\.826\.0\.1\.3680043\./)
  })

  it('tiến độ được báo về và kết thúc ở 1', async () => {
    await loginAs(client, 'ktv')
    const seen: number[] = []
    await client.requestUpload<StudyImageUploadResultDto>({
      method: 'POST',
      path: `/studies/${SCHEDULED_STUDY}/images`,
      form: formOf([dicomFile()]),
      onProgress: r => seen.push(r),
    })
    expect(seen.length).toBeGreaterThan(1)
    expect(seen[seen.length - 1]).toBe(1)
    expect(seen.every(r => r >= 0 && r <= 1)).toBe(true)
  })

  it('endpoint tải file khác chưa cài thì trả ApiError 404', async () => {
    await loginAs(client, 'ktv')
    const err = await client.requestUpload({
      method: 'POST', path: '/studies/7/khong-co', form: formOf([dicomFile()]),
    }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(404)
  })
})
