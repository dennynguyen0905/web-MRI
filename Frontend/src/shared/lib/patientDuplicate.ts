/**
 * Quy tắc nghi trùng người theo số điện thoại — chép đúng `rule.PatientDuplicateRule` của backend
 * (nguồn thật; backend luôn kiểm lại, frontend chỉ dùng để mock server cư xử giống và để UI biết
 * khi nào đáng gọi tra cứu).
 *
 * Số điện thoại KHÔNG định danh một người (cha con, vợ chồng dùng chung), nên có hai mức:
 * - chỉ trùng số điện thoại → cảnh báo mềm, vẫn cho tạo;
 * - trùng số điện thoại VÀ họ tên VÀ ngày sinh → backend chặn `409 PATIENT_SUSPECTED_DUPLICATE_PHONE`.
 */

/** Dưới ngần này chữ số thì không coi là số điện thoại để đối chiếu. */
export const MIN_PHONE_DIGITS = 9

/**
 * Chuẩn hóa về chỉ gồm chữ số, đầu số 0: `+84 912 345 678` và `84912345678` → `0912345678`.
 * Trả `null` nếu rỗng hoặc ít hơn {@link MIN_PHONE_DIGITS} chữ số.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (raw == null) return null
  const trimmed = raw.trim()
  let digits = trimmed.replace(/\D/g, '')
  if (!digits) return null
  const international = trimmed.startsWith('+') || (digits.startsWith('84') && digits.length >= 11)
  if (international && digits.startsWith('84')) digits = `0${digits.slice(2)}`
  return digits.length < MIN_PHONE_DIGITS ? null : digits
}

/** Hai số khớp nhau sau khi chuẩn hóa; số không hợp lệ thì không bao giờ khớp. */
export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizePhone(a)
  return na !== null && na === normalizePhone(b)
}

/** Bỏ dấu tiếng Việt (kể cả đ/Đ), chữ thường, gộp khoảng trắng — để "Nguyen Van A" khớp "Nguyễn Văn A". */
export function normalizeName(name: string | null | undefined): string {
  if (!name) return ''
  return name
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

/**
 * Cùng một người khi họ tên (đã chuẩn hóa) và ngày sinh (`YYYY-MM-DD`) giống nhau. Thiếu ngày sinh ở một
 * bên thì không đủ căn cứ để chặn.
 */
export function isSamePerson(
  nameA: string | null | undefined, dobA: string | null | undefined,
  nameB: string | null | undefined, dobB: string | null | undefined,
): boolean {
  const na = normalizeName(nameA)
  if (!na || !dobA || !dobB) return false
  return na === normalizeName(nameB) && dobA === dobB
}
