/**
 * Dòng thông báo kết quả một thao tác ngay trong panel — dùng chung cho `ErrorState` (lỗi khi thử phân tích lại)
 * và `NotTriggeredState` (lỗi khi yêu cầu phân tích); kết quả handoff/audit của `ReadyState` thì hiện bằng
 * toast (`ToastStack`). `kind` quyết định màu: 'success' hoặc 'warning'.
 */
export type StatusNoteKind = 'success' | 'warning'

export function StatusNote({ kind, message }: { kind: StatusNoteKind; message: string }) {
  return (
    <p className={`status-note ${kind}`} role="status">
      {message}
    </p>
  )
}
