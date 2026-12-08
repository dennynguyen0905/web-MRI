/**
 * Ghi file DICOM Part 10 (Explicit VR Little Endian) trong trình duyệt.
 *
 * Dùng cho đúng một việc: đóng gói một lát ảnh đã chuyển đổi từ NIfTI thành một SOP Instance để
 * đẩy vào PACS (`niftiToDicom.ts`). Không phải bộ ghi DICOM đa dụng — chỉ hỗ trợ các VR cần cho
 * MR Image Storage, không có sequence (SQ), không có ảnh nén.
 *
 * Nguyên tắc giữ nguyên: RIS **không lưu** ảnh. File dựng ở đây tồn tại trong bộ nhớ trình duyệt,
 * đi thẳng lên PACS rồi bị bỏ.
 */

/** Explicit VR Little Endian — transfer syntax duy nhất bộ ghi này sinh ra. */
export const EXPLICIT_VR_LE = '1.2.840.10008.1.2.1'

/** MR Image Storage. */
export const MR_IMAGE_STORAGE = '1.2.840.10008.5.1.4.1.1.4'

/**
 * UID của phần mềm này, theo dạng OID sinh từ UUID (`2.25.<uuid dạng thập phân>`) mà DICOM
 * PS3.5 B.2 cho phép dùng tự do — không cần xin cấp nhánh OID riêng.
 */
export const IMPLEMENTATION_CLASS_UID = '2.25.219716973485962861513306448103864160836'

export const IMPLEMENTATION_VERSION_NAME = 'VRRIS_NII2DCM_1'

/** VR có trường độ dài 4 byte (kèm 2 byte reserved) trong Explicit VR. */
const LONG_FORM_VRS = new Set(['OB', 'OW', 'OF', 'SQ', 'UT', 'UN', 'UR', 'UC'])

/** VR chuỗi đệm bằng `\0` thay vì khoảng trắng (chỉ UI theo PS3.5 bảng 6.2-1). */
const NULL_PADDED_VRS = new Set(['UI'])

export type Vr =
  | 'AE' | 'AS' | 'CS' | 'DA' | 'DS' | 'DT' | 'FD' | 'FL' | 'IS' | 'LO' | 'LT'
  | 'OB' | 'OW' | 'PN' | 'SH' | 'SL' | 'SS' | 'ST' | 'TM' | 'UI' | 'UL' | 'US'

export interface DicomElement {
  group: number
  element: number
  vr: Vr
  bytes: Uint8Array
}

const utf8 = new TextEncoder()

/* --------------------------------------------------------- Dựng từng element */

/** Element chuỗi. Giá trị nhiều thành phần nối bằng `\` theo đúng DICOM. */
export function strElement(group: number, element: number, vr: Vr, value: string): DicomElement {
  const encoded = utf8.encode(value)
  const padded = encoded.length % 2 === 0
    ? encoded
    : (() => {
      const out = new Uint8Array(encoded.length + 1)
      out.set(encoded)
      out[encoded.length] = NULL_PADDED_VRS.has(vr) ? 0x00 : 0x20
      return out
    })()
  return { group, element, vr, bytes: padded }
}

export function usElement(group: number, element: number, ...values: number[]): DicomElement {
  const bytes = new Uint8Array(values.length * 2)
  const view = new DataView(bytes.buffer)
  values.forEach((v, i) => view.setUint16(i * 2, v, true))
  return { group, element, vr: 'US', bytes }
}

export function ulElement(group: number, element: number, value: number): DicomElement {
  const bytes = new Uint8Array(4)
  new DataView(bytes.buffer).setUint32(0, value, true)
  return { group, element, vr: 'UL', bytes }
}

/** Element nhị phân thô (dùng cho `(0002,0001)` và PixelData). */
export function rawElement(group: number, element: number, vr: Vr, bytes: Uint8Array): DicomElement {
  if (bytes.length % 2 === 0) return { group, element, vr, bytes }
  const padded = new Uint8Array(bytes.length + 1)
  padded.set(bytes)
  return { group, element, vr, bytes: padded }
}

/**
 * Số thực cho VR `DS` — tối đa 16 ký tự theo PS3.5. Cắt bớt chữ số thập phân cho vừa thay vì
 * sinh file sai chuẩn (một số viewer từ chối hẳn file có DS quá dài).
 */
export function formatDs(value: number): string {
  if (!Number.isFinite(value)) return '0'
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value)
  /*
   * Lấy **nhiều chữ số có nghĩa nhất** mà vẫn vừa 16 ký tự, không phải số chữ số thập phân cố
   * định: `RescaleSlope` của ảnh float co về 16-bit cỡ 3e-5, làm tròn tới 6 số thập phân thành
   * `0.000031` là sai ~2% khi viewer nhân lại. DS cho phép cả dạng số mũ (PS3.5 bảng 6.2-1) nên
   * `toPrecision` dùng được.
   */
  for (let precision = 16; precision >= 1; precision--) {
    const text = Number(value.toPrecision(precision)).toString()
    if (text.length <= 16) return text
  }
  return value.toExponential(5).slice(0, 16)
}

export const dsElement = (group: number, element: number, ...values: number[]): DicomElement =>
  strElement(group, element, 'DS', values.map(formatDs).join('\\'))

/* ------------------------------------------------------------- Ghi thành file */

function elementLength(el: DicomElement): number {
  return (LONG_FORM_VRS.has(el.vr) ? 12 : 8) + el.bytes.length
}

function writeElement(out: Uint8Array, view: DataView, offset: number, el: DicomElement): number {
  view.setUint16(offset, el.group, true)
  view.setUint16(offset + 2, el.element, true)
  out[offset + 4] = el.vr.charCodeAt(0)
  out[offset + 5] = el.vr.charCodeAt(1)
  let at = offset + 6
  if (LONG_FORM_VRS.has(el.vr)) {
    view.setUint16(at, 0, true) // reserved
    view.setUint32(at + 2, el.bytes.length, true)
    at += 6
  } else {
    view.setUint16(at, el.bytes.length, true)
    at += 2
  }
  out.set(el.bytes, at)
  return at + el.bytes.length
}

const byTag = (a: DicomElement, b: DicomElement) =>
  (a.group - b.group) || (a.element - b.element)

/**
 * Ghép preamble 128 byte + `DICM` + File Meta Information (group 0002, có group length đúng) +
 * dataset thành một file DICOM hoàn chỉnh.
 *
 * `dataset` được **sắp xếp lại theo tag tăng dần** trước khi ghi: DICOM yêu cầu thứ tự này, và
 * người gọi không phải tự giữ thứ tự khi thêm tag mới.
 */
export function buildDicomFile(options: {
  sopClassUid: string
  sopInstanceUid: string
  dataset: DicomElement[]
}): Uint8Array<ArrayBuffer> {
  const meta: DicomElement[] = [
    rawElement(0x0002, 0x0001, 'OB', new Uint8Array([0x00, 0x01])),
    strElement(0x0002, 0x0002, 'UI', options.sopClassUid),
    strElement(0x0002, 0x0003, 'UI', options.sopInstanceUid),
    strElement(0x0002, 0x0010, 'UI', EXPLICIT_VR_LE),
    strElement(0x0002, 0x0012, 'UI', IMPLEMENTATION_CLASS_UID),
    strElement(0x0002, 0x0013, 'SH', IMPLEMENTATION_VERSION_NAME),
  ].sort(byTag)

  const metaBytes = meta.reduce((sum, el) => sum + elementLength(el), 0)
  const groupLength = ulElement(0x0002, 0x0000, metaBytes)

  const dataset = [...options.dataset].sort(byTag)
  const total = 128 + 4
    + elementLength(groupLength) + metaBytes
    + dataset.reduce((sum, el) => sum + elementLength(el), 0)

  const out = new Uint8Array(new ArrayBuffer(total))
  const view = new DataView(out.buffer)
  // 128 byte preamble để 0, rồi "DICM".
  out.set(utf8.encode('DICM'), 128)

  let offset = 132
  offset = writeElement(out, view, offset, groupLength)
  for (const el of meta) offset = writeElement(out, view, offset, el)
  for (const el of dataset) offset = writeElement(out, view, offset, el)
  return out
}

/* --------------------------------------------------------------------- UID */

/**
 * Sinh UID mới theo dạng `2.25.<UUID dạng số thập phân>` — cách DICOM PS3.5 B.2 cho phép tạo UID
 * duy nhất toàn cầu **không cần** nhánh OID được cấp. Dài tối đa 44 ký tự, trong giới hạn 64.
 *
 * Dùng `crypto.getRandomValues`, không dùng `Math.random`: hai lần tải ảnh trong cùng một phiên
 * không được sinh ra UID trùng nhau.
 */
export function generateUid(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  let value = 0n
  for (const b of bytes) value = (value << 8n) | BigInt(b)
  return `2.25.${value.toString()}`
}
