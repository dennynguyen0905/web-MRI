import { api } from '@/shared/api/client'
import type { StudyImageUploadResultDto } from '@/shared/api/dto'
import type { StudyStatus } from '@/shared/lib/types'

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
  /**
   * StudyInstanceUID đọc được từ header các file ở phía trình duyệt. Gửi kèm **chỉ để backend đối
   * chiếu** (phát hiện chọn lẫn file của ca khác) — UID chính thức luôn là của PACS, không phải
   * giá trị này (`doc/07-pacs-dicom.md`).
   */
  expectedStudyInstanceUid?: string | null
}

/**
 * `POST /studies/{id}/images` — đẩy file DICOM của một ca chụp vào PACS **qua** backend RIS.
 *
 * Vì sao đi qua RIS chứ không gọi thẳng Orthanc từ trình duyệt:
 *   - Orthanc và OHIF **không được mở công khai** (`README` mục 0), trình duyệt người dùng không
 *     có đường tới Orthanc ngoài cụm;
 *   - mọi lần đẩy ảnh phải ghi `audit_log` kèm `patient_id` (`doc/09` mục 2.2), chỉ backend làm được;
 *   - backend là chỗ kiểm lại vai trò (chỉ KTV/Admin) và kiểm tag định danh khớp ca chụp.
 *
 * RIS **không lưu** file: backend nhận rồi chuyển tiếp sang PACS và chỉ giữ lại
 * `study_instance_uid` (R-02).
 */
export async function uploadStudyImages(
  studyId: number,
  files: File[],
  options: UploadOptions = {},
): Promise<StudyImageUploadResult> {
  const form = new FormData()
  for (const file of files) form.append('files', file, file.name)
  if (options.expectedStudyInstanceUid) {
    form.append('expected_study_instance_uid', options.expectedStudyInstanceUid)
  }

  const dto = await api.requestUpload<StudyImageUploadResultDto>({
    method: 'POST',
    path: `/studies/${studyId}/images`,
    form,
    onProgress: options.onProgress,
    signal: options.signal,
  })

  return {
    studyId: dto.study_id,
    studyInstanceUid: dto.study_instance_uid ?? null,
    instancesReceived: dto.instances_received ?? 0,
    seriesReceived: dto.series_received ?? 0,
    rejected: dto.rejected ?? [],
    studyStatus: dto.study_status ?? null,
  }
}
