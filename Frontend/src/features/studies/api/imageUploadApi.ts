import { api } from '@/shared/api/client'
import type { StudyImageUploadResultDto } from '@/shared/api/dto'
import { ApiError } from '@/shared/api/http'
import { MAX_TOTAL_BYTES, isArchive } from '@/shared/lib/dicomFiles'
import type { StudyStatus } from '@/shared/lib/types'
import { ZipError, unzip } from '@/shared/lib/zip'

/** Kết quả tải ảnh lên, đã đổi sang camelCase cho tầng UI. */
export interface StudyImageUploadResult {
  studyId: number
  studyInstanceUid: string | null
  instancesReceived: number
  seriesReceived: number
  rejected: { filename: string; reason: string }[]
  studyStatus: StudyStatus | null
}

export interface UploadOptions {
  /** `0`…`1`, để vẽ thanh tiến độ. */
  onProgress?: (ratio: number) => void
  signal?: AbortSignal
  /** Gọi khi lần tải hỏng giữa chừng nhưng một phần ảnh đã vào ca: màn hình cần tải lại dữ liệu ca. */
  onPartial?: () => void
  /**
   * StudyInstanceUID đọc được từ header các file ở phía trình duyệt. Gửi kèm **chỉ để backend đối
   * chiếu** (lệch với UID được gắn cho ca thì backend chỉ ghi log cảnh báo) — UID chính thức luôn là
   * của PACS, không phải giá trị này (`doc/07-pacs-dicom.md`).
   */
  expectedStudyInstanceUid?: string | null
}

/**
 * Dung lượng và số file mỗi đợt gửi. Trang công khai đi qua Cloudflare, nơi mỗi request không được quá 100 MB và
 * phải được trả lời trong 100 giây; backend nhận tối đa 1000 phần mỗi request (`server.tomcat.max-part-count`).
 */
export const BATCH_BYTES = 80 * 1024 * 1024
export const BATCH_FILES = 200

/** Chia file theo đúng thứ tự thành các đợt. File lớn hơn `BATCH_BYTES` đi riêng một đợt. */
export function planBatches(files: File[], maxBytes = BATCH_BYTES, maxFiles = BATCH_FILES): File[][] {
  const batches: File[][] = []
  let current: File[] = []
  let bytes = 0
  for (const file of files) {
    if (current.length > 0 && (current.length >= maxFiles || bytes + file.size > maxBytes)) {
      batches.push(current)
      current = []
      bytes = 0
    }
    current.push(file)
    bytes += file.size
  }
  if (current.length > 0) batches.push(current)
  return batches
}

/** File .zip lớn hơn một đợt thì bung ngay trong trình duyệt; file .zip nhỏ để máy chủ bung như trước. */
async function expandLargeArchives(files: File[]): Promise<File[]> {
  const out: File[] = []
  for (const file of files) {
    if (!isArchive(file.name) || file.size <= BATCH_BYTES) {
      out.push(file)
      continue
    }
    try {
      out.push(...await unzip(file, MAX_TOTAL_BYTES))
    } catch (err) {
      if (err instanceof ZipError) throw new ApiError(0, 'BAD_ARCHIVE', `${file.name}: ${err.message}.`)
      throw err
    }
  }
  return out
}

/** Đứt mạng giữa chừng, hoặc Cloudflare không nối được tới máy chủ. */
const isTransient = (err: unknown) =>
  err instanceof ApiError && (err.code === 'NETWORK_ERROR' || (err.status >= 520 && err.status <= 527))

/**
 * `POST /studies/{id}/images` — đẩy file DICOM của một ca chụp vào PACS **qua** backend RIS, chia thành nhiều đợt
 * nếu ca lớn.
 *
 * Vì sao đi qua RIS chứ không gọi thẳng Orthanc từ trình duyệt:
 *   - Orthanc **không được mở công khai** (`AGENTS.md` mục 3), trình duyệt chỉ đọc được ảnh qua cổng ảnh;
 *   - mọi lần đẩy ảnh phải ghi `audit_log` kèm `patient_id` (`doc/09` mục 2.2), chỉ backend làm được;
 *   - backend là chỗ kiểm lại vai trò (chỉ KTV) và kiểm tag định danh khớp ca chụp.
 *
 * RIS **không lưu** file: backend nhận rồi chuyển tiếp sang PACS và chỉ giữ lại
 * `study_instance_uid` (R-02). Gửi lại ảnh đã có không tạo bản trùng, nên một đợt hỏng thì gửi lại được.
 */
export async function uploadStudyImages(
  studyId: number,
  files: File[],
  options: UploadOptions = {},
): Promise<StudyImageUploadResult> {
  const batches = planBatches(await expandLargeArchives(files))
  const totalBytes = Math.max(1, batches.flat().reduce((sum, f) => sum + f.size, 0))
  const seriesIds = new Set<string>()
  const result: StudyImageUploadResult = {
    studyId, studyInstanceUid: null, instancesReceived: 0, seriesReceived: 0, rejected: [], studyStatus: null,
  }
  let doneBytes = 0
  let accepted = 0

  const send = (batch: File[], batchBytes: number) => {
    const form = new FormData()
    for (const file of batch) form.append('files', file, file.name)
    if (options.expectedStudyInstanceUid) {
      form.append('expected_study_instance_uid', options.expectedStudyInstanceUid)
    }
    return api.requestUpload<StudyImageUploadResultDto>({
      method: 'POST',
      path: `/studies/${studyId}/images`,
      form,
      onProgress: ratio => options.onProgress?.((doneBytes + ratio * batchBytes) / totalBytes),
      signal: options.signal,
    })
  }

  for (const batch of batches) {
    const batchBytes = batch.reduce((sum, f) => sum + f.size, 0)
    try {
      const dto = await send(batch, batchBytes).catch(err => {
        if (!isTransient(err) || options.signal?.aborted) throw err
        return send(batch, batchBytes)
      })
      accepted++
      result.studyInstanceUid = dto.study_instance_uid ?? result.studyInstanceUid
      result.instancesReceived += dto.instances_received ?? 0
      result.rejected.push(...(dto.rejected ?? []))
      result.studyStatus = dto.study_status ?? result.studyStatus
      dto.pacs_series_ids?.forEach(id => seriesIds.add(id))
      // Máy chủ bản cũ không trả danh sách chuỗi: lấy số chuỗi của đợt nhiều nhất.
      result.seriesReceived = Math.max(result.seriesReceived, dto.series_received ?? 0, seriesIds.size)
    } catch (err) {
      // Cả đợt không có ảnh nào (ví dụ toàn file .txt trong .zip): bỏ qua đợt đó, các đợt khác vẫn gửi.
      if (batches.length > 1 && err instanceof ApiError && err.code === 'NO_VALID_DICOM') {
        result.rejected.push(...batch.map(f => ({ filename: f.name, reason: 'Không phải file DICOM' })))
      } else {
        if (accepted > 0) options.onPartial?.()
        throw err
      }
    }
    doneBytes += batchBytes
  }
  if (accepted === 0 && batches.length > 0) {
    throw new ApiError(422, 'NO_VALID_DICOM', 'Không có file DICOM hợp lệ nào trong lần tải này.')
  }
  options.onProgress?.(1)
  return result
}
