/** `ai_status` hiển thị — màu/nhãn đúng bảng mục 5.2.1 của doc/11-ai-design.md. */
export type AiStatusBadgeKind = 'idle' | 'pending' | 'ready' | 'failed' | 'timeout'

const LABEL: Record<AiStatusBadgeKind, string> = {
  idle: 'Chưa xử lý',
  pending: 'Đang phân tích…',
  ready: 'Có gợi ý AI',
  failed: 'AI lỗi',
  timeout: 'AI không phản hồi',
}

/** `label` chỉ để ghi đè nhãn khi không thuộc bảng 5 trạng thái (vd. "Không nối được AI"). */
export function StatusBadge({ kind, label }: { kind: AiStatusBadgeKind; label?: string }) {
  return (
    <span className={`badge ${kind}`}>
      <span className="dot" />
      {label ?? LABEL[kind]}
    </span>
  )
}
