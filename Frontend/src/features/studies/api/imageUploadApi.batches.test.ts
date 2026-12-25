import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/shared/api/client'
import { ApiError, type HttpUploadRequest } from '@/shared/api/http'
import { BATCH_BYTES, BATCH_FILES, planBatches, uploadStudyImages } from './imageUploadApi'

/** File khai dung lượng lớn mà không tốn bộ nhớ thật. */
function fileOf(name: string, size = 10): File {
  const file = new File([new Uint8Array(1)], name)
  Object.defineProperty(file, 'size', { value: size })
  return file
}
const many = (count: number, size = 10) => Array.from({ length: count }, (_, i) => fileOf(`IM_${i}`, size))
const namesIn = (req: HttpUploadRequest) => req.form.getAll('files').map(f => (f as File).name)
const MB = 1024 * 1024

function mockServer(reply: (req: HttpUploadRequest, call: number) => object | Error) {
  let call = 0
  return vi.spyOn(api, 'requestUpload').mockImplementation(async (req: HttpUploadRequest) => {
    const answer = reply(req, call++)
    if (answer instanceof Error) throw answer
    req.onProgress?.(1)
    return {
      study_id: 7, study_instance_uid: '1.2.3', instances_received: namesIn(req).length, series_received: 1,
      rejected: [], study_status: 'SCHEDULED', ...answer,
    } as never
  })
}

describe('planBatches', () => {
  it('không đợt nào vượt giới hạn, không mất file, giữ nguyên thứ tự', () => {
    const files = [...many(450), fileOf('to', 200 * MB), ...many(3, 50 * MB)]
    const batches = planBatches(files)
    expect(batches.flat()).toEqual(files)
    for (const batch of batches) {
      expect(batch.length).toBeLessThanOrEqual(BATCH_FILES)
      const bytes = batch.reduce((sum, f) => sum + f.size, 0)
      expect(batch.length === 1 || bytes <= BATCH_BYTES).toBe(true)
    }
    expect(planBatches([])).toEqual([])
  })

  it('mỗi đợt nhỏ hơn mức 100 MB của Cloudflare', () => {
    expect(BATCH_BYTES).toBeLessThan(95 * 1000 * 1000)
  })
})

describe('uploadStudyImages chia đợt', () => {
  afterEach(() => vi.restoreAllMocks())

  it('ca 450 lát gửi 3 đợt; cộng dồn số ảnh, đếm chuỗi không trùng, tiến độ chỉ tăng', async () => {
    const spy = mockServer((_, call) => ({ pacs_series_ids: call === 2 ? ['b'] : ['a'] }))
    const ratios: number[] = []
    const res = await uploadStudyImages(7, many(450), { onProgress: r => ratios.push(r) })
    expect(spy).toHaveBeenCalledTimes(3)
    expect(res).toMatchObject({ instancesReceived: 450, seriesReceived: 2, studyInstanceUid: '1.2.3', rejected: [] })
    expect(ratios).toEqual([...ratios].sort((a, b) => a - b))
    expect(ratios[ratios.length - 1]).toBe(1)
  })

  it('đứt mạng một lần thì gửi lại đúng đợt đó', async () => {
    const sent: string[][] = []
    mockServer((req, call) => {
      sent.push(namesIn(req))
      return call === 1 ? new ApiError(0, 'NETWORK_ERROR', 'mất mạng') : {}
    })
    const res = await uploadStudyImages(7, many(250))
    expect(res.instancesReceived).toBe(250)
    expect(sent).toHaveLength(3)
    expect(sent[2]).toEqual(sent[1])
  })

  it('hỏng hẳn ở đợt sau thì báo lỗi và cho màn hình biết đã có ảnh vào ca', async () => {
    mockServer((_, call) => (call === 0 ? {} : new ApiError(502, 'PACS_UNAVAILABLE', 'PACS tắt')))
    const onPartial = vi.fn()
    await expect(uploadStudyImages(7, many(250), { onPartial })).rejects.toMatchObject({ code: 'PACS_UNAVAILABLE' })
    expect(onPartial).toHaveBeenCalledTimes(1)
  })

  it('hỏng ngay đợt đầu thì không báo là đã có ảnh, và lỗi nghiệp vụ không gửi lại', async () => {
    const spy = mockServer(() => new ApiError(409, 'STUDY_CANCELLED', 'đã hủy'))
    const onPartial = vi.fn()
    await expect(uploadStudyImages(7, many(250), { onPartial })).rejects.toMatchObject({ status: 409 })
    expect(spy).toHaveBeenCalledTimes(1)
    expect(onPartial).not.toHaveBeenCalled()
  })

  it('một đợt toàn file lạ không làm hỏng các đợt khác; mọi đợt đều lạ thì báo lỗi', async () => {
    const noDicom = () => new ApiError(422, 'NO_VALID_DICOM', 'không có DICOM')
    mockServer((_, call) => (call === 0 ? noDicom() : {}))
    const res = await uploadStudyImages(7, many(250))
    expect(res.instancesReceived).toBe(50)
    expect(res.rejected).toHaveLength(200)

    vi.restoreAllMocks()
    mockServer(noDicom)
    await expect(uploadStudyImages(7, many(250))).rejects.toMatchObject({ code: 'NO_VALID_DICOM' })
  })

  it('file .zip lớn mà hỏng thì nói rõ file nào', async () => {
    const spy = mockServer(() => ({}))
    const zip = new File([new Uint8Array(64)], 'to.zip')
    Object.defineProperty(zip, 'size', { value: 200 * MB })
    Object.defineProperty(zip, 'slice', { value: () => ({ arrayBuffer: async () => new ArrayBuffer(64) }) })
    await expect(uploadStudyImages(7, [zip])).rejects.toMatchObject({
      code: 'BAD_ARCHIVE', message: expect.stringContaining('to.zip'),
    })
    expect(spy).not.toHaveBeenCalled()
  })
})
