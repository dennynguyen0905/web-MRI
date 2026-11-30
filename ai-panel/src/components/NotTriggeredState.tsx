import type { AiEligibility } from '@/types/aiAnalysis'
import { StatusBadge } from './StatusBadge'
import { StatusNote } from './StatusNote'

/**
 * `ai_status = NOT_TRIGGERED` — doc/11-ai-design.md mục 5.2.2.
 *
 * Tài liệu gốc không có nút hành động ở trạng thái này (AI chạy tự động khi PACS nhận đủ ảnh,
 * mục 2 bước 1). Khác biệt có chủ đích: AI Backend cục bộ chạy trên GPU của máy bác sĩ và CHƯA có
 * bộ kích hoạt tự động từ PACS, nên bác sĩ bấm "Chạy phân tích AI" khi muốn. Nút chỉ hiện khi ca đủ
 * 4 chuỗi (`eligibility.eligible`); không đủ thì hiện lý do thay vì nút.
 */
export function NotTriggeredState({
  eligibility,
  onTrigger,
  triggering = false,
  triggerError,
}: {
  /** Chưa biết (đang hỏi) hoặc không có AI Backend để hỏi → `null`, không hiện nút. */
  eligibility?: AiEligibility | null
  onTrigger?: () => void
  triggering?: boolean
  triggerError?: string | null
}) {
  const canRun = !!onTrigger && eligibility?.eligible === true
  return (
    <div className="empty-wrap">
      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4M12 16h.01" />
      </svg>
      <StatusBadge kind="idle" />
      <div className="t1">Chưa có kết quả AI cho ca này.</div>
      <div className="t2">
        {canRun
          ? 'Có thể chạy AI ngay trên máy này (GPU cục bộ). Ảnh không rời khỏi máy.'
          : (eligibility?.reason ?? 'Loại ảnh này chưa được AI hỗ trợ cho ca này.')}
      </div>
      {canRun && (
        <button type="button" className="btn btn-primary run-btn" disabled={triggering} onClick={onTrigger}>
          {triggering ? 'Đang gửi yêu cầu…' : '▶ Chạy phân tích AI'}
        </button>
      )}
      {triggerError && <StatusNote kind="warning" message={triggerError} />}
    </div>
  )
}
