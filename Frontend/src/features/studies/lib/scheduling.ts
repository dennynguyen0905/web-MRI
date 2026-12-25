/**
 * Giá trị của `<input type="datetime-local">` theo GIỜ MÁY NGƯỜI DÙNG: "YYYY-MM-DDTHH:mm".
 * Dạng chuỗi này so sánh theo thứ tự chữ cái đúng như so sánh thời gian.
 */
export function toDateTimeLocalValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/**
 * "Thời gian chụp dự kiến" là lịch hẹn nên không được ở quá khứ. `min` là thời điểm mở form (phút hiện tại lúc đó), nên
 * giá trị mặc định (= bây giờ) hợp lệ, còn mọi thời điểm trước đó thì không. Giá trị rỗng không tính là "quá khứ" (đã có
 * kiểm tra bắt buộc riêng).
 */
export function isScheduledInPast(value: string, min: string): boolean {
  return value !== '' && value < min
}
