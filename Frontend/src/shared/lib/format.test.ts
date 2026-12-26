import { describe, expect, it } from 'vitest'
import {
  calcAge, compactNumber, dash, formatAge, formatDate, formatDateTime, formatDob, formatThousands,
  formatTimeShort, genderLabel, toDateInput, todayInput,
} from '@/shared/lib/format'

/**
 * Khóa lại các quy tắc hiển thị tuổi / ngày của `format.ts`. Nối tiếp bộ test cũ
 * `Test_cases/unit/format.spec.ts` (bị xóa khi chuyển bộ QA sang Java, commit `5b615f0`) —
 * giữ nguyên ý định nghiệp vụ và mã truy vết TC-09.
 *
 * LƯU Ý VỀ MÚI GIỜ: `format.ts` đọc ngày bằng `getDate()/getMonth()/getHours()` (giờ địa
 * phương). Nên ở đây dùng chuỗi **không có hậu tố `Z`** khi cần chốt giờ/phút (JS hiểu là giờ
 * địa phương → kết quả như nhau trên mọi máy), và dùng mốc giữa ngày (10:30Z) khi chỉ cần chốt
 * ngày. Nếu dùng `…T00:00:00Z` thì máy ở múi giờ âm sẽ lùi một ngày và test đỏ oan.
 */

/**
 * TC-09 (`doc/12-seed-data-va-kich-ban-demo.md` mục 3.1) + `doc/02-erd.md` mục 4.2.
 *
 * Tuổi hiển thị đúng theo `dob_precision`: dạng xấp xỉ có tiền tố "~" khi không biết chắc đã qua
 * sinh nhật, và KHÔNG BAO GIỜ ra chuỗi "0" cho bệnh nhân chỉ có năm sinh (`01-scope.md` mục 6
 * bước 10). Seed tương ứng: BN2608436=DAY, BN2608484=MONTH, BN2608473/BN2608618=YEAR,
 * BN2608553=ngày sinh NULL.
 */
describe('TC-09: tuổi và ngày sinh theo dob_precision', () => {
  it('DAY: tuổi chính xác, không có tiền tố ~', () => {
    expect(formatAge({ age: 68, ageApproximate: false })).toBe('68')
  })

  it('MONTH/YEAR: tuổi xấp xỉ, có tiền tố ~', () => {
    expect(formatAge({ age: 68, ageApproximate: true })).toBe('~68')
  })

  it('ngày sinh NULL: hiển thị "—", không phải "0"', () => {
    expect(formatAge({ age: null, ageApproximate: false })).toBe('—')
    expect(formatAge({ age: null, ageApproximate: true })).toBe('—')
  })

  it('không bao giờ trả đúng chuỗi "0" khi chưa có ngày sinh', () => {
    // Chốt yêu cầu TC-09: nhánh age == null phải ra "—". Ai đổi formatAge sang trả "0" cho
    // age null thì test này đỏ.
    expect(formatAge({ age: null, ageApproximate: false })).not.toBe('0')
  })

  it('tuổi 0 (trẻ sơ sinh) vẫn in "0", không bị nhầm thành "—"', () => {
    // age == null mới là "chưa biết"; age === 0 là số thật, so sánh phải là `== null`.
    expect(formatAge({ age: 0, ageApproximate: false })).toBe('0')
    expect(formatAge({ age: 0, ageApproximate: true })).toBe('~0')
  })

  it('formatDob in theo đúng độ chính xác đã lưu', () => {
    expect(formatDob('1958-03-15T10:30:00', 'DAY')).toBe('15/03/1958')
    expect(formatDob('1958-03-01T10:30:00', 'MONTH')).toBe('03/1958')
    expect(formatDob('1958-01-01T10:30:00', 'YEAR')).toBe('1958')
    expect(formatDob(null, 'DAY')).toBe('—')
  })

  it('formatDob không để lộ ngày/tháng khi độ chính xác không cho biết', () => {
    // Bệnh nhân khai "sinh năm 1958" được lưu thành 1958-01-01; in cả ngày là bịa dữ liệu.
    expect(formatDob('1958-01-01T10:30:00', 'YEAR')).not.toContain('01/01')
    expect(formatDob('1958-03-01T10:30:00', 'MONTH')).not.toContain('01/03')
  })
})

describe('calcAge (chỉ dùng cho dữ liệu giả)', () => {
  const now = new Date('2026-11-26T10:30:00')

  it('YEAR: lấy hiệu năm, không trừ sinh nhật', () => {
    expect(calcAge('1958-01-01T10:30:00', 'YEAR', now)).toBe(68)
    // Cả ngày sinh cuối năm cũng vẫn 68 — vì chỉ biết năm thì không được đoán đã qua sinh nhật.
    expect(calcAge('1958-12-31T10:30:00', 'YEAR', now)).toBe(68)
  })

  it('DAY: trừ 1 khi chưa qua sinh nhật trong năm', () => {
    expect(calcAge('1958-12-31T10:30:00', 'DAY', now)).toBe(67)
    expect(calcAge('1958-01-01T10:30:00', 'DAY', now)).toBe(68)
  })

  it('DAY: cùng tháng thì so tiếp đến ngày', () => {
    expect(calcAge('1958-11-27T10:30:00', 'DAY', now)).toBe(67) // sinh nhật ngày mai
    expect(calcAge('1958-11-26T10:30:00', 'DAY', now)).toBe(68) // đúng ngày sinh nhật
    expect(calcAge('1958-11-25T10:30:00', 'DAY', now)).toBe(68)
  })

  it('MONTH: chỉ so đến tháng, không so ngày', () => {
    expect(calcAge('1958-12-01T10:30:00', 'MONTH', now)).toBe(67) // tháng sinh chưa tới
    expect(calcAge('1958-11-30T10:30:00', 'MONTH', now)).toBe(68) // cùng tháng → coi như đã qua
  })

  it('ngày sinh ở tương lai trả null (không trả số âm)', () => {
    // Liên quan lỗi L1 (xem Javadoc `todayInput`): backend ném IllegalArgumentException cho
    // trường hợp này, Frontend thì phải trả null chứ không in tuổi âm.
    expect(calcAge('2030-01-01T10:30:00', 'DAY', now)).toBeNull()
    expect(calcAge('2030-01-01T10:30:00', 'YEAR', now)).toBeNull()
  })

  it('không có ngày sinh trả null', () => {
    expect(calcAge(null, 'DAY', now)).toBeNull()
  })

  it('mặc định lấy thời điểm hiện tại khi không truyền `now`', () => {
    // Không chốt con số (sẽ sai mỗi năm), chỉ chốt là có dùng mốc hiện tại chứ không trả null.
    const age = calcAge('2000-06-15T10:30:00', 'DAY')
    expect(age).not.toBeNull()
    expect(age).toBeGreaterThanOrEqual(25)
  })
})

describe('các hàm định dạng ngày / giờ', () => {
  it('formatDate: dd/MM/yyyy, rỗng thành "—"', () => {
    expect(formatDate('2026-08-09T10:30:00Z')).toBe('09/08/2026')
    expect(formatDate(null)).toBe('—')
    expect(formatDate(undefined)).toBe('—')
    expect(formatDate('')).toBe('—')
  })

  it('formatDate đệm số 0 cho ngày và tháng một chữ số', () => {
    expect(formatDate('2026-01-05T10:30:00')).toBe('05/01/2026')
  })

  it('formatDateTime: thêm giờ:phút sau ngày', () => {
    expect(formatDateTime('2026-08-09T14:05:00')).toBe('09/08/2026 14:05')
    expect(formatDateTime('2026-08-09T09:00:00')).toBe('09/08/2026 09:00')
    expect(formatDateTime(null)).toBe('—')
  })

  it('formatTimeShort: cùng dữ liệu nhưng ngày dùng dấu gạch ngang', () => {
    // Hai hàm khác nhau đúng ở dấu phân cách ngày — chốt lại để không ai gộp nhầm thành một.
    expect(formatTimeShort('2026-08-09T14:05:00')).toBe('09-08-2026 14:05')
    expect(formatTimeShort(null)).toBe('—')
  })

  it('toDateInput: dạng YYYY-MM-DD cho input[type=date] và query date_from/date_to', () => {
    expect(toDateInput('2026-08-09T10:30:00Z')).toBe('2026-08-09')
    expect(toDateInput('2026-01-05T10:30:00')).toBe('2026-01-05')
    // Rỗng là chuỗi rỗng, KHÔNG phải "—": giá trị này đi thẳng vào value của input.
    expect(toDateInput(null)).toBe('')
    expect(toDateInput(undefined)).toBe('')
  })
})

/** Lớp phòng vệ đầu tiên của lỗi L1: thuộc tính `max` của ô ngày sinh. */
describe('todayInput (chặn ngày sinh tương lai, lỗi L1)', () => {
  it('trả về đúng dạng YYYY-MM-DD', () => {
    expect(todayInput(new Date(2026, 10, 26))).toBe('2026-11-26')
  })

  it('đệm số 0 cho tháng và ngày một chữ số', () => {
    expect(todayInput(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('không bao giờ trả chuỗi rỗng (rỗng thì `max` mất tác dụng)', () => {
    expect(todayInput()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('cùng khuôn với toDateInput để so sánh chuỗi được', () => {
    // `max={todayInput()}` so với value do toDateInput sinh ra, nên hai hàm phải cùng khuôn.
    const d = new Date(2026, 7, 9, 23, 30)
    expect(todayInput(d)).toBe('2026-08-09')
    expect(toDateInput(d.toISOString())).toBe(todayInput(d))
  })
})

describe('các hàm hiển thị khác', () => {
  it('genderLabel phủ đủ 3 giá trị + nhánh còn lại', () => {
    expect(genderLabel('M')).toBe('Nam')
    expect(genderLabel('F')).toBe('Nữ')
    expect(genderLabel('O')).toBe('Khác')
    // 'U' (unknown) của HL7 không in nhãn đoán bừa.
    expect(genderLabel('U')).toBe('—')
  })

  it('dash thay rỗng bằng "—"', () => {
    expect(dash(null)).toBe('—')
    expect(dash(undefined)).toBe('—')
    expect(dash('')).toBe('—')
    expect(dash('CT-01')).toBe('CT-01')
    // Chuỗi chỉ có khoảng trắng vẫn được coi là có dữ liệu (không trim).
    expect(dash(' ')).toBe(' ')
    expect(dash('0')).toBe('0')
  })

  it('formatThousands dùng dấu phân cách kiểu Việt Nam (dấu chấm)', () => {
    expect(formatThousands(3397)).toBe('3.397')
    expect(formatThousands(0)).toBe('0')
    expect(formatThousands(999)).toBe('999')
    expect(formatThousands(1234567)).toBe('1.234.567')
  })

  it('compactNumber: dưới 1000 in nguyên, từ 1000 rút gọn bằng "k"', () => {
    expect(compactNumber(0)).toBe('0')
    expect(compactNumber(999)).toBe('999')
    expect(compactNumber(1000)).toBe('1k') // phần ".0" bị cắt
    expect(compactNumber(1500)).toBe('1.5k')
    expect(compactNumber(9999)).toBe('10k') // toFixed(1) làm tròn lên
  })

  it('compactNumber: từ 10000 giữ 2 chữ số thập phân', () => {
    expect(compactNumber(12345)).toBe('12.35k')
    expect(compactNumber(123456)).toBe('123.46k')
  })
})
