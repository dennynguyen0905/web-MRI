/**
 * Đọc **phần header** của một file DICOM ngay trong trình duyệt, chỉ để giao diện hiển thị trước
 * khi tải lên: file này thuộc study nào, chuỗi nào, modality gì.
 *
 * Giới hạn có chủ ý (R-02, `README` mục 0): RIS **không** lưu và **không** xử lý ảnh DICOM. Ở đây
 * chỉ đọc vài tag định danh trong vùng header rồi quên đi — pixel data không bao giờ được đọc, và
 * file gốc đi thẳng tới PACS, không được giữ lại trong RIS. Giá trị đọc được dùng để:
 *   - cảnh báo khi người dùng chọn lẫn file của bệnh nhân / ca khác (nhiều StudyInstanceUID),
 *   - cảnh báo khi modality không phải MR,
 *   - đếm số chuỗi (series) và số ảnh (instance) để hiện bảng xem trước.
 * PACS mới là nguồn sự thật: backend hỏi PACS tag định danh của ảnh vừa nạp và trả về UID chính thức.
 */

import { readFileHead } from './fileBytes'

/** Dùng lại ở nhiều nơi cùng với các hàm đọc DICOM, nên tiện tay xuất lại từ đây. */
export { readFileHead }

/* ------------------------------------------------------------------ Hằng số */

/** Số byte đầu file đủ để chứa header của mọi file DICOM thường gặp (preamble 128B + meta + dataset). */
const HEADER_SLICE_BYTES = 256 * 1024

const PREAMBLE_BYTES = 128

/** VR có độ dài 4 byte (kèm 2 byte reserved) trong Explicit VR. */
const LONG_VRS = new Set(['OB', 'OW', 'OF', 'OD', 'OL', 'OV', 'SQ', 'UT', 'UR', 'UC', 'OW', 'UN'])

const TRANSFER_SYNTAX = {
  IMPLICIT_VR_LE: '1.2.840.10008.1.2',
  EXPLICIT_VR_LE: '1.2.840.10008.1.2.1',
  EXPLICIT_VR_BE: '1.2.840.10008.1.2.2',
} as const

/** Tag cần lấy, viết dạng `gggg,eeee` chữ thường. */
const WANTED = {
  sopInstanceUid: '0008,0018',
  modality: '0008,0060',
  seriesDescription: '0008,103e',
  patientId: '0010,0020',
  studyInstanceUid: '0020,000d',
  seriesInstanceUid: '0020,000e',
  seriesNumber: '0020,0011',
  instanceNumber: '0020,0013',
  accessionNumber: '0008,0050',
  studyDate: '0008,0020',
} as const

/* -------------------------------------------------------------------- Kiểu */

export interface DicomHeader {
  studyInstanceUid: string | null
  seriesInstanceUid: string | null
  sopInstanceUid: string | null
  modality: string | null
  seriesDescription: string | null
  seriesNumber: string | null
  instanceNumber: string | null
  accessionNumber: string | null
  studyDate: string | null
  /** PatientID trong file, chỉ để đối chiếu (có lẫn nhiều bệnh nhân không) — **không** hiển thị ra UI. */
  patientId: string | null
  transferSyntaxUid: string | null
}

export const EMPTY_HEADER: DicomHeader = {
  studyInstanceUid: null,
  seriesInstanceUid: null,
  sopInstanceUid: null,
  modality: null,
  seriesDescription: null,
  seriesNumber: null,
  instanceNumber: null,
  accessionNumber: null,
  studyDate: null,
  patientId: null,
  transferSyntaxUid: null,
}

/* ----------------------------------------------------------------- Tiện ích */

const tagKey = (group: number, element: number) =>
  `${group.toString(16).padStart(4, '0')},${element.toString(16).padStart(4, '0')}`

/** Chuỗi DICOM là ASCII, có thể đệm bằng `\0` hoặc khoảng trắng ở cuối. */
function readText(view: DataView, offset: number, length: number): string {
  let out = ''
  for (let i = 0; i < length; i++) out += String.fromCharCode(view.getUint8(offset + i))
  let end = out.length
  while (end > 0 && (out[end - 1] === '\0' || out[end - 1].trim() === '')) end--
  return out.slice(0, end).trim()
}

/** `DICM` ở byte 128 — dấu hiệu của file DICOM Part 10. */
export function hasDicmMagic(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < PREAMBLE_BYTES + 4) return false
  const view = new DataView(buffer)
  return readText(view, PREAMBLE_BYTES, 4) === 'DICM'
}

/**
 * Bỏ qua một element có độ dài không xác định (`0xFFFFFFFF`, thường là SQ): tìm tới
 * SequenceDelimitationItem `(FFFE,E0DD)` + độ dài 0. Không tìm thấy thì trả `-1` để người gọi
 * dừng đọc — thà thiếu tag còn hơn đọc lệch khung rồi báo sai.
 */
function skipUndefinedLength(view: DataView, start: number): number {
  for (let i = start; i + 8 <= view.byteLength; i += 2) {
    if (
      view.getUint16(i, true) === 0xfffe
      && view.getUint16(i + 2, true) === 0xe0dd
      && view.getUint32(i + 4, true) === 0
    ) return i + 8
  }
  return -1
}

/* ------------------------------------------------------------------- Parser */

/**
 * Đọc các tag định danh trong `buffer` (nên là ~256 KB đầu file). Trả về các trường đọc được;
 * trường không gặp thì `null`. Không ném lỗi: file lạ chỉ cho ra header rỗng.
 */
export function parseDicomHeader(buffer: ArrayBuffer): DicomHeader {
  const result: DicomHeader = { ...EMPTY_HEADER }
  if (!hasDicmMagic(buffer)) return result

  const view = new DataView(buffer)
  let pos = PREAMBLE_BYTES + 4

  // File Meta Information (group 0002) luôn là Explicit VR Little Endian, bất kể dataset dùng gì.
  let explicitVr = true
  let littleEndian = true
  let inMeta = true

  const found = new Set<string>()
  const wantedCount = Object.keys(WANTED).length

  while (pos + 8 <= view.byteLength) {
    const group = view.getUint16(pos, littleEndian)
    const element = view.getUint16(pos + 2, littleEndian)

    // Hết group 0002 → chuyển sang transfer syntax của dataset.
    if (inMeta && group !== 0x0002) {
      inMeta = false
      const ts = result.transferSyntaxUid ?? TRANSFER_SYNTAX.EXPLICIT_VR_LE
      explicitVr = ts !== TRANSFER_SYNTAX.IMPLICIT_VR_LE
      littleEndian = ts !== TRANSFER_SYNTAX.EXPLICIT_VR_BE
      continue // đọc lại group/element theo endianness mới
    }

    pos += 4
    let length: number

    if (explicitVr) {
      if (pos + 2 > view.byteLength) break
      const vr = readText(view, pos, 2)
      pos += 2
      if (LONG_VRS.has(vr)) {
        if (pos + 6 > view.byteLength) break
        pos += 2 // reserved
        length = view.getUint32(pos, littleEndian)
        pos += 4
      } else {
        if (pos + 2 > view.byteLength) break
        length = view.getUint16(pos, littleEndian)
        pos += 2
      }
    } else {
      if (pos + 4 > view.byteLength) break
      length = view.getUint32(pos, littleEndian)
      pos += 4
    }

    // Item / delimiter của sequence có độ dài không xác định.
    if (length === 0xffffffff) {
      const next = skipUndefinedLength(view, pos)
      if (next < 0) break
      pos = next
      continue
    }

    if (length < 0 || pos + length > view.byteLength) break

    const key = tagKey(group, element)

    if (key === '0002,0010') {
      result.transferSyntaxUid = readText(view, pos, length)
    } else {
      // Mọi trường trong WANTED đều là `string | null` trong DicomHeader.
      const bucket = result as unknown as Record<string, string | null>
      for (const [field, wantedTag] of Object.entries(WANTED) as [keyof typeof WANTED, string][]) {
        if (wantedTag !== key) continue
        const text = readText(view, pos, length)
        bucket[field] = text === '' ? null : text
        found.add(field)
      }
    }

    pos += length

    // Qua group 0020 là đã đi hết vùng định danh — pixel data (7FE0) không bao giờ cần đọc.
    if (!inMeta && (found.size >= wantedCount || group > 0x0020)) break
  }

  return result
}

/** Số byte đủ để biết một file có phải DICOM Part 10 hay không (preamble + `DICM`). */
export const MAGIC_BYTES = PREAMBLE_BYTES + 4

/** Đọc header của một `File` — chỉ tải phần đầu file lên bộ nhớ, không đọc toàn bộ ảnh. */
export async function readDicomHeader(file: File): Promise<DicomHeader> {
  try {
    return parseDicomHeader(await readFileHead(file, Math.min(HEADER_SLICE_BYTES, file.size)))
  } catch {
    return { ...EMPTY_HEADER }
  }
}
