// Tiện ích cho ô "Thời gian chụp dự kiến" (`<input type="datetime-local">`) trong AddStudyModal.
//
// Ô datetime-local làm việc với chuỗi giờ ĐỊA PHƯƠNG dạng `YYYY-MM-DDTHH:mm` (không múi giờ, không giây).
// Khi gửi lên backend, modal nối thêm `:00` vào chuỗi này.

const pad2 = (n: number) => String(n).padStart(2, '0')

/** Đổi một `Date` sang chuỗi `YYYY-MM-DDTHH:mm` theo giờ địa phương — đúng định dạng ô datetime-local nhận. */
export function toDateTimeLocalValue(date: Date): string {
  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}` +
    `T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  )
}

const LOCAL_VALUE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

/**
 * `true` khi lịch hẹn `value` sớm hơn mốc `min` (cùng định dạng `YYYY-MM-DDTHH:mm`).
 * So theo phút: phần giây (nếu có) bị bỏ qua. Ô trống hoặc sai định dạng trả `false` —
 * thiếu giá trị đã có kiểm tra "bắt buộc" riêng, không báo trùng là "quá khứ".
 */
export function isScheduledInPast(value: string, min: string): boolean {
  if (!LOCAL_VALUE.test(value) || !LOCAL_VALUE.test(min)) return false
  // Chuỗi có độ dài và thứ tự trường cố định nên so sánh chuỗi trùng với so sánh thời gian.
  return value.slice(0, 16) < min.slice(0, 16)
}
