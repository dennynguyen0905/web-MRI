import { StatusBadge } from './StatusBadge'

/**
 * Không nối được AI Backend (khác `FAILED`: ở đó AI đã chạy nhưng lỗi). Không phải một giá trị
 * `ai_status` của doc/11 — là lỗi tải chung (mục 2 bước 6: "xử lý như trạng thái lỗi tải"). Nói rõ
 * "dịch vụ AI chưa chạy" để không bị nhầm với "ca này chưa có kết quả".
 */
export function ServiceOfflineState({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return (
    <>
      <StatusBadge kind="failed" label="Không nối được AI" />
      <div className="body-text strong">Dịch vụ AI trên máy này chưa chạy.</div>
      <div className="body-text">Vui lòng đọc ảnh như bình thường. Nhờ kỹ thuật viên bật dịch vụ AI nếu cần dùng.</div>
      <button type="button" className="retry-btn" disabled={retrying} onClick={onRetry}>
        {retrying ? 'Đang kết nối…' : '↻ Thử kết nối lại'}
      </button>
    </>
  )
}
