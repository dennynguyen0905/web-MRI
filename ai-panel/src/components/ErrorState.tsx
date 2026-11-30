import { useEffect, useState } from 'react'
import { StatusBadge } from './StatusBadge'
import { StatusNote } from './StatusNote'
import { formatDateTime } from '@/lib/format'

/**
 * `ai_status = FAILED` / `TIMEOUT` — doc/11-ai-design.md mục 5.2.4. Không hiện mã lỗi kỹ thuật
 * (`error_reason`) cho bác sĩ dưới mọi hình thức — chỉ dùng nội bộ (log console).
 *
 * Tài liệu gốc không có nút "thử lại" thật (không có AI Backend để gọi). Khi `onRetry` được truyền
 * (AI Backend cục bộ có thật) nút gửi yêu cầu chạy lại; không truyền thì nút giữ vai trò PLACEHOLDER
 * như cũ (chỉ hiện ghi chú) — để DemoApp chế độ fixture vẫn đúng nghĩa.
 */
export function ErrorState({
  kind,
  modelName,
  modelVersion,
  completedAt,
  errorReason,
  onRetry,
  retrying = false,
  retryError,
}: {
  kind: 'failed' | 'timeout'
  modelName: string
  modelVersion: string
  completedAt: string | null
  /** Chỉ dùng để log nội bộ — không render ra UI (xem docstring trên). */
  errorReason: string | null
  onRetry?: () => void
  retrying?: boolean
  retryError?: string | null
}) {
  const [showPlaceholderNote, setShowPlaceholderNote] = useState(false)

  useEffect(() => {
    if (errorReason) console.debug(`[AI Panel] ai_status=${kind.toUpperCase()} error_reason=`, errorReason)
  }, [errorReason, kind])

  return (
    <>
      <StatusBadge kind={kind} />
      <div className="meta-line">
        {modelName} v{modelVersion} ·{' '}
        {kind === 'failed' ? formatDateTime(completedAt) : 'không phản hồi sau thời gian chờ'}
      </div>
      <div className="body-text strong">
        {kind === 'failed' ? 'AI không trả được kết quả cho ca này.' : 'AI không phản hồi cho ca này.'}
      </div>
      <div className="body-text">Vui lòng đọc ảnh như bình thường.</div>
      <button
        type="button"
        className="retry-btn"
        disabled={retrying}
        onClick={onRetry ?? (() => setShowPlaceholderNote(true))}
      >
        {retrying ? 'Đang gửi yêu cầu…' : '↻ Thử phân tích lại'}
      </button>
      {retryError && <StatusNote kind="warning" message={retryError} />}
      {!onRetry && showPlaceholderNote && (
        <StatusNote
          kind="warning"
          message="Chưa có AI Backend thật trong phạm vi đồ án này (H-04, [HOÃN]) — nút này chỉ minh hoạ vị trí, chưa gọi xử lý lại được."
        />
      )}
    </>
  )
}
