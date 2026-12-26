import type { DobPrecision, Gender, Patient } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Parse thời điểm từ API thành `Date`. Quy ước của backend: `LocalDateTime` không kèm múi giờ (`2026-12-04T02:15:00`)
 * là **giờ địa phương của bệnh viện**, hiển thị nguyên giá trị đó. Chuỗi có `Z`/offset thì là thời điểm tuyệt đối.
 * Ngày thuần (`2026-12-04`, ngày sinh) cũng là ngày địa phương — không để `new Date` hiểu thành UTC 00:00
 * (lùi một ngày ở múi giờ âm).
 */
export function parseApiDate(iso: string): Date {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (dateOnly) return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
  return new Date(iso)
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = parseApiDate(iso)
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = parseApiDate(iso)
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function formatTimeShort(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = parseApiDate(iso)
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/**
 * Hôm nay dạng `YYYY-MM-DD`, dùng cho thuộc tính `max` của `input[type=date]`.
 *
 * Lỗi L1: không có `max`, form nhận được ngày sinh ở tương lai (ví dụ 2030-01-01). Backend
 * hiện cũng chưa chặn ở request (`PatientCreateRequest.dateOfBirth` thiếu `@PastOrPresent`):
 * `rule/AgeCalculator` chỉ ném lỗi lúc tính tuổi cho response, request bị rollback và người dùng
 * nhận lỗi 500. Chặn ở form là lớp phòng vệ đầu tiên — backend vẫn phải tự kiểm lại
 * (AGENTS.md mục 4: "Frontend không phải lớp bảo vệ").
 */
export function todayInput(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** `2026-08-09T…` → `2026-08-09`, dạng mà input[type=date] và query `date_from`/`date_to` dùng. */
export function toDateInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = parseApiDate(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Ngày sinh hiển thị theo độ chính xác đã lưu: chỉ có năm thì chỉ in năm. */
export function formatDob(iso: string | null, precision: DobPrecision): string {
  if (!iso) return '—'
  const d = parseApiDate(iso)
  if (precision === 'YEAR') return String(d.getFullYear())
  if (precision === 'MONTH') return `${pad(d.getMonth() + 1)}/${d.getFullYear()}`
  return formatDate(iso)
}

/**
 * Tuổi hiển thị. Backend trả sẵn `age` và `age_approximate`; khi `age_approximate` là true
 * (ngày sinh chỉ có năm hoặc tháng) thì in dạng xấp xỉ "~68", không in như số chính xác
 * (`doc/02-erd.md` mục 4.2). Không bao giờ ra "0" cho bệnh nhân chỉ có năm sinh
 * (`01-scope.md` mục 6 bước 10).
 */
export function formatAge(patient: Pick<Patient, 'age' | 'ageApproximate'>): string {
  if (patient.age == null) return '—'
  return patient.ageApproximate ? `~${patient.age}` : String(patient.age)
}

/** Tính tuổi từ ngày sinh — hiện chỉ test dùng; mock server có `ageOf` riêng, bản thật lấy `age` từ API. */
export function calcAge(iso: string | null, precision: DobPrecision, now = new Date()): number | null {
  if (!iso) return null
  const d = parseApiDate(iso)
  let age = now.getFullYear() - d.getFullYear()
  if (precision === 'DAY' || precision === 'MONTH') {
    const beforeBirthday =
      now.getMonth() < d.getMonth() ||
      (precision === 'DAY' && now.getMonth() === d.getMonth() && now.getDate() < d.getDate())
    if (beforeBirthday) age -= 1
  }
  return age < 0 ? null : age
}

export function genderLabel(g: Gender): string {
  return g === 'M' ? 'Nam' : g === 'F' ? 'Nữ' : g === 'O' ? 'Khác' : '—'
}

export function dash(v: string | null | undefined): string {
  return v == null || v === '' ? '—' : v
}

/** 3397 → "3.397" (dấu chấm phân cách nghìn kiểu Việt Nam). */
export function formatThousands(n: number): string {
  return n.toLocaleString('vi-VN')
}

export function compactNumber(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 2 : 1).replace(/\.0$/, '')}k`
  return String(n)
}
