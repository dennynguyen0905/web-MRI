import type { AiProgress } from '@/types/aiAnalysis'
import { StatusBadge } from './StatusBadge'

/**
 * `ai_status = PENDING` — doc/11-ai-design.md mục 5.2.3. Có nút "Làm mới" gọi lại trạng thái một
 * lần. Chỉ khi chính bác sĩ vừa bấm "Chạy phân tích AI" trong phiên này (`live`) panel mới tự hỏi
 * lại tiến độ — mở một ca đã PENDING sẵn vẫn KHÔNG tự poll (xem hooks/useAiAnalysis.ts).
 */
export function PendingState({
  onRefresh,
  refreshing,
  progress,
  live = false,
}: {
  onRefresh: () => void
  refreshing: boolean
  progress?: AiProgress | null
  live?: boolean
}) {
  const pct = progress ? Math.round(Math.min(Math.max(progress.ratio, 0), 1) * 100) : null
  return (
    <>
      <StatusBadge kind="pending" />
      <div className="spin-row">
        <div className="spinner" />
        <div className="body-text">{progress?.message ?? 'Đang phân tích ảnh (ước tính còn vài phút)'}</div>
      </div>
      {pct !== null && (
        <div
          className="progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label="Tiến độ phân tích AI"
        >
          <div className="progress-fill" style={{ width: `${pct}%` }} />
          <span className="progress-val">{pct}%</span>
        </div>
      )}
      {live ? (
        <div className="meta-line">Tự cập nhật tiến độ.</div>
      ) : (
        <button type="button" className="btn btn-ghost" style={{ width: 'fit-content', padding: '0 14px', flex: 'none' }} onClick={onRefresh} disabled={refreshing}>
          {refreshing ? 'Đang làm mới…' : 'Làm mới'}
        </button>
      )}
    </>
  )
}
