import { describe, expect, it } from 'vitest'
import { parseDicomHeader } from './dicom'
import { readWholeFile } from './fileBytes'
import { formatDs, generateUid } from './dicomWrite'
import { NiftiError, parseNiftiHeader, readVolumeValues, type NiftiVolume } from './nifti'
import { convertNiftiToDicom, type ConversionIdentity } from './niftiToDicom'

/* ------------------------------------------- Dựng file NIfTI-1 giả để test */

interface BuildOptions {
  size?: [number, number, number]
  volumes?: number
  /** Mã `datatype` của NIfTI: 4 = int16, 16 = float32. */
  datatype?: number
  spacing?: [number, number, number]
  /** Dùng `srow_*` (sform) làm ma trận hướng. */
  sform?: number[][]
  sclSlope?: number
  sclInter?: number
  /** Giá trị voxel theo thứ tự i nhanh nhất; thiếu thì điền tăng dần. */
  values?: number[]
  littleEndian?: boolean
}

/**
 * Dựng một file NIfTI-1 một file (`n+1`) hoàn chỉnh trong bộ nhớ. **Dữ liệu hoàn toàn bịa** —
 * không dùng ảnh hay thông tin bệnh nhân thật ở bất kỳ đâu (`AGENTS.md` mục 3).
 */
function buildNifti(options: BuildOptions = {}): NiftiVolume {
  const size = options.size ?? [4, 3, 2]
  const volumes = options.volumes ?? 1
  const datatype = options.datatype ?? 4
  const spacing = options.spacing ?? [1, 1, 1]
  const le = options.littleEndian ?? true
  const bytesPerVoxel = datatype === 16 ? 4 : datatype === 64 ? 8 : datatype === 4 || datatype === 512 ? 2 : 1
  const voxels = size[0] * size[1] * size[2] * volumes

  const header = new ArrayBuffer(348)
  const h = new DataView(header)
  h.setInt32(0, 348, le)
  h.setInt16(40, volumes > 1 ? 4 : 3, le)
  h.setInt16(42, size[0], le)
  h.setInt16(44, size[1], le)
  h.setInt16(46, size[2], le)
  h.setInt16(48, volumes, le)
  h.setInt16(70, datatype, le)
  h.setInt16(72, bytesPerVoxel * 8, le)
  h.setFloat32(76, 1, le) // pixdim[0] = qfac
  h.setFloat32(80, spacing[0], le)
  h.setFloat32(84, spacing[1], le)
  h.setFloat32(88, spacing[2], le)
  h.setFloat32(108, 352, le) // vox_offset
  h.setFloat32(112, options.sclSlope ?? 0, le)
  h.setFloat32(116, options.sclInter ?? 0, le)
  if (options.sform) {
    h.setInt16(254, 1, le) // sform_code
    const rows = options.sform
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) h.setFloat32(280 + r * 16 + c * 4, rows[r][c], le)
    }
  }
  for (let i = 0; i < 3; i++) h.setUint8(344 + i, 'n+1'.charCodeAt(i))

  const body = new ArrayBuffer(voxels * bytesPerVoxel)
  const b = new DataView(body)
  for (let i = 0; i < voxels; i++) {
    const value = options.values ? options.values[i] ?? 0 : i
    const at = i * bytesPerVoxel
    if (datatype === 16) b.setFloat32(at, value, le)
    else if (datatype === 64) b.setFloat64(at, value, le)
    else if (datatype === 4) b.setInt16(at, value, le)
    else if (datatype === 512) b.setUint16(at, value, le)
    else b.setUint8(at, value)
  }

  // vox_offset = 352, tức 4 byte đệm sau header 348 byte.
  const full = new Uint8Array(352 + body.byteLength)
  full.set(new Uint8Array(header), 0)
  full.set(new Uint8Array(body), 352)
  return {
    header: parseNiftiHeader(full.buffer),
    data: full.buffer.slice(352),
  }
}

const IDENTITY: ConversionIdentity = {
  patientCode: 'BN-TEST-07',
  patientFullName: 'Nguyễn Văn Thử',
  dateOfBirth: '1980-05-06',
  dobPrecision: 'DAY',
  gender: 'M',
  accessionNumber: '2026120500099',
  studyInstanceUid: null,
  orderingDoctorName: 'BS. Thử Nghiệm',
  serviceName: 'MRI sọ não',
  studyDateTime: '2026-12-05T08:30:00Z',
}

/* ------------------------------------------------------- Đọc header NIfTI */

describe('parseNiftiHeader', () => {
  it('đọc kích thước, kiểu dữ liệu và khoảng cách voxel', () => {
    const { header } = buildNifti({ size: [240, 240, 155], spacing: [1, 1, 1.5], datatype: 16 })
    expect(header.size).toEqual([240, 240, 155])
    expect(header.volumeCount).toBe(1)
    expect(header.datatypeName).toBe('float32')
    expect(header.spacing).toEqual([1, 1, 1.5])
    expect(header.littleEndian).toBe(true)
  })

  it('đọc được file big-endian', () => {
    const { header } = buildNifti({ littleEndian: false, size: [2, 2, 2] })
    expect(header.littleEndian).toBe(false)
    expect(header.size).toEqual([2, 2, 2])
  })

  it('nhận ảnh 4D và đếm đúng số thể tích (BraTS 4 chuỗi xung)', () => {
    const { header } = buildNifti({ size: [4, 3, 2], volumes: 4 })
    expect(header.dimensionCount).toBe(4)
    expect(header.volumeCount).toBe(4)
  })

  it('`scl_slope = 0` nghĩa là không dùng, không phải nhân 0', () => {
    const { header } = buildNifti({ sclSlope: 0 })
    expect(header.sclSlope).toBe(1)
  })

  it('ưu tiên sform làm ma trận hướng', () => {
    const { header } = buildNifti({
      sform: [[-1, 0, 0, 90], [0, -1, 0, 120], [0, 0, 2, -30]],
    })
    expect(header.affineSource).toBe('sform')
    expect(header.affine[2][2]).toBe(2)
    expect(header.affine[0][3]).toBe(90)
  })

  it('không có sform/qform thì đánh dấu nguồn là pixdim', () => {
    const { header } = buildNifti({ spacing: [2, 2, 3] })
    expect(header.affineSource).toBe('pixdim')
  })

  it('báo lỗi rõ cho NIfTI-2, cặp .hdr/.img và kiểu voxel chưa hỗ trợ', () => {
    const nifti2 = new ArrayBuffer(600)
    new DataView(nifti2).setInt32(0, 540, true)
    expect(() => parseNiftiHeader(nifti2)).toThrow(NiftiError)
    expect(() => parseNiftiHeader(nifti2)).toThrow(/NIfTI-2/)

    const pair = new ArrayBuffer(348)
    const pv = new DataView(pair)
    pv.setInt32(0, 348, true)
    for (let i = 0; i < 3; i++) pv.setUint8(344 + i, 'ni1'.charCodeAt(i))
    expect(() => parseNiftiHeader(pair)).toThrow(/\.hdr\/\.img/)

    const weird = new ArrayBuffer(348)
    const wv = new DataView(weird)
    wv.setInt32(0, 348, true)
    wv.setInt16(40, 3, true)
    wv.setInt16(42, 2, true); wv.setInt16(44, 2, true); wv.setInt16(46, 2, true)
    wv.setInt16(70, 128, true) // DT_RGB24
    for (let i = 0; i < 3; i++) wv.setUint8(344 + i, 'n+1'.charCodeAt(i))
    expect(() => parseNiftiHeader(weird)).toThrow(/datatype = 128/)
  })

  it('file quá ngắn không làm vỡ parser', () => {
    expect(() => parseNiftiHeader(new ArrayBuffer(20))).toThrow(/348 byte/)
  })
})

describe('readVolumeValues', () => {
  it('áp scl_slope / scl_inter để ra giá trị thật', () => {
    const volume = buildNifti({ size: [2, 1, 1], values: [10, 20], sclSlope: 2, sclInter: 5 })
    expect(Array.from(readVolumeValues(volume))).toEqual([25, 45])
  })

  it('đọc đúng thể tích thứ t của file 4D', () => {
    // 2 voxel × 3 thể tích: [1,2] [3,4] [5,6]
    const volume = buildNifti({ size: [2, 1, 1], volumes: 3, values: [1, 2, 3, 4, 5, 6] })
    expect(Array.from(readVolumeValues(volume, 0))).toEqual([1, 2])
    expect(Array.from(readVolumeValues(volume, 2))).toEqual([5, 6])
  })
})

/* ----------------------------------------------------- NIfTI → DICOM */

describe('convertNiftiToDicom', () => {
  it('sinh một file DICOM cho mỗi lát, đọc lại được bằng parser DICOM', async () => {
    const volume = buildNifti({ size: [4, 3, 5] })
    const result = await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'BRATS_TEST.nii',
    })

    expect(result.files).toHaveLength(5)
    expect(result.series).toHaveLength(1)
    expect(result.series[0].instanceCount).toBe(5)

    const header = parseDicomHeader(await readWholeFile(result.files[0]))
    expect(header.transferSyntaxUid).toBe('1.2.840.10008.1.2.1')
    expect(header.modality).toBe('MR')
    expect(header.studyInstanceUid).toBe(result.studyInstanceUid)
    expect(header.seriesInstanceUid).toBe(result.series[0].seriesInstanceUid)
    expect(header.instanceNumber).toBe('1')
    // Danh tính lấy từ RIS, không phải từ file NIfTI (NIfTI không có các tag này).
    expect(header.patientId).toBe('BN-TEST-07')
    expect(header.accessionNumber).toBe('2026120500099')
    expect(header.studyDate).toBe('20261205')
  })

  it('mỗi lát có SOPInstanceUID riêng, cùng StudyInstanceUID và SeriesInstanceUID', async () => {
    const volume = buildNifti({ size: [2, 2, 4] })
    const result = await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'a.nii',
    })
    const headers = await Promise.all(
      result.files.map(async f => parseDicomHeader(await readWholeFile(f))),
    )
    expect(new Set(headers.map(h => h.sopInstanceUid)).size).toBe(4)
    expect(new Set(headers.map(h => h.studyInstanceUid)).size).toBe(1)
    expect(new Set(headers.map(h => h.seriesInstanceUid)).size).toBe(1)
    expect(headers.map(h => h.instanceNumber)).toEqual(['1', '2', '3', '4'])
  })

  it('file 4D thành nhiều chuỗi, mỗi thể tích một SeriesInstanceUID', async () => {
    const volume = buildNifti({ size: [2, 2, 3], volumes: 4 })
    const result = await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'brats_4d.nii',
    })
    expect(result.series).toHaveLength(4)
    expect(result.files).toHaveLength(12)
    expect(new Set(result.series.map(s => s.seriesInstanceUid)).size).toBe(4)
    expect(result.series.map(s => s.seriesNumber)).toEqual([1, 2, 3, 4])
  })

  it('giữ UID ca chụp đã có trong RIS; chưa có thì sinh mới và báo lại', async () => {
    const volume = buildNifti({ size: [2, 2, 1] })

    const withUid = await convertNiftiToDicom({
      volume,
      identity: { ...IDENTITY, studyInstanceUid: '1.2.826.0.1.3680043.10.1338.1' },
      sourceFileName: 'a.nii',
    })
    expect(withUid.studyInstanceUid).toBe('1.2.826.0.1.3680043.10.1338.1')
    expect(withUid.studyUidGenerated).toBe(false)

    const withoutUid = await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'a.nii',
    })
    expect(withoutUid.studyUidGenerated).toBe(true)
    expect(withoutUid.studyInstanceUid).toMatch(/^2\.25\.\d+$/)
  })

  it('đổi hệ tọa độ RAS của NIfTI sang LPS của DICOM (đảo dấu x, y)', async () => {
    // Ảnh axial chuẩn: i sang trái, j ra sau, k lên trên, gốc (90, 120, -30) trong RAS.
    const volume = buildNifti({
      size: [2, 2, 3],
      sform: [[-1, 0, 0, 90], [0, -1, 0, 120], [0, 0, 2, -30]],
    })
    const result = await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'axial.nii',
    })
    const first = await readDataset(result.files[0])
    const second = await readDataset(result.files[1])

    // RAS (-1, -1, 2) → LPS (1, 1, 2): hai hướng đầu đảo dấu.
    expect(first['0020,0037']).toBe('1\\0\\0\\0\\1\\0')
    // Gốc RAS (90, 120, -30) → LPS (-90, -120, -30).
    expect(first['0020,0032']).toBe('-90\\-120\\-30')
    // Lát kế tiếp dịch theo cột k (bước 2 mm).
    expect(second['0020,0032']).toBe('-90\\-120\\-28')
    // PixelSpacing = [khoảng cách giữa các hàng (j), giữa các cột (i)].
    expect(first['0028,0030']).toBe('1\\1')
    expect(first['0018,0050']).toBe('2')
  })

  it('Rows/Columns đúng chiều: Rows = ny, Columns = nx', async () => {
    const volume = buildNifti({ size: [8, 5, 2] })
    const result = await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'a.nii',
    })
    const ds = await readDataset(result.files[0])
    expect(ds['0028,0010']).toBe('5') // Rows = ny
    expect(ds['0028,0011']).toBe('8') // Columns = nx
  })

  it('dữ liệu int16 được copy nguyên, rescale = 1/0', async () => {
    const volume = buildNifti({ size: [2, 1, 1], datatype: 4, values: [-100, 300] })
    const result = await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'a.nii',
    })
    const ds = await readDataset(result.files[0])
    expect(ds['0028,0103']).toBe('1') // PixelRepresentation = có dấu
    expect(ds['0028,1053']).toBe('1') // RescaleSlope
    expect(ds['0028,1052']).toBe('0') // RescaleIntercept
    const pixels = await readPixels(result.files[0], true)
    expect(Array.from(pixels)).toEqual([-100, 300])
  })

  it('dữ liệu float được co về 16-bit kèm rescale, nhân lại ra giá trị gốc', async () => {
    const volume = buildNifti({
      size: [3, 1, 1], datatype: 16, values: [0, 0.5, 1],
    })
    const result = await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'a.nii',
    })
    const ds = await readDataset(result.files[0])
    expect(ds['0028,0103']).toBe('0') // không dấu sau khi co giãn
    const slope = Number(ds['0028,1053'])
    const intercept = Number(ds['0028,1052'])
    const pixels = await readPixels(result.files[0], false)

    /*
     * Sai số còn lại là **lượng tử hóa 16-bit**, không phải lỗi: một bậc bằng `slope`, nên giá trị
     * phục hồi lệch tối đa nửa bậc. Khẳng định đúng mức đó thay vì đòi khớp tuyệt đối.
     */
    const restored = Array.from(pixels).map(v => v * slope + intercept)
    // Nửa bậc, nới thêm chút vì `slope` ghi vào DS đã được làm tròn cho vừa 16 ký tự.
    const tolerance = slope * 0.51
    expect(Math.abs(restored[0] - 0)).toBeLessThanOrEqual(tolerance)
    expect(Math.abs(restored[1] - 0.5)).toBeLessThanOrEqual(tolerance)
    expect(Math.abs(restored[2] - 1)).toBeLessThanOrEqual(tolerance)
    // Nửa bậc của thang 16-bit là cỡ 1.5e-5 — đủ nhỏ cho ảnh chẩn đoán.
    expect(tolerance).toBeLessThan(1e-4)
  })

  it('thể tích toàn NaN/Infinity không làm hỏng rescale: slope 1, intercept 0, điểm ảnh 0', async () => {
    const volume = buildNifti({
      size: [3, 1, 1], datatype: 16, values: [Number.NaN, Infinity, -Infinity],
    })
    const result = await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'a.nii',
    })
    const ds = await readDataset(result.files[0])
    expect(ds['0028,1053']).toBe('1')
    expect(ds['0028,1052']).toBe('0')
    const pixels = await readPixels(result.files[0], false)
    // NaN thành 0; ±Infinity bị kẹp về hai đầu thang 16-bit không dấu.
    expect(Array.from(pixels)).toEqual([0, 65535, 0])
  })

  it('ảnh đánh dấu DERIVED/SECONDARY và ghi rõ nguồn gốc chuyển đổi', async () => {
    const volume = buildNifti({ size: [2, 2, 1] })
    const result = await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'BRATS_003.nii',
    })
    const ds = await readDataset(result.files[0])
    expect(ds['0008,0008']).toBe('DERIVED\\SECONDARY')
    expect(ds['0008,2111']).toContain('BRATS_003.nii')
  })

  it('họ tên tiếng Việt không mất dấu (ISO_IR 192 / UTF-8)', async () => {
    const volume = buildNifti({ size: [2, 2, 1] })
    const result = await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'a.nii',
    })
    const ds = await readDataset(result.files[0], true)
    expect(ds['0008,0005']).toBe('ISO_IR 192')
    expect(ds['0010,0010']).toBe('Nguyễn Văn Thử')
  })

  it('ngày sinh chỉ có năm thì để trống PatientBirthDate và cảnh báo (câu P-04)', async () => {
    const volume = buildNifti({ size: [2, 2, 1] })
    const result = await convertNiftiToDicom({
      volume,
      identity: { ...IDENTITY, dateOfBirth: '1958-01-01', dobPrecision: 'YEAR' },
      sourceFileName: 'a.nii',
    })
    const ds = await readDataset(result.files[0])
    expect(ds['0010,0030'] ?? '').toBe('')
    expect(result.warnings.join(' ')).toMatch(/P-04/)
  })

  it('giới tính "không rõ" ghi rỗng, không ghi O (câu P-05)', async () => {
    const volume = buildNifti({ size: [2, 2, 1] })
    const unknown = await convertNiftiToDicom({
      volume, identity: { ...IDENTITY, gender: 'U' }, sourceFileName: 'a.nii',
    })
    expect((await readDataset(unknown.files[0]))['0010,0040'] ?? '').toBe('')

    const other = await convertNiftiToDicom({
      volume, identity: { ...IDENTITY, gender: 'O' }, sourceFileName: 'a.nii',
    })
    expect((await readDataset(other.files[0]))['0010,0040']).toBe('O')
  })

  it('thiếu ma trận hướng thì cảnh báo nhãn trái/phải có thể sai', async () => {
    const volume = buildNifti({ size: [2, 2, 1] })
    const result = await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'a.nii',
    })
    expect(result.warnings.join(' ')).toMatch(/hướng/)
  })

  it('báo tiến độ và kết thúc ở 1', async () => {
    const volume = buildNifti({ size: [2, 2, 40] })
    const seen: number[] = []
    await convertNiftiToDicom({
      volume, identity: IDENTITY, sourceFileName: 'a.nii', onProgress: r => seen.push(r),
    })
    expect(seen.length).toBeGreaterThan(1)
    expect(seen[seen.length - 1]).toBe(1)
  })
})

describe('tiện ích ghi DICOM', () => {
  it('DS không bao giờ dài quá 16 ký tự', () => {
    expect(formatDs(1)).toBe('1')
    expect(formatDs(-90)).toBe('-90')
    expect(formatDs(1.5)).toBe('1.5')
    for (const v of [1 / 3, -1 / 7, 1e-9, 123456.789012345, -98765.4321987654]) {
      expect(formatDs(v).length).toBeLessThanOrEqual(16)
    }
  })

  it('UID sinh ra đúng dạng 2.25.* và không trùng nhau', () => {
    const uids = new Set(Array.from({ length: 50 }, () => generateUid()))
    expect(uids.size).toBe(50)
    for (const uid of uids) {
      expect(uid).toMatch(/^2\.25\.\d+$/)
      expect(uid.length).toBeLessThanOrEqual(64)
    }
  })
})

/* ---------------------------------------------------------------- Tiện ích */

/**
 * Đọc thô dataset của một file DICOM do `buildDicomFile` sinh ra, trả `{ "gggg,eeee": "giá trị" }`.
 * Chỉ dùng trong test: `parseDicomHeader` cố ý chỉ đọc vài tag định danh, còn ở đây cần xem mọi tag.
 */
async function readDataset(file: File, utf8 = false): Promise<Record<string, string>> {
  const buffer = await readWholeFile(file)
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  const out: Record<string, string> = {}
  let pos = 132
  const longVrs = new Set(['OB', 'OW', 'OF', 'SQ', 'UT', 'UN', 'UR', 'UC'])

  while (pos + 8 <= view.byteLength) {
    const group = view.getUint16(pos, true)
    const element = view.getUint16(pos + 2, true)
    const vr = String.fromCharCode(bytes[pos + 4], bytes[pos + 5])
    let at = pos + 6
    let length: number
    if (longVrs.has(vr)) {
      length = view.getUint32(at + 2, true)
      at += 6
    } else {
      length = view.getUint16(at, true)
      at += 2
    }
    if (at + length > view.byteLength) break
    const tag = `${group.toString(16).padStart(4, '0')},${element.toString(16).padStart(4, '0')}`
    if (vr !== 'OW' && vr !== 'OB' && vr !== 'US' && vr !== 'UL') {
      const slice = bytes.subarray(at, at + length)
      const text = utf8
        ? new TextDecoder('utf-8').decode(slice)
        : Array.from(slice, c => String.fromCharCode(c)).join('')
      out[tag] = text.replace(/[\0\s]+$/, '')
    } else if (vr === 'US') {
      out[tag] = String(view.getUint16(at, true))
    } else if (vr === 'UL') {
      out[tag] = String(view.getUint32(at, true))
    }
    pos = at + length
  }
  return out
}

/** Lấy PixelData (7FE0,0010) ra dạng số. */
async function readPixels(file: File, signed: boolean): Promise<Int16Array | Uint16Array> {
  const buffer = await readWholeFile(file)
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  let pos = 132
  const longVrs = new Set(['OB', 'OW', 'OF', 'SQ', 'UT', 'UN', 'UR', 'UC'])
  while (pos + 8 <= view.byteLength) {
    const group = view.getUint16(pos, true)
    const element = view.getUint16(pos + 2, true)
    const vr = String.fromCharCode(bytes[pos + 4], bytes[pos + 5])
    let at = pos + 6
    let length: number
    if (longVrs.has(vr)) {
      length = view.getUint32(at + 2, true)
      at += 6
    } else {
      length = view.getUint16(at, true)
      at += 2
    }
    if (group === 0x7fe0 && element === 0x0010) {
      const slice = buffer.slice(at, at + length)
      return signed ? new Int16Array(slice) : new Uint16Array(slice)
    }
    pos = at + length
  }
  throw new Error('Không tìm thấy PixelData')
}
