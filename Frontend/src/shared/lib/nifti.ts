/**
 * Đọc file NIfTI-1 (`.nii`, `.nii.gz`) ngay trong trình duyệt.
 *
 * Vì sao cần: bộ ảnh MRI dùng cho phần AI của đồ án (BraTS và các bộ nghiên cứu khác) phát hành
 * dưới dạng NIfTI, không phải DICOM. PACS chỉ hiểu DICOM, nên phải chuyển đổi — xem
 * `niftiToDicom.ts`. File này **chỉ đọc**, không ghi gì.
 *
 * Phạm vi: NIfTI-1 một file (`magic = "n+1"`), cả hai thứ tự byte, 8 kiểu dữ liệu số thực/nguyên
 * hay gặp. NIfTI-2 và cặp `.hdr`/`.img` rời **chưa hỗ trợ** — báo lỗi rõ thay vì đọc sai.
 * Nguồn: NIfTI-1 header specification (nifti1.h).
 */

import { readWholeFile } from './fileBytes'

const HEADER_BYTES = 348
const NIFTI1_SIZEOF_HDR = 348
const NIFTI2_SIZEOF_HDR = 540

/** Mã `datatype` của NIfTI-1 mà bộ đọc này hiểu. */
const DATATYPES: Record<number, { name: string; bytes: number; signed: boolean; float: boolean }> = {
  2: { name: 'uint8', bytes: 1, signed: false, float: false },
  4: { name: 'int16', bytes: 2, signed: true, float: false },
  8: { name: 'int32', bytes: 4, signed: true, float: false },
  16: { name: 'float32', bytes: 4, signed: true, float: true },
  64: { name: 'float64', bytes: 8, signed: true, float: true },
  256: { name: 'int8', bytes: 1, signed: true, float: false },
  512: { name: 'uint16', bytes: 2, signed: false, float: false },
  768: { name: 'uint32', bytes: 4, signed: false, float: false },
}

/** Lỗi đọc NIfTI — thông điệp viết cho người dùng cuối đọc, không phải lập trình viên. */
export class NiftiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NiftiError'
  }
}

export interface NiftiHeader {
  littleEndian: boolean
  /** Số chiều thực (dim[0]). */
  dimensionCount: number
  /** `[nx, ny, nz]` — số voxel theo i, j, k. */
  size: [number, number, number]
  /** Số thể tích theo chiều thứ 4 (dim[4]); 1 nếu file 3D. BraTS 4D có 4 (bốn chuỗi xung). */
  volumeCount: number
  datatype: number
  datatypeName: string
  bytesPerVoxel: number
  /** `[di, dj, dk]` mm — khoảng cách voxel. */
  spacing: [number, number, number]
  /** Hệ số đổi giá trị lưu trữ sang giá trị thật: `real = stored * sclSlope + sclInter`. */
  sclSlope: number
  sclInter: number
  /** Byte bắt đầu của khối voxel. */
  voxOffset: number
  /** Mô tả tự do trong header (`descrip`). */
  description: string
  /**
   * Ma trận 3×4 đưa voxel `(i, j, k)` về tọa độ **RAS** của NIfTI (mm).
   * Cột 0/1/2 là hướng của i/j/k đã nhân khoảng cách; cột 3 là gốc.
   */
  affine: number[][]
  /** Nguồn của `affine`: `sform`, `qform`, hay `pixdim` (không có thông tin hướng). */
  affineSource: 'sform' | 'qform' | 'pixdim'
}

export interface NiftiVolume {
  header: NiftiHeader
  /** Dữ liệu voxel đã giải nén, i chạy nhanh nhất rồi j, k, t. */
  data: ArrayBuffer
}

/* ----------------------------------------------------------------- Giải nén */

const isGzip = (bytes: Uint8Array) => bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b

/**
 * Giải nén gzip bằng `DecompressionStream` của trình duyệt (không thêm thư viện).
 * Môi trường không có API này (một số trình duyệt cũ, jsdom) thì báo lỗi rõ.
 */
async function gunzip(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const Ctor = (globalThis as { DecompressionStream?: typeof DecompressionStream }).DecompressionStream
  if (typeof Ctor !== 'function') {
    throw new NiftiError(
      'Trình duyệt này không giải nén được .nii.gz — hãy giải nén ra .nii rồi chọn lại file.',
    )
  }
  const stream = new Blob([buffer]).stream().pipeThrough(new Ctor('gzip'))
  return new Response(stream).arrayBuffer()
}

/* -------------------------------------------------------------- Đọc header */

/** Quaternion trong `qform` → ba cột hướng của ma trận affine (nifti1.h, `nifti_quatern_to_mat44`). */
function rotationFromQuaternion(b: number, c: number, d: number): number[][] {
  const aSquared = 1 - (b * b + c * c + d * d)
  const a = aSquared > 0 ? Math.sqrt(aSquared) : 0
  return [
    [a * a + b * b - c * c - d * d, 2 * (b * c - a * d), 2 * (b * d + a * c)],
    [2 * (b * c + a * d), a * a + c * c - b * b - d * d, 2 * (c * d - a * b)],
    [2 * (b * d - a * c), 2 * (c * d + a * b), a * a + d * d - c * c - b * b],
  ]
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = ''
  for (let i = 0; i < length; i++) {
    const code = view.getUint8(offset + i)
    if (code === 0) break
    out += String.fromCharCode(code)
  }
  return out.trim()
}

export function parseNiftiHeader(buffer: ArrayBuffer): NiftiHeader {
  if (buffer.byteLength < HEADER_BYTES) {
    throw new NiftiError('File ngắn hơn một header NIfTI (348 byte) — file hỏng hoặc không phải NIfTI.')
  }
  const view = new DataView(buffer)

  /*
   * `sizeof_hdr` cho biết cả phiên bản lẫn thứ tự byte. Phải thử **cả hai** thứ tự rồi mới kết
   * luận: chỉ đọc lại theo big-endian và so với 348 thì file NIfTI-2 little-endian (540) bị báo
   * là "không phải NIfTI" thay vì "NIfTI-2 chưa hỗ trợ".
   */
  const asLittle = view.getInt32(0, true)
  const asBig = view.getInt32(0, false)
  if (asLittle === NIFTI2_SIZEOF_HDR || asBig === NIFTI2_SIZEOF_HDR) {
    throw new NiftiError('File là NIfTI-2; bộ chuyển đổi hiện chỉ đọc NIfTI-1.')
  }
  if (asLittle !== NIFTI1_SIZEOF_HDR && asBig !== NIFTI1_SIZEOF_HDR) {
    throw new NiftiError('Không phải file NIfTI-1 (sizeof_hdr khác 348).')
  }
  const littleEndian = asLittle === NIFTI1_SIZEOF_HDR

  const magic = readAscii(view, 344, 4)
  if (magic === 'ni1') {
    throw new NiftiError(
      'File là cặp NIfTI rời .hdr/.img — bộ chuyển đổi chỉ nhận file .nii (hoặc .nii.gz) một file.',
    )
  }
  if (magic !== 'n+1') {
    throw new NiftiError(`Dấu hiệu NIfTI không hợp lệ ("${magic}") — file hỏng hoặc không phải NIfTI.`)
  }

  const i16 = (offset: number) => view.getInt16(offset, littleEndian)
  const f32 = (offset: number) => view.getFloat32(offset, littleEndian)

  const dimensionCount = i16(40)
  const nx = i16(42)
  const ny = i16(44)
  const nz = i16(46)
  const nt = i16(48)

  if (dimensionCount < 3) {
    throw new NiftiError(`Ảnh chỉ có ${dimensionCount} chiều — cần ít nhất 3 chiều để dựng chuỗi ảnh.`)
  }
  if (dimensionCount > 4) {
    throw new NiftiError(`Ảnh có ${dimensionCount} chiều — bộ chuyển đổi chỉ xử lý ảnh 3D hoặc 4D.`)
  }
  if (nx < 1 || ny < 1 || nz < 1) {
    throw new NiftiError('Kích thước ảnh trong header không hợp lệ.')
  }

  const datatype = i16(70)
  const spec = DATATYPES[datatype]
  if (!spec) {
    throw new NiftiError(
      `Kiểu dữ liệu voxel của NIfTI (datatype = ${datatype}) chưa được hỗ trợ `
      + '— cần uint8/int8/int16/uint16/int32/uint32/float32/float64.',
    )
  }

  const qfac = f32(76) < 0 ? -1 : 1
  const di = Math.abs(f32(80)) || 1
  const dj = Math.abs(f32(84)) || 1
  const dk = Math.abs(f32(88)) || 1

  const sclSlopeRaw = f32(112)
  const qformCode = i16(252)
  const sformCode = i16(254)

  /*
   * Ưu tiên sform (ma trận thẳng) rồi qform (quaternion) — đúng thứ tự nifti1.h khuyến nghị.
   * Không có cả hai thì chỉ còn khoảng cách voxel: ảnh vẫn xem được nhưng mất hướng giải phẫu,
   * nên `affineSource` được trả ra để giao diện cảnh báo.
   */
  let affine: number[][]
  let affineSource: NiftiHeader['affineSource']
  if (sformCode > 0) {
    affine = [
      [f32(280), f32(284), f32(288), f32(292)],
      [f32(296), f32(300), f32(304), f32(308)],
      [f32(312), f32(316), f32(320), f32(324)],
    ]
    affineSource = 'sform'
  } else if (qformCode > 0) {
    const r = rotationFromQuaternion(f32(256), f32(260), f32(264))
    const offset = [f32(268), f32(272), f32(276)]
    affine = [0, 1, 2].map(row => [
      r[row][0] * di,
      r[row][1] * dj,
      r[row][2] * dk * qfac,
      offset[row],
    ])
    affineSource = 'qform'
  } else {
    affine = [
      [di, 0, 0, 0],
      [0, dj, 0, 0],
      [0, 0, dk, 0],
    ]
    affineSource = 'pixdim'
  }

  return {
    littleEndian,
    dimensionCount,
    size: [nx, ny, nz],
    volumeCount: dimensionCount >= 4 ? Math.max(1, nt) : 1,
    datatype,
    datatypeName: spec.name,
    bytesPerVoxel: spec.bytes,
    spacing: [di, dj, dk],
    // scl_slope = 0 nghĩa là "không dùng" theo đặc tả, không phải "nhân với 0".
    sclSlope: sclSlopeRaw === 0 ? 1 : sclSlopeRaw,
    sclInter: f32(116),
    voxOffset: Math.max(HEADER_BYTES, Math.round(f32(108))),
    description: readAscii(view, 148, 80),
    affine,
    affineSource,
  }
}

/** Đọc cả file (giải nén nếu là `.gz`) và tách header + khối voxel. */
export async function readNiftiVolume(file: File): Promise<NiftiVolume> {
  const raw = await readWholeFile(file)
  const buffer = isGzip(new Uint8Array(raw.slice(0, 3))) ? await gunzip(raw) : raw
  const header = parseNiftiHeader(buffer)

  const [nx, ny, nz] = header.size
  const expected = nx * ny * nz * header.volumeCount * header.bytesPerVoxel
  const available = buffer.byteLength - header.voxOffset
  if (available < expected) {
    throw new NiftiError(
      `File thiếu dữ liệu ảnh: header khai ${expected.toLocaleString('vi-VN')} byte voxel `
      + `nhưng file chỉ còn ${Math.max(0, available).toLocaleString('vi-VN')} byte.`,
    )
  }

  return { header, data: buffer.slice(header.voxOffset, header.voxOffset + expected) }
}

/**
 * Đọc giá trị voxel ra `Float64Array` theo **giá trị thật** (đã nhân `scl_slope` và cộng
 * `scl_inter`) cho một thể tích 3D trong file (`volumeIndex` cho file 4D).
 */
export function readVolumeValues(volume: NiftiVolume, volumeIndex = 0): Float64Array {
  const { header, data } = volume
  const [nx, ny, nz] = header.size
  const voxels = nx * ny * nz
  const spec = DATATYPES[header.datatype]
  const byteOffset = volumeIndex * voxels * spec.bytes
  const view = new DataView(data, byteOffset, voxels * spec.bytes)
  const le = header.littleEndian

  const out = new Float64Array(voxels)
  for (let i = 0; i < voxels; i++) {
    const at = i * spec.bytes
    let raw: number
    switch (header.datatype) {
      case 2: raw = view.getUint8(at); break
      case 256: raw = view.getInt8(at); break
      case 4: raw = view.getInt16(at, le); break
      case 512: raw = view.getUint16(at, le); break
      case 8: raw = view.getInt32(at, le); break
      case 768: raw = view.getUint32(at, le); break
      case 16: raw = view.getFloat32(at, le); break
      default: raw = view.getFloat64(at, le); break
    }
    out[i] = raw * header.sclSlope + header.sclInter
  }
  return out
}
