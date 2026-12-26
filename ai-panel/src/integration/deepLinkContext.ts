/**
 * GIẢ ĐỊNH: trong một extension OHIF thật, `StudyInstanceUID` của ca đang mở lấy từ context nội
 * bộ của OHIF (`ServicesManager` / `useViewportGrid`, theo đúng yêu cầu mục B — "AI Panel lấy
 * StudyInstanceUID từ context study đang mở trong OHIF"), KHÔNG phải tự đọc URL. Vì gói này là
 * component độc lập (không vendor OHIF, xem README.md), ở đây đọc query string `StudyInstanceUIDs`
 * để chạy thử ngoài OHIF. LƯU Ý: deep-link RIS hiện tại là đường dẫn `<OHIF_BASE_URL>/viewer/<uid>`
 * (`doc/07-pacs-dicom.md` mục 6.1), KHÔNG mang query này — khi cắm vào OHIF thật phải lấy UID từ
 * context của OHIF hoặc từ đường dẫn.
 *
 * `aiPreviouslyReviewed` — cờ cho hành vi T9 (mục 5.3: ca mở lại không tự hiện lại gợi ý cũ) —
 * CHƯA có trong `GET /studies/{id}/viewer-link` thật (`doc/16` mục 3.1 chưa định nghĩa tham số
 * này). Đề xuất ở đây: RIS thêm `&aiPreviouslyReviewed=1` vào deep-link khi ca đang ở lượt đọc
 * thứ hai trở lên (sau khi đã từng lưu báo cáo) — ❓ CHƯA CHỐT, cần người phụ trách IN-23/
 * `viewer-link` xác nhận. Thiếu tham số này, AI Panel coi mọi lần mở là lần đầu (an toàn hơn:
 * hiện đầy đủ READY panel thay vì ẩn — không vi phạm nguyên tắc "không tự bung gợi ý" vì khối
 * gợi ý vẫn phải bấm mới mở, chỉ là không có thêm banner T9 riêng).
 */
export interface RisDeepLinkContext {
  studyInstanceUid: string | null
  aiPreviouslyReviewed: boolean
}

export function readRisDeepLinkContext(location: Location = window.location): RisDeepLinkContext {
  const params = new URLSearchParams(location.search)
  return {
    studyInstanceUid: params.get('StudyInstanceUIDs'),
    aiPreviouslyReviewed: params.get('aiPreviouslyReviewed') === '1',
  }
}
