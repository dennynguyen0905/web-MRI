/**
 * Chuyển một thể tích NIfTI thành bộ ảnh DICOM MR để đẩy vào PACS.
 *
 * Vì sao phải chuyển: bộ ảnh MRI dùng cho phần AI của đồ án (BraTS…) phát hành dưới dạng NIfTI,
 * còn PACS chỉ hiểu DICOM (`doc/07-pacs-dicom.md` mục 5.3). Quan trọng hơn định dạng: NIfTI
 * **không có** tag định danh — không `PatientID`, không `AccessionNumber` — nên nếu đẩy nguyên vào
 * PACS thì không có đường nào nối study đó về ca chụp trong RIS.
 *
 * Cách giải quyết ở đây: **mọi tag định danh lấy từ hồ sơ RIS**, không lấy từ file. Nghĩa là
 *   - `PatientID` = `patient.patient_code`, `PatientName` = họ tên trong RIS,
 *   - `AccessionNumber` = `study.accession_number` (khóa RIS ↔ PACS, `doc/07` mục 7.4),
 *   - `StudyInstanceUID` = UID ca chụp nếu đã có, không thì sinh mới và trả về để RIS ghi lại.
 *
 * Việc này cũng đúng nguyên tắc **không dùng dữ liệu bệnh nhân thật**: dù file NIfTI gốc là ảnh
 * nghiên cứu của người thật, ảnh sinh ra mang danh tính **giả lập trong RIS**, và NIfTI vốn không
 * chứa tên tuổi nên không có gì để lọt ra.
 *
 * Ảnh sinh ra được đánh dấu `ImageType = DERIVED\SECONDARY` kèm `DerivationDescription`: đây là
 * ảnh **dẫn xuất**, không phải ảnh gốc từ máy chụp — người đọc phim phải thấy được điều đó.
 */

import {
  MR_IMAGE_STORAGE, buildDicomFile, dsElement, generateUid, rawElement, strElement, usElement,
  type DicomElement,
} from './dicomWrite'
import { readVolumeValues, type NiftiVolume } from './nifti'
import type { DobPrecision, Gender } from './types'

/** Giá trị lưu trữ lớn nhất khi phải co giãn về 16-bit không dấu. */
const SCALED_MAX = 32767

export interface ConversionIdentity {
  patientCode: string
  patientFullName: string
  dateOfBirth: string | null
  dobPrecision: DobPrecision
  gender: Gender
  accessionNumber: string
  /** UID ca chụp đang có trong RIS; `null` thì sinh UID mới. */
  studyInstanceUid: string | null
  orderingDoctorName: string
  serviceName: string
  /** Thời điểm chỉ định / thực hiện, dùng cho StudyDate & StudyTime. */
  studyDateTime: string
}

export interface ConvertedSeries {
  seriesInstanceUid: string
  seriesNumber: number
  description: string
  instanceCount: number
}

export interface ConversionResult {
  files: File[]
  studyInstanceUid: string
  /** `true` nếu UID vừa được sinh (RIS chưa có ảnh cho ca này). */
  studyUidGenerated: boolean
  series: ConvertedSeries[]
  /** Những điều người dùng cần biết trước khi đẩy lên PACS. */
  warnings: string[]
}

/* ----------------------------------------------------------------- Tiện ích */

/** `2026-08-09` hoặc `2026-08-09T10:00:00Z` → `20260809`. */
function dicomDate(value: string | null): string {
  if (!value) return ''
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  return match ? `${match[1]}${match[2]}${match[3]}` : ''
}

/** `2026-08-09T10:20:30Z` → `102030`. */
function dicomTime(value: string | null): string {
  if (!value) return ''
  const match = /T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(value)
  return match ? `${match[1]}${match[2]}${match[3] ?? '00'}` : ''
}

/**
 * Giới tính RIS → `PatientSex` (0010,0040).
 *
 * `U` ("không rõ") được ghi thành **rỗng**, không phải `O`: `O` trong DICOM nghĩa là "other"
 * (giới tính khác), khác hẳn "chưa biết". Đây chính là câu P-05 còn [CHƯA CHỐT] ở
 * `doc/07-pacs-dicom.md` mục 10 — chọn cách không khẳng định sai, nhóm chốt lại thì sửa một chỗ này.
 */
const dicomSex = (gender: Gender): string => (gender === 'M' || gender === 'F' || gender === 'O' ? gender : '')

/**
 * Họ tên RIS → `PatientName` (PN).
 *
 * Quy tắc tách họ / tên vẫn là câu P-03 [CHƯA CHỐT] (`doc/07` mục 4.1), nên ở đây **không đoán**:
 * ghi cả chuỗi vào thành phần đầu (family name) và để các thành phần sau rỗng. Viewer hiện đúng
 * họ tên, và khi nhóm chốt quy tắc thì chỉ sửa hàm này.
 */
const dicomPersonName = (fullName: string): string => fullName.trim().replace(/\^/g, ' ')

const magnitude = (v: number[]) => Math.hypot(v[0], v[1], v[2])

const normalize = (v: number[]) => {
  const length = magnitude(v)
  return length === 0 ? [0, 0, 0] : v.map(x => x / length)
}

/**
 * Cột của ma trận affine NIfTI (hệ **RAS**) → hệ **LPS** của DICOM: đảo dấu hai trục đầu.
 * Bỏ bước này thì ảnh vào PACS bị lật trái–phải và trước–sau, viewer ghi nhãn L/R sai.
 */
const rasToLps = (v: number[]) => [-v[0], -v[1], v[2]]

const column = (affine: number[][], index: number) =>
  [affine[0][index], affine[1][index], affine[2][index]]

/** Nhường luồng cho trình duyệt vẽ lại — chuyển vài trăm lát không được làm đứng giao diện. */
const yieldToBrowser = () => new Promise<void>(resolve => { setTimeout(resolve, 0) })

/* --------------------------------------------------------------- Chuyển đổi */

/**
 * Chuyển `volume` thành danh sách `File` DICOM (một file cho mỗi lát của mỗi thể tích).
 *
 * File 4D (BraTS có 4 chuỗi xung trong một file) thành **nhiều series**, mỗi thể tích một series —
 * đúng cách PACS và viewer trình bày các chuỗi xung của một ca.
 */
export async function convertNiftiToDicom(options: {
  volume: NiftiVolume
  identity: ConversionIdentity
  sourceFileName: string
  onProgress?: (ratio: number) => void
}): Promise<ConversionResult> {
  const { volume, identity, sourceFileName } = options
  const { header } = volume
  const [nx, ny, nz] = header.size

  const studyUidGenerated = !identity.studyInstanceUid
  const studyInstanceUid = identity.studyInstanceUid ?? generateUid()
  const frameOfReferenceUid = generateUid()

  const warnings: string[] = []
  if (header.affineSource === 'pixdim') {
    warnings.push(
      'File không có ma trận hướng (cả sform và qform đều trống) nên hướng giải phẫu được đặt mặc '
      + 'định — nhãn trái/phải trên viewer có thể không đúng.',
    )
  }
  /*
   * Ngày sinh chỉ biết năm/tháng: **không bịa** ngày 01 để điền vào (0010,0030). Đây đúng là câu
   * P-04 ở `doc/07` mục 10 — chặn nghiệm thu "không ca nào ra Tuổi 0" — nên để trống và nói rõ,
   * thay vì ghi một ngày sai vào header mà sau này không sửa được trong PACS.
   */
  const birthDate = identity.dobPrecision === 'DAY' ? dicomDate(identity.dateOfBirth) : ''
  if (!birthDate && identity.dateOfBirth) {
    warnings.push(
      'Hồ sơ chỉ có năm (hoặc tháng) sinh nên tag PatientBirthDate để trống — không điền ngày giả '
      + 'vào header (câu P-04 chưa chốt).',
    )
  }

  // Hướng và khoảng cách: lấy từ affine của NIfTI, đổi sang hệ LPS của DICOM.
  const colI = rasToLps(column(header.affine, 0))
  const colJ = rasToLps(column(header.affine, 1))
  const colK = rasToLps(column(header.affine, 2))
  const origin = rasToLps(column(header.affine, 3))
  const orientation = [...normalize(colI), ...normalize(colJ)]
  const rowSpacing = magnitude(colJ) || header.spacing[1]
  const columnSpacing = magnitude(colI) || header.spacing[0]
  const sliceSpacing = magnitude(colK) || header.spacing[2]

  const studyDate = dicomDate(identity.studyDateTime)
  const studyTime = dicomTime(identity.studyDateTime)
  const sliceCount = nz
  const totalSlices = sliceCount * header.volumeCount
  const files: File[] = []
  const series: ConvertedSeries[] = []
  const baseName = sourceFileName.replace(/\.nii(\.gz)?$/i, '').replace(/[^\w.-]+/g, '_')
  let done = 0

  for (let t = 0; t < header.volumeCount; t++) {
    const values = readVolumeValues(volume, t)

    // Min/max tính trên **cả thể tích**, không phải từng lát: cùng một cửa sổ xám và cùng hệ số
    // rescale cho mọi lát, nếu không thì cuộn qua các lát thấy độ sáng nhảy.
    let realMin = Infinity
    let realMax = -Infinity
    for (let i = 0; i < values.length; i++) {
      const v = values[i]
      if (!Number.isFinite(v)) continue
      if (v < realMin) realMin = v
      if (v > realMax) realMax = v
    }
    if (!Number.isFinite(realMin) || !Number.isFinite(realMax)) {
      realMin = 0
      realMax = 0
    }

    /*
     * DICOM MR không có kiểu voxel số thực, nên dữ liệu float (BraTS thường là float32) được co về
     * 16-bit nguyên **kèm RescaleSlope/RescaleIntercept** — viewer nhân lại là ra đúng giá trị
     * gốc, không mất thông tin thang đo. Dữ liệu vốn đã là 16-bit nguyên thì copy thẳng.
     */
    const passthrough16 = (header.datatype === 4 || header.datatype === 512 || header.datatype === 2)
      && header.sclSlope === 1 && header.sclInter === 0
    const signed = passthrough16 && header.datatype === 4
    const range = realMax - realMin
    const slope = passthrough16 ? 1 : (range === 0 ? 1 : range / SCALED_MAX)
    const intercept = passthrough16 ? 0 : realMin

    const seriesInstanceUid = generateUid()
    const description = header.volumeCount > 1
      ? `${identity.serviceName} — thể tích ${t + 1}/${header.volumeCount} (chuyển từ NIfTI)`
      : `${identity.serviceName} (chuyển từ NIfTI)`
    series.push({ seriesInstanceUid, seriesNumber: t + 1, description, instanceCount: sliceCount })

    for (let k = 0; k < sliceCount; k++) {
      const pixels = new Uint8Array(nx * ny * 2)
      const pixelView = new DataView(pixels.buffer)
      const sliceStart = k * nx * ny
      for (let p = 0; p < nx * ny; p++) {
        const real = values[sliceStart + p]
        const stored = passthrough16
          ? Math.round(real)
          : Math.round((real - intercept) / slope)
        if (signed) {
          pixelView.setInt16(p * 2, Math.max(-32768, Math.min(32767, stored)), true)
        } else {
          pixelView.setUint16(p * 2, Math.max(0, Math.min(65535, stored)), true)
        }
      }

      const position = [0, 1, 2].map(axis => origin[axis] + colK[axis] * k)
      const sopInstanceUid = generateUid()

      const dataset: DicomElement[] = [
        // UTF-8 để họ tên tiếng Việt không mất dấu trong PACS và trên viewer.
        strElement(0x0008, 0x0005, 'CS', 'ISO_IR 192'),
        strElement(0x0008, 0x0008, 'CS', 'DERIVED\\SECONDARY'),
        strElement(0x0008, 0x0016, 'UI', MR_IMAGE_STORAGE),
        strElement(0x0008, 0x0018, 'UI', sopInstanceUid),
        strElement(0x0008, 0x0020, 'DA', studyDate),
        strElement(0x0008, 0x0021, 'DA', studyDate),
        strElement(0x0008, 0x0023, 'DA', studyDate),
        strElement(0x0008, 0x0030, 'TM', studyTime),
        strElement(0x0008, 0x0031, 'TM', studyTime),
        strElement(0x0008, 0x0033, 'TM', studyTime),
        strElement(0x0008, 0x0050, 'SH', identity.accessionNumber),
        strElement(0x0008, 0x0060, 'CS', 'MR'),
        strElement(0x0008, 0x0070, 'LO', 'VR-RIS PACS'),
        strElement(0x0008, 0x0090, 'PN', dicomPersonName(identity.orderingDoctorName)),
        strElement(0x0008, 0x1030, 'LO', identity.serviceName),
        strElement(0x0008, 0x103e, 'LO', description),
        strElement(0x0008, 0x2111, 'ST', `Chuyển từ file NIfTI "${sourceFileName}" bằng RIS; ảnh dẫn xuất, không phải ảnh gốc từ máy chụp.`),
        strElement(0x0010, 0x0010, 'PN', dicomPersonName(identity.patientFullName)),
        strElement(0x0010, 0x0020, 'LO', identity.patientCode),
        strElement(0x0010, 0x0030, 'DA', birthDate),
        strElement(0x0010, 0x0040, 'CS', dicomSex(identity.gender)),
        dsElement(0x0018, 0x0050, sliceSpacing),
        dsElement(0x0018, 0x0088, sliceSpacing),
        strElement(0x0020, 0x000d, 'UI', studyInstanceUid),
        strElement(0x0020, 0x000e, 'UI', seriesInstanceUid),
        strElement(0x0020, 0x0010, 'SH', identity.accessionNumber.slice(0, 16)),
        strElement(0x0020, 0x0011, 'IS', String(t + 1)),
        strElement(0x0020, 0x0013, 'IS', String(k + 1)),
        dsElement(0x0020, 0x0032, position[0], position[1], position[2]),
        dsElement(0x0020, 0x0037, ...orientation),
        strElement(0x0020, 0x0052, 'UI', frameOfReferenceUid),
        dsElement(0x0020, 0x1041, position[2]),
        usElement(0x0028, 0x0002, 1),
        strElement(0x0028, 0x0004, 'CS', 'MONOCHROME2'),
        usElement(0x0028, 0x0010, ny),
        usElement(0x0028, 0x0011, nx),
        dsElement(0x0028, 0x0030, rowSpacing, columnSpacing),
        usElement(0x0028, 0x0100, 16),
        usElement(0x0028, 0x0101, 16),
        usElement(0x0028, 0x0102, 15),
        usElement(0x0028, 0x0103, signed ? 1 : 0),
        dsElement(0x0028, 0x1050, (realMin + realMax) / 2),
        dsElement(0x0028, 0x1051, range === 0 ? 1 : range),
        dsElement(0x0028, 0x1052, intercept),
        dsElement(0x0028, 0x1053, slope),
        rawElement(0x7fe0, 0x0010, 'OW', pixels),
      ]

      const bytes = buildDicomFile({ sopClassUid: MR_IMAGE_STORAGE, sopInstanceUid, dataset })
      const name = `${baseName}_s${t + 1}_${String(k + 1).padStart(4, '0')}.dcm`
      files.push(new File([bytes], name, { type: 'application/dicom' }))

      done++
      // Nhường luồng theo lát để thanh tiến độ chạy thật, không nhảy một phát từ 0 lên 100.
      if (done % 16 === 0) {
        options.onProgress?.(done / totalSlices)
        await yieldToBrowser()
      }
    }
  }

  options.onProgress?.(1)
  return { files, studyInstanceUid, studyUidGenerated, series, warnings }
}
