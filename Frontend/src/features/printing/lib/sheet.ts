import type { PatientDto, ReportDto } from '@/shared/api/dto'
import type { PrintSection } from '../api/printApi'
import { type Field, arrangeOverview } from './overview'
import { orDash } from './text'

/**
 * Dựng nội dung phiếu in từ dữ liệu API: nhãn, thứ tự, định dạng giá trị, người ký. Không vẽ gì ở đây, xem
 * `sheetHtml.ts`.
 *
 * Bản chép đôi của `PrintSheetFactory.java`; `doc/mau-in/doi-chieu-hai-duong-in.json` khóa hai đường in cho ra cùng
 * trường, cùng nhãn, cùng thứ tự.
 */

export type { Field } from './overview'

export const PATIENT_HEADING = 'THÔNG TIN BỆNH NHÂN'
export const NO_DATA = 'Chưa có dữ liệu — chờ tích hợp HIS'

/** Dữ liệu thô vừa lấy từ máy chủ cho một lần in (`fetchPrintSource`). */
export interface PrintSource {
  patient: Pick<PatientDto, 'patient_code' | 'full_name' | 'date_of_birth' | 'dob_precision' | 'age'
    | 'age_approximate' | 'gender' | 'social_insurance_no'>
  order: {
    order_code: string
    visit_code?: string | null
    ordering_doctor_name: string
    ordered_at_utc: string | null
  }
  accession_number: string
  department_name: string | null
  service_name: string | null
  device_name: string | null
  /** Báo cáo hiện hành; `null` khi ca chưa có báo cáo. */
  report: (Pick<ReportDto, 'status' | 'technique' | 'findings' | 'diagnosis' | 'conclusion' | 'recommendation'>
    & { created_by_name: string | null }) | null
  /** Payload của `clinical_snapshot`; `null` khi chỉ định chưa có dữ liệu lâm sàng. */
  snapshot: Record<string, unknown> | null
  /** Người đang bấm in, chỉ dùng cho dòng "In bởi", không bao giờ là người ký. */
  printed_by: string
  printed_at_utc: string
}

export type SheetColumn = [title: string, widthMm: number | null, centered: boolean]

export type SheetSection =
  | { kind: 'VITALS'; heading: string; cells: Field[] }
  | { kind: 'FIELDS'; heading: string; rows: Field[] }
  | { kind: 'TABLE'; heading: string; columns: SheetColumn[]; rows: string[][] }
  | { kind: 'BOXES'; heading: string; boxes: Field[] }
  | { kind: 'EMPTY'; heading: string }

export interface PrintSheet {
  form_code: string
  title: string
  accession_number: string
  patient_code: string
  /** Từng cặp ô trái/phải theo thứ tự, ô cuối (Chỉ định) chiếm cả hàng. */
  patient: Field[]
  sections: SheetSection[]
  signature: { date: string; role: string; name: string }
  printed_by: string
  printed_at: string
  qr: string
}

const FORMS: Record<PrintSection, { code: string; title: string }> = {
  OVERVIEW: { code: 'PK-01', title: 'KẾT QUẢ TỔNG QUAN KHÁM' },
  LABS: { code: 'PK-02', title: 'KẾT QUẢ XÉT NGHIỆM' },
  FUNCTIONAL: { code: 'PK-03', title: 'KẾT QUẢ CHẨN ĐOÁN HÌNH ẢNH' },
  DRUGS: { code: 'PK-04', title: 'ĐƠN THUỐC / VẬT TƯ TRONG PHIẾU KHÁM' },
  SURGERY: { code: 'PK-05', title: 'PHẪU THUẬT / THỦ THUẬT' },
}

const HOSPITAL_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hourCycle: 'h23',
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
})

/** Thời điểm tuyệt đối đổi sang giờ Việt Nam, không phụ thuộc múi giờ của máy đang in. */
function hospitalTime(iso: string) {
  const parts = Object.fromEntries(HOSPITAL_TIME.formatToParts(new Date(iso)).map(p => [p.type, p.value]))
  return {
    stamp: `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`,
    signDate: `Ngày ${parts.day} tháng ${parts.month} năm ${parts.year}`,
  }
}

const field = (label: string, value: string | null | undefined): Field => [label, orDash(value)]

/** Ngày sinh theo đúng độ chính xác đã biết, kèm tuổi; không có ngày sinh thì `null`, không bao giờ ra "0 tuổi". */
function birthAndAge(patient: PrintSource['patient']): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(patient.date_of_birth ?? '')
  if (!m) return null
  const [, year, month, day] = m
  const birth = { DAY: `${day}/${month}/${year}`, MONTH: `${month}/${year}`, YEAR: year }[patient.dob_precision]
  if (patient.age == null) return birth
  return `${birth} (${patient.dob_precision === 'DAY' ? '' : '~'}${patient.age} tuổi)`
}

const GENDER_LABEL: Record<PatientDto['gender'], string | null> = { M: 'Nam', F: 'Nữ', O: 'Khác', U: null }

function patientFields(source: PrintSource): Field[] {
  const { patient, order } = source
  return [
    field('Họ tên', patient.full_name.toUpperCase()),
    field('Mã bệnh nhân', patient.patient_code),
    field('Ngày sinh / Tuổi', birthAndAge(patient)),
    field('Giới tính', GENDER_LABEL[patient.gender]),
    field('Mã BHXH', patient.social_insurance_no),
    field('Mã LSVV', order.visit_code),
    field('Mã phiếu', order.order_code),
    field('Khoa chỉ định', source.department_name),
    field('Bác sĩ chỉ định', order.ordering_doctor_name),
    field('Thời gian chỉ định', order.ordered_at_utc && hospitalTime(order.ordered_at_utc).stamp),
    field('Chỉ định', source.service_name),
  ]
}

/** Chữ của một giá trị JSON. */
function textOf(value: unknown): string | null {
  if (value == null) return null
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

type Item = Record<string, unknown>
const valueOf = (item: Item, key: string) => orDash(textOf(item?.[key]))

/** `yyyy-MM-dd` thành `dd/MM/yyyy`; dạng khác giữ nguyên. */
const dayFirst = (value: string) => value.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1')

function table(
  heading: string,
  items: unknown,
  columns: SheetColumn[],
  read: (item: Item, index: string) => string[],
): SheetSection {
  if (!Array.isArray(items) || items.length === 0) return { kind: 'EMPTY', heading }
  return { kind: 'TABLE', heading, columns, rows: items.map((item, i) => read(item as Item, String(i + 1))) }
}

function overviewSections(overview: unknown): SheetSection[] {
  const heading = 'KHÁM VÀ CHẨN ĐOÁN'
  const isObject = typeof overview === 'object' && overview !== null && !Array.isArray(overview)
  const entries = isObject ? Object.entries(overview).map(([k, v]): [string, string | null] => [k, textOf(v)]) : []
  const { vitals, fields } = arrangeOverview(entries)
  const sections: SheetSection[] = []
  if (vitals.length > 0) sections.push({ kind: 'VITALS', heading: 'SINH HIỆU', cells: vitals })
  if (fields.length > 0) sections.push({ kind: 'FIELDS', heading, rows: fields })
  return sections.length > 0 ? sections : [{ kind: 'EMPTY', heading }]
}

function sectionsOf(section: PrintSection, source: PrintSource): SheetSection[] {
  const { snapshot, report } = source
  switch (section) {
    case 'OVERVIEW':
      return overviewSections(snapshot?.overview)
    case 'LABS':
      return [table('DANH SÁCH XÉT NGHIỆM', snapshot?.labs,
        [['STT', 12, true], ['Tên xét nghiệm', null, false], ['Trạng thái', 36, false]],
        item => [valueOf(item, 'stt'), valueOf(item, 'ten'), valueOf(item, 'trang_thai')])]
    case 'FUNCTIONAL':
      return [
        {
          kind: 'FIELDS',
          heading: 'THÔNG TIN DỊCH VỤ',
          rows: [
            field('Tên dịch vụ', source.service_name),
            field('Máy chụp', source.device_name),
            field('Chẩn đoán', report?.diagnosis),
          ],
        },
        {
          kind: 'BOXES',
          heading: 'KẾT QUẢ',
          boxes: [
            field('KỸ THUẬT', report?.technique),
            field('MÔ TẢ', report?.findings),
            field('KẾT LUẬN', report?.conclusion),
            field('KHUYẾN NGHỊ', report?.recommendation),
          ],
        },
      ]
    case 'DRUGS':
      return [table('DANH MỤC THUỐC / VẬT TƯ', snapshot?.drugs,
        [['STT', 12, true], ['Tên thuốc / vật tư', null, false], ['Số lượng', 28, true], ['Đơn vị', 28, false]],
        (item, index) => [index, valueOf(item, 'ten'), valueOf(item, 'so_luong'), valueOf(item, 'don_vi')])]
    case 'SURGERY':
      return [table('DANH SÁCH PHẪU THUẬT / THỦ THUẬT', snapshot?.surgery,
        [['STT', 12, true], ['Phẫu thuật / thủ thuật', null, false], ['Ngày thực hiện', 32, true], ['Ghi chú', 50, false]],
        (item, index) => [index, valueOf(item, 'ten'), dayFirst(valueOf(item, 'ngay')), valueOf(item, 'ghi_chu')])]
  }
}

/** Dựng một tờ phiếu cho một phần in. */
export function buildSheet(section: PrintSection, source: PrintSource): PrintSheet {
  const form = FORMS[section]
  const accession = orDash(source.accession_number)
  const printed = hospitalTime(source.printed_at_utc)
  return {
    form_code: form.code,
    title: form.title,
    accession_number: accession,
    patient_code: orDash(source.patient.patient_code),
    patient: patientFields(source),
    sections: sectionsOf(section, source),
    // Người ký chịu trách nhiệm nội dung của tờ, KHÔNG phải người đang bấm in.
    signature: section === 'FUNCTIONAL'
      ? { date: printed.signDate, role: 'BÁC SĨ ĐỌC KẾT QUẢ', name: orDash(source.report?.created_by_name) }
      : { date: printed.signDate, role: 'BÁC SĨ CHỈ ĐỊNH', name: orDash(source.order.ordering_doctor_name) },
    printed_by: orDash(source.printed_by),
    printed_at: printed.stamp,
    // Chỉ các mã đối chiếu: không đưa họ tên, ngày sinh, mã BHXH hay URL vào mã QR.
    qr: [accession, orDash(source.order.order_code), form.code].join('|'),
  }
}
