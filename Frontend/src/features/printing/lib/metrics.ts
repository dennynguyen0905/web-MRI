/**
 * Kích thước của phiếu in, tính bằng pt; vị trí đo từ mép trên trang.
 *
 * Bản chép đôi của `service/impl/PrintMetrics.java`: sửa một số ở đây thì sửa cả bên kia, nếu không hai đường in
 * lệch nhau. Mẫu đã duyệt: `doc/mau-in/Mau-phieu-in-thiet-ke-lai.pdf`.
 */

export const MM = 72 / 25.4

export const WIDTH = 180 * MM

/** Độ dày đường kẻ bảng và đường kẻ đậm ở đầu/chân trang. */
export const HAIRLINE = 0.7
export const RULE = 1.6

export const HEADER_TOP = 11 * MM
export const HEADER_HEIGHT = 13.1 * MM
export const HEADER_RULE_TOP = 27.1 * MM
export const LOGO_SIZE = 9 * MM
export const BARCODE_HEIGHT = 9 * MM
export const BARCODE_MAX_WIDTH = 42 * MM
/** Bề rộng tối đa của một vạch mã vạch: 0,25 mm. */
export const BAR_MODULE = 0.25 * MM

export const TITLE_TOP = 31.5 * MM
export const PATIENT_TOP = TITLE_TOP + 20.4 + MM + 11.6 + 3 * MM
/** Nội dung của trang thứ hai trở đi bắt đầu ngay dưới đầu trang. */
export const NEXT_BODY_TOP = 31.5 * MM

export const BODY_BOTTOM = 273.5 * MM
export const SIGN_TOP = 238.5 * MM
export const SIGN_HEIGHT = 35 * MM
/** Phần nội dung phải chừa ở trang cuối: khối ký cùng 2 mm khoảng thở phía trên. */
export const SIGN_RESERVE = SIGN_HEIGHT + 2 * MM
export const QR_SIZE = 22 * MM

export const FOOTER_TOP = 277 * MM
export const FOOTER_TEXT_TOP = 282 * MM

export const HEADING_LINE = 14.5

/** Kiểu chữ: độ đậm, cỡ chữ, chiều cao dòng và giãn chữ (theo cỡ chữ). */
export interface TextStyle {
  weight: 400 | 700
  size: number
  line: number
  italic?: boolean
  spacing?: number
}

export const STYLES = {
  text: { weight: 400, size: 9.6, line: 13.92 },
  bold: { weight: 700, size: 9.6, line: 13.92 },
  name: { weight: 700, size: 10.4, line: 10.4 * 1.45 },
  patientLabel: { weight: 400, size: 9, line: 13.92 },
  fieldLabel: { weight: 700, size: 9.2, line: 13.92 },
  heading: { weight: 700, size: 10, line: HEADING_LINE, spacing: 0.02 },
  vitalLabel: { weight: 700, size: 7.6, line: 9.5 },
  vitalValue: { weight: 700, size: 10, line: 13 },
  brand: { weight: 700, size: 13, line: 18.85, spacing: 0.04 },
  brandNote: { weight: 400, size: 7.8, line: 11.31 },
  code: { weight: 700, size: 6.8, line: 9.86 },
  title: { weight: 700, size: 17, line: 20.4 },
  form: { weight: 700, size: 8, line: 11.6, spacing: 0.16 },
  printed: { weight: 700, size: 7.8, line: 11.7 },
  printedNote: { weight: 400, size: 7.2, line: 10.8, italic: true },
  signDate: { weight: 400, size: 8.4, line: 12.18, italic: true },
  signRole: { weight: 700, size: 8.8, line: 12.76, spacing: 0.03 },
  signNote: { weight: 400, size: 7.6, line: 11.02, italic: true },
  signName: { weight: 700, size: 8.8, line: 12.76 },
  footer: { weight: 400, size: 7.6, line: 10.64, italic: true },
  pageNumber: { weight: 700, size: 7.6, line: 10.64 },
} satisfies Record<string, TextStyle>

export type StyleName = keyof typeof STYLES
