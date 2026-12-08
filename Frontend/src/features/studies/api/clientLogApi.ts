import { api } from '@/shared/api/client'

/**
 * `POST /client-logs` — ghi một lỗi phía trình duyệt ra file log trên server để đọc lại sau khi
 * tab đã đóng (ví dụ chuyển NIfTI sang DICOM thất bại ở `UploadImagesModal`). Đây KHÔNG phải
 * `audit_log` nghiệp vụ (`doc/09-bao-mat-toan-ven-du-lieu.md`) — chỉ là log kỹ thuật cho dev.
 *
 * Tự bắt lỗi của chính nó và không bao giờ `throw`: gọi hàm này để báo một lỗi không được làm
 * hỏng luồng đang chạy chỉ vì gửi log cũng thất bại (mất mạng, backend chưa chạy…).
 */
export async function reportClientError(entry: {
  source: string
  message: string
  detail?: string | null
  studyId?: number | null
}): Promise<void> {
  try {
    await api.request<void>({
      method: 'POST',
      path: '/client-logs',
      body: {
        source: entry.source,
        message: entry.message,
        detail: entry.detail ?? null,
        study_id: entry.studyId ?? null,
      },
    })
  } catch (err) {
    console.error('[client-log] không gửi được log lên backend:', err)
  }
}
