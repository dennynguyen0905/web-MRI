/**
 * Chuẩn hóa và ngắt dòng chữ cho phiếu in.
 *
 * Bản chép đôi của `rule/PrintText.java`: hai đường in (trình duyệt và PDF máy chủ) phải ngắt dòng giống nhau.
 * Sửa một bên thì sửa cả bên kia; `doc/mau-in/doi-chieu-hai-duong-in.json` khóa hai bên (`parity.test.ts`).
 */

/** Ký hiệu in ra khi ô không có giá trị. */
export const MISSING = '—'

const EPSILON = 1e-6

/** Bề rộng của một ký tự theo font và cỡ chữ đang dùng, tính bằng pt. */
export type CharWidth = (char: string) => number

/**
 * Đưa chữ nhập tay về dạng in được mà không làm mất nội dung: dấu tiếng Việt tổ hợp về dạng dựng sẵn, mọi kiểu
 * xuống dòng về một kiểu, bỏ các ký tự vô hình (vốn không có hình để in).
 */
export function cleanText(raw: string | null | undefined): string {
  if (raw == null) return ''
  const cleaned = raw
    .normalize('NFC')
    .replace(/\r\n|[\r\v\f\u0085\u2028\u2029]/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/\u2011/g, '-')
    // Bỏ đúng các ký tự điều khiển: đây là mục đích của biểu thức, không phải gõ nhầm.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000e-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
  return trimSpacesAndNewlines(cleaned)
}

/*
 * Hai hàm cắt dưới đây viết bằng vòng lặp thay cho /^[ \n]+|[ \n]+$/ và / +$/: hai biểu thức đó quay lui nên
 * chạy O(n²) với chuỗi có nhiều dấu cách ở giữa (Sonar S8786). Cố ý không dùng trim()/trimEnd(), vì chúng còn
 * cắt cả các khoảng trắng khác, làm lệch với PrintText.java.
 */

/** Bỏ dấu cách và xuống dòng ở hai đầu chuỗi. */
function trimSpacesAndNewlines(s: string): string {
  let start = 0
  let end = s.length
  while (start < end && (s[start] === ' ' || s[start] === '\n')) start++
  while (end > start && (s[end - 1] === ' ' || s[end - 1] === '\n')) end--
  return s.slice(start, end)
}

/** Bỏ dấu cách ở cuối chuỗi. */
function trimTrailingSpaces(s: string): string {
  let end = s.length
  while (end > 0 && s[end - 1] === ' ') end--
  return s.slice(0, end)
}

/** Giá trị đã chuẩn hóa; không có gì để in thì trả dấu gạch ngang. */
export function orDash(raw: string | null | undefined): string {
  return cleanText(raw) || MISSING
}

/** Bỏ dấu, hoa thường và mọi ký tự ngăn cách: "Huyết áp" và "huyet_ap" cùng ra "huyetap". */
export function fold(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/** Tổng bề rộng của một chuỗi, không tính co chữ (kerning). */
export function widthOf(text: string, width: CharWidth): number {
  let sum = 0
  for (const char of text) sum += width(char)
  return sum
}

/** Ngắt chữ thành các dòng vừa bề rộng cho trước; giữ nguyên chỗ xuống dòng, từ quá dài thì cắt theo ký tự. */
export function wrapText(text: string, maxWidth: number, width: CharWidth): string[] {
  return text.split('\n').flatMap(paragraph => wrapParagraph(paragraph, maxWidth + EPSILON, width))
}

function wrapParagraph(paragraph: string, max: number, width: CharWidth): string[] {
  const lines: string[] = []
  let line = ''
  let used = 0
  for (const token of paragraph.match(/ +|[^ ]+/g) ?? []) {
    const spaces = token[0] === ' '
    const tokenWidth = widthOf(token, width)
    if (!spaces && used + tokenWidth > max) {
      const done = trimTrailingSpaces(line)
      if (done) lines.push(done)
      line = ''
      used = 0
    }
    if (spaces || tokenWidth <= max) {
      line += token
      used += tokenWidth
      continue
    }
    for (const char of token) {
      const charWidth = width(char)
      if (used + charWidth > max && line) {
        lines.push(line)
        line = ''
        used = 0
      }
      line += char
      used += charWidth
    }
  }
  lines.push(trimTrailingSpaces(line))
  return lines
}
