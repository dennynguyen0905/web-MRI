import { Blob as NodeBlob } from 'node:buffer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NiftiError, parseNiftiHeader, readNiftiVolume, readVolumeValues } from './nifti'

/* --------------------------------------- Dựng file NIfTI-1 giả (dữ liệu bịa) */

interface RawOptions {
  dims?: number
  size?: [number, number, number]
  volumes?: number
  datatype?: number
  bytesPerVoxel?: number
  qform?: { b: number; c: number; d: number; offset: [number, number, number]; qfac?: number }
  spacing?: [number, number, number]
  magic?: string
  sizeofHdr?: number
  littleEndian?: boolean
  voxOffset?: number
  description?: string
  /** Ghi giá trị voxel vào khối dữ liệu. */
  writeVoxel?: (view: DataView, at: number, i: number, le: boolean) => void
  /** Bớt số byte voxel ở cuối để giả lập file cụt. */
  truncateBy?: number
}

/** Dựng nguyên một file `.nii` (header 348 byte + 4 byte đệm + voxel). */
function buildRaw(o: RawOptions = {}): ArrayBuffer {
  const le = o.littleEndian ?? true
  const size = o.size ?? [2, 2, 2]
  const volumes = o.volumes ?? 1
  const bpv = o.bytesPerVoxel ?? 2
  const voxOffset = o.voxOffset ?? 352
  const voxels = size[0] * size[1] * size[2] * volumes
  const total = voxOffset + voxels * bpv - (o.truncateBy ?? 0)
  const buf = new ArrayBuffer(Math.max(348, total))
  const h = new DataView(buf)
  h.setInt32(0, o.sizeofHdr ?? 348, le)
  h.setInt16(40, o.dims ?? (volumes > 1 ? 4 : 3), le)
  h.setInt16(42, size[0], le)
  h.setInt16(44, size[1], le)
  h.setInt16(46, size[2], le)
  h.setInt16(48, volumes, le)
  h.setInt16(70, o.datatype ?? 4, le)
  const sp = o.spacing ?? [1, 1, 1]
  h.setFloat32(76, o.qform?.qfac ?? 1, le)
  h.setFloat32(80, sp[0], le)
  h.setFloat32(84, sp[1], le)
  h.setFloat32(88, sp[2], le)
  h.setFloat32(108, voxOffset, le)
  if (o.qform) {
    h.setInt16(252, 1, le)
    h.setFloat32(256, o.qform.b, le)
    h.setFloat32(260, o.qform.c, le)
    h.setFloat32(264, o.qform.d, le)
    h.setFloat32(268, o.qform.offset[0], le)
    h.setFloat32(272, o.qform.offset[1], le)
    h.setFloat32(276, o.qform.offset[2], le)
  }
  const desc = o.description ?? ''
  for (let i = 0; i < desc.length; i++) h.setUint8(148 + i, desc.charCodeAt(i))
  const magic = o.magic ?? 'n+1'
  for (let i = 0; i < magic.length; i++) h.setUint8(344 + i, magic.charCodeAt(i))
  if (o.writeVoxel && total > voxOffset) {
    for (let i = 0; i < voxels; i++) {
      const at = voxOffset + i * bpv
      if (at + bpv <= buf.byteLength) o.writeVoxel(h, at, i, le)
    }
  }
  return buf
}

const fileOf = (buf: ArrayBuffer | Uint8Array<ArrayBuffer>, name = 'brain.nii') => new File([buf], name)

async function gzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  // Blob của jsdom không có `.stream()` — đi qua Response để lấy ReadableStream.
  const stream = new Response(new Uint8Array(buf)).body!.pipeThrough(new CompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}

/* --------------------------------------------------------------------- Test */

describe('parseNiftiHeader — các nhánh còn lại', () => {
  it('dùng qform (quaternion) khi không có sform; qfac âm đảo chiều k', () => {
    // Quaternion (0,0,1): quay 180° quanh trục z → i, j đổi dấu.
    const h = parseNiftiHeader(buildRaw({
      spacing: [2, 3, 4],
      qform: { b: 0, c: 0, d: 1, offset: [10, 20, 30], qfac: -1 },
    }))
    expect(h.affineSource).toBe('qform')
    const rounded = h.affine.map(row => row.map(v => Math.round(v * 1000) / 1000 + 0))
    expect(rounded).toEqual([
      [-2, 0, 0, 10],
      [0, -3, 0, 20],
      [0, 0, -4, 30],
    ])
  })

  it('qform với quaternion đơn vị (0,0,0) cho ma trận đơn vị nhân khoảng cách', () => {
    const h = parseNiftiHeader(buildRaw({ spacing: [1.5, 1.5, 3], qform: { b: 0, c: 0, d: 0, offset: [0, 0, 0] } }))
    expect(h.affine).toEqual([
      [1.5, 0, 0, 0],
      [0, 1.5, 0, 0],
      [0, 0, 3, 0],
    ])
  })

  it('khoảng cách voxel bằng 0 thì coi là 1; đọc mô tả descrip', () => {
    const h = parseNiftiHeader(buildRaw({ spacing: [0, -2, 0], description: 'BraTS demo  ' }))
    expect(h.spacing).toEqual([1, 2, 1])
    expect(h.description).toBe('BraTS demo')
  })

  it('vox_offset nhỏ hơn 348 bị nâng lên 348', () => {
    const h = parseNiftiHeader(buildRaw({ voxOffset: 0 }))
    expect(h.voxOffset).toBe(348)
  })

  it('báo lỗi số chiều < 3, > 4, kích thước không hợp lệ, sizeof_hdr sai và magic hỏng', () => {
    expect(() => parseNiftiHeader(buildRaw({ dims: 2 }))).toThrow(/chỉ có 2 chiều/)
    expect(() => parseNiftiHeader(buildRaw({ dims: 5 }))).toThrow(/5 chiều/)
    expect(() => parseNiftiHeader(buildRaw({ size: [0, 2, 2] }))).toThrow('Kích thước ảnh trong header không hợp lệ.')
    expect(() => parseNiftiHeader(buildRaw({ sizeofHdr: 123 }))).toThrow(/sizeof_hdr khác 348/)
    expect(() => parseNiftiHeader(buildRaw({ magic: 'abc' }))).toThrow(/Dấu hiệu NIfTI không hợp lệ \("abc"\)/)
    expect(() => parseNiftiHeader(buildRaw({ sizeofHdr: 540, littleEndian: false }))).toThrow(/NIfTI-2/)
    try {
      parseNiftiHeader(buildRaw({ dims: 2 }))
    } catch (e) {
      expect(e).toBeInstanceOf(NiftiError)
      expect((e as Error).name).toBe('NiftiError')
    }
  })

  it('file 4D có dim[4] = 0 vẫn tính là 1 thể tích', () => {
    const buf = buildRaw({ dims: 4 })
    new DataView(buf).setInt16(48, 0, true)
    expect(parseNiftiHeader(buf).volumeCount).toBe(1)
  })
})

describe('readVolumeValues — đủ 8 kiểu dữ liệu', () => {
  const cases: [number, number, (v: DataView, at: number, x: number, le: boolean) => void, number[]][] = [
    [2, 1, (v, at, x) => v.setUint8(at, x), [0, 200, 255]],
    [256, 1, (v, at, x) => v.setInt8(at, x), [-128, -1, 127]],
    [4, 2, (v, at, x, le) => v.setInt16(at, x, le), [-32768, 0, 32767]],
    [512, 2, (v, at, x, le) => v.setUint16(at, x, le), [0, 40000, 65535]],
    [8, 4, (v, at, x, le) => v.setInt32(at, x, le), [-2_000_000_000, 5, 2_000_000_000]],
    [768, 4, (v, at, x, le) => v.setUint32(at, x, le), [0, 3_000_000_000, 7]],
    [16, 4, (v, at, x, le) => v.setFloat32(at, x, le), [-1.5, 0.25, 1024]],
    [64, 8, (v, at, x, le) => v.setFloat64(at, x, le), [-1e-10, Math.PI, 1e300]],
  ]

  it.each(cases)('datatype %i (%i byte) đọc đúng giá trị, cả big-endian', async (datatype, bpv, write, values) => {
    for (const littleEndian of [true, false]) {
      const raw = buildRaw({
        size: [3, 1, 1], datatype, bytesPerVoxel: bpv, littleEndian,
        writeVoxel: (v, at, i, le) => write(v, at, values[i], le),
      })
      const volume = await readNiftiVolume(fileOf(raw))
      expect(volume.header.bytesPerVoxel).toBe(bpv)
      expect(volume.data.byteLength).toBe(3 * bpv)
      expect(Array.from(readVolumeValues(volume))).toEqual(values)
    }
  })
})

describe('readNiftiVolume', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('cắt đúng khối voxel từ vox_offset, bỏ phần dư cuối file', async () => {
    const raw = buildRaw({ size: [2, 1, 1], writeVoxel: (v, at, i, le) => v.setInt16(at, (i + 1) * 10, le) })
    const padded = new Uint8Array(raw.byteLength + 6)
    padded.set(new Uint8Array(raw))
    const volume = await readNiftiVolume(fileOf(padded))
    expect(volume.data.byteLength).toBe(4)
    expect(Array.from(readVolumeValues(volume))).toEqual([10, 20])
  })

  it('file thiếu dữ liệu voxel thì báo rõ số byte khai và số byte còn', async () => {
    const raw = buildRaw({ size: [4, 4, 4], truncateBy: 100 })
    await expect(readNiftiVolume(fileOf(raw))).rejects.toThrow(/File thiếu dữ liệu ảnh/)
    await expect(readNiftiVolume(fileOf(raw))).rejects.toBeInstanceOf(NiftiError)
  })

  it('file chỉ có header (không còn byte voxel) báo còn 0 byte', async () => {
    const raw = buildRaw({ voxOffset: 352 }).slice(0, 348)
    await expect(readNiftiVolume(fileOf(raw))).rejects.toThrow(/chỉ còn 0 byte/)
  })

  it('giải nén được .nii.gz bằng DecompressionStream', async () => {
    const raw = buildRaw({ size: [2, 2, 1], writeVoxel: (v, at, i, le) => v.setInt16(at, i * 3, le) })
    const gz = await gzip(raw)
    expect(new Uint8Array(gz)[0]).toBe(0x1f)
    // Blob của jsdom thiếu `.stream()` mà trình duyệt thật có; mượn Blob của Node cho giống trình duyệt.
    vi.stubGlobal('Blob', NodeBlob)
    const volume = await readNiftiVolume(fileOf(gz, 'brain.nii.gz'))
    expect(volume.header.size).toEqual([2, 2, 1])
    expect(Array.from(readVolumeValues(volume))).toEqual([0, 3, 6, 9])
  })

  it('trình duyệt không có DecompressionStream thì báo cần giải nén thủ công', async () => {
    const gz = await gzip(buildRaw())
    vi.stubGlobal('DecompressionStream', undefined)
    await expect(readNiftiVolume(fileOf(gz, 'brain.nii.gz'))).rejects.toThrow(/không giải nén được \.nii\.gz/)
  })
})
