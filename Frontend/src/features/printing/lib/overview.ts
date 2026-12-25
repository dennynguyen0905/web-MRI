import { MISSING, fold, orDash } from './text'

/** Một nhãn và giá trị đã sẵn sàng để in. */
export type Field = [label: string, value: string]

const VITALS = ['Huyết áp', 'Nhịp tim', 'Nhịp thở', 'Nhiệt độ', 'SpO2', 'Cân nặng/Chiều cao']

const FIELDS = [
  'Lý do khám', 'Bệnh sử', 'Tiền sử', 'Dị ứng', 'Khám lâm sàng', 'Khoa khám', 'Chẩn đoán phiếu khám', 'Hướng xử trí',
]

const LABEL_BY_KEY = new Map([...VITALS, ...FIELDS].map(label => [fold(label), label]))

/**
 * Xếp các khóa của `clinical_snapshot.overview` vào đúng chỗ trên tờ "Kết quả tổng quan khám".
 *
 * Khóa của overview không cố định: dữ liệu mẫu cũ dùng `huyet_ap`, dữ liệu nhập trong RIS dùng `Huyết áp`, người
 * dùng còn tự thêm mục mới. Khóa nhận ra được thì in dưới nhãn chuẩn; khóa lạ in nguyên tên ở cuối bảng, **không bỏ**.
 * `vitals` rỗng nghĩa là không có chỉ số nào, bỏ cả mục SINH HIỆU.
 *
 * Bản chép đôi của `rule/PrintOverviewFields.java`.
 */
export function arrangeOverview(entries: [key: string, value: string | null][]): { vitals: Field[]; fields: Field[] } {
  const known = new Map<string, string>()
  const unknown: Field[] = []
  for (const [key, value] of entries) {
    const label = LABEL_BY_KEY.get(fold(key))
    // Hai khóa cùng quy về một nhãn thì khóa sau in riêng với tên gốc, không ghi đè khóa trước.
    if (label == null || known.has(label)) unknown.push([orDash(key), orDash(value)])
    else known.set(label, orDash(value))
  }
  const vitals = VITALS.map((label): Field => [label, known.get(label) ?? MISSING])
  return {
    vitals: vitals.some(([, value]) => value !== MISSING) ? vitals : [],
    fields: [...FIELDS.filter(f => known.has(f)).map((f): Field => [f, known.get(f)!]), ...unknown],
  }
}
