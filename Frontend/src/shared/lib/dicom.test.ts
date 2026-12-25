import { describe, expect, it } from 'vitest'
import { EMPTY_HEADER, hasDicmMagic, parseDicomHeader, readDicomHeader } from './dicom'
import {
  classifyByName, formatBytes, IMAGE_UPLOAD_ACCEPT, isArchive, isNifti, MAX_FILE_BYTES, rejectReason,
} from './dicomFiles'

/* --------------------------------------------- Dựng file DICOM giả để test */

/**
 * Dựng một file DICOM Part 10 tối thiểu trong bộ nhớ: preamble 128 byte + `DICM` + group 0002
 * + dataset Explicit VR Little Endian. **Toàn bộ giá trị là dữ liệu bịa** (UID dưới nhánh thử
 * nghiệm `1.2.826.0.1.3680043`) — không dùng dữ liệu bệnh nhân thật ở bất kỳ đâu (`AGENTS.md` mục 3).
 */
function buildDicom(
  elements: [group: number, element: number, vr: string, value: string][],
  transferSyntax = '1.2.840.10008.1.2.1',
): ArrayBuffer {
  const chunks: number[] = []
  const pushU16 = (v: number) => { chunks.push(v & 0xff, (v >> 8) & 0xff) }
  const pushAscii = (text: string) => { for (const ch of text) chunks.push(ch.charCodeAt(0)) }
  const pushElement = ([group, element, vr, value]: [number, number, string, string]) => {
    const padded = value.length % 2 === 0 ? value : `${value}\0`
    pushU16(group)
    pushU16(element)
    pushAscii(vr)
    pushU16(padded.length)
    pushAscii(padded)
  }

  for (let i = 0; i < 128; i++) chunks.push(0)
  pushAscii('DICM')
  pushElement([0x0002, 0x0010, 'UI', transferSyntax])
  for (const el of elements) pushElement(el)
  return new Uint8Array(chunks).buffer
}

const UID_STUDY = '1.2.826.0.1.3680043.10.1338.900.1'
const UID_SERIES = '1.2.826.0.1.3680043.10.1338.900.1.2'
const UID_SOP = '1.2.826.0.1.3680043.10.1338.900.1.2.3'

const mrFile = () => buildDicom([
  [0x0008, 0x0018, 'UI', UID_SOP],
  [0x0008, 0x0020, 'DA', '20261205'],
  [0x0008, 0x0050, 'SH', 'ACC-TEST-01'],
  [0x0008, 0x0060, 'CS', 'MR'],
  [0x0008, 0x103e, 'LO', 'AX T2 FLAIR'],
  [0x0010, 0x0020, 'LO', 'BN-TEST-01'],
  [0x0020, 0x000d, 'UI', UID_STUDY],
  [0x0020, 0x000e, 'UI', UID_SERIES],
  [0x0020, 0x0011, 'IS', '3'],
  [0x0020, 0x0013, 'IS', '7'],
])

/* --------------------------------------------------------------------- Test */

describe('hasDicmMagic', () => {
  it('nhận file có "DICM" ở byte 128', () => {
    expect(hasDicmMagic(mrFile())).toBe(true)
  })

  it('từ chối file thường và file quá ngắn', () => {
    const notDicom = new Uint8Array(400).fill(0x41).buffer // toàn chữ "A"
    expect(hasDicmMagic(notDicom)).toBe(false)
    expect(hasDicmMagic(new Uint8Array(10).buffer)).toBe(false)
  })
})

describe('parseDicomHeader — Explicit VR Little Endian', () => {
  it('đọc đúng các tag định danh', () => {
    const h = parseDicomHeader(mrFile())
    expect(h.transferSyntaxUid).toBe('1.2.840.10008.1.2.1')
    expect(h.studyInstanceUid).toBe(UID_STUDY)
    expect(h.seriesInstanceUid).toBe(UID_SERIES)
    expect(h.sopInstanceUid).toBe(UID_SOP)
    expect(h.modality).toBe('MR')
    expect(h.seriesDescription).toBe('AX T2 FLAIR')
    expect(h.seriesNumber).toBe('3')
    expect(h.instanceNumber).toBe('7')
    expect(h.accessionNumber).toBe('ACC-TEST-01')
    expect(h.studyDate).toBe('20261205')
    expect(h.patientId).toBe('BN-TEST-01')
  })

  it('cắt bỏ phần đệm \\0 của UID độ dài lẻ', () => {
    // UID dài lẻ nên bị đệm một byte \0 — giá trị đọc ra không được mang theo byte đệm.
    const odd = `${UID_STUDY}.9`
    const h = parseDicomHeader(buildDicom([[0x0020, 0x000d, 'UI', odd]]))
    expect(odd.length % 2).toBe(1)
    expect(h.studyInstanceUid).toBe(odd)
  })

  it('file không phải DICOM cho header rỗng, không ném lỗi', () => {
    const h = parseDicomHeader(new Uint8Array(500).fill(0x42).buffer)
    expect(h.studyInstanceUid).toBeNull()
    expect(h.modality).toBeNull()
  })

  it('bỏ qua được sequence có độ dài không xác định đứng trước tag cần đọc', () => {
    // (0008,1032) ProcedureCodeSequence độ dài 0xFFFFFFFF + SequenceDelimitationItem,
    // rồi mới tới (0020,000D) — khung dữ liệu thật của máy chụp hay có dạng này.
    const chunks: number[] = []
    const pushU16 = (v: number) => { chunks.push(v & 0xff, (v >> 8) & 0xff) }
    const pushU32 = (v: number) => {
      chunks.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff)
    }
    const pushAscii = (t: string) => { for (const ch of t) chunks.push(ch.charCodeAt(0)) }

    for (let i = 0; i < 128; i++) chunks.push(0)
    pushAscii('DICM')
    // (0002,0010) TransferSyntaxUID
    pushU16(0x0002); pushU16(0x0010); pushAscii('UI'); pushU16(20); pushAscii('1.2.840.10008.1.2.1\0')
    // (0008,1032) SQ, undefined length
    pushU16(0x0008); pushU16(0x1032); pushAscii('SQ'); pushU16(0); pushU32(0xffffffff)
    // SequenceDelimitationItem (FFFE,E0DD) length 0
    pushU16(0xfffe); pushU16(0xe0dd); pushU32(0)
    // (0020,000D) StudyInstanceUID
    pushU16(0x0020); pushU16(0x000d); pushAscii('UI'); pushU16(UID_STUDY.length + 1)
    pushAscii(`${UID_STUDY}\0`)

    const h = parseDicomHeader(new Uint8Array(chunks).buffer)
    expect(h.studyInstanceUid).toBe(UID_STUDY)
  })
})

describe('parseDicomHeader — Implicit VR Little Endian', () => {
  it('đổi sang implicit VR theo TransferSyntaxUID của file meta', () => {
    const chunks: number[] = []
    const pushU16 = (v: number) => { chunks.push(v & 0xff, (v >> 8) & 0xff) }
    const pushU32 = (v: number) => {
      chunks.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff)
    }
    const pushAscii = (t: string) => { for (const ch of t) chunks.push(ch.charCodeAt(0)) }

    for (let i = 0; i < 128; i++) chunks.push(0)
    pushAscii('DICM')
    // Group 0002 luôn Explicit VR LE, kể cả khi dataset là Implicit.
    pushU16(0x0002); pushU16(0x0010); pushAscii('UI'); pushU16(18); pushAscii('1.2.840.10008.1.2\0')
    // Dataset implicit: tag + độ dài 4 byte, không có VR.
    pushU16(0x0008); pushU16(0x0060); pushU32(2); pushAscii('MR')
    pushU16(0x0020); pushU16(0x000d); pushU32(UID_STUDY.length + 1); pushAscii(`${UID_STUDY}\0`)

    const h = parseDicomHeader(new Uint8Array(chunks).buffer)
    expect(h.transferSyntaxUid).toBe('1.2.840.10008.1.2')
    expect(h.modality).toBe('MR')
    expect(h.studyInstanceUid).toBe(UID_STUDY)
  })
})

describe('luật nhận file ảnh MRI', () => {
  const fileOf = (name: string, size = 1024) =>
    new File([new Uint8Array(size)], name, { type: '' })

  it('nhận .dcm, NIfTI và .zip; file không có phần mở rộng để bước đọc magic quyết định', () => {
    expect(classifyByName('IM_0001.dcm')).toBe('DICOM')
    expect(classifyByName('BRATS_003.nii')).toBe('NIFTI')
    expect(classifyByName('BRATS_003.NII.GZ')).toBe('NIFTI')
    expect(classifyByName('chuoi-ax-t2.ZIP')).toBe('ARCHIVE')
    expect(classifyByName('IM_0001')).toBe('UNKNOWN')
    expect(isArchive('a.zip')).toBe(true)
    expect(isArchive('a.dcm')).toBe(false)
    expect(isNifti('a.nii.gz')).toBe(true)
    expect(isNifti('a.dcm')).toBe(false)
  })

  it('NIfTI không bị loại nữa — RIS tự chuyển sang DICOM trước khi gửi', () => {
    expect(rejectReason(fileOf('BRATS_003.nii'))).toBeNull()
    expect(rejectReason(fileOf('t1.nii.gz'))).toBeNull()
  })

  it('loại định dạng không chuyển đổi được và ảnh thường, kèm lý do cụ thể', () => {
    expect(rejectReason(fileOf('brain.mnc'))).toMatch(/MINC/)
    expect(rejectReason(fileOf('anh.png'))).toMatch(/PNG\/JPEG/)
    expect(rejectReason(fileOf('ket-qua.pdf'))).toMatch(/Báo cáo/)
    expect(rejectReason(fileOf('chuoi.rar'))).toMatch(/\.zip/)
  })

  it('loại file rỗng, cho qua file DICOM bình thường', () => {
    expect(rejectReason(fileOf('IM_0001.dcm', 0))).toMatch(/rỗng/)
    expect(rejectReason(fileOf('IM_0001.dcm'))).toBeNull()
    expect(rejectReason(fileOf('IM_0001'))).toBeNull()
  })
})

describe('parseDicomHeader — dữ liệu hỏng', () => {
  it('sequence độ dài không xác định mà thiếu SequenceDelimitationItem thì dừng đọc, giữ tag đã đọc', () => {
    const chunks: number[] = []
    const pushU16 = (v: number) => { chunks.push(v & 0xff, (v >> 8) & 0xff) }
    const pushU32 = (v: number) => {
      chunks.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff)
    }
    const pushAscii = (t: string) => { for (const ch of t) chunks.push(ch.charCodeAt(0)) }

    for (let i = 0; i < 128; i++) chunks.push(0)
    pushAscii('DICM')
    pushU16(0x0002); pushU16(0x0010); pushAscii('UI'); pushU16(20); pushAscii('1.2.840.10008.1.2.1\0')
    pushU16(0x0008); pushU16(0x0060); pushAscii('CS'); pushU16(2); pushAscii('MR')
    pushU16(0x0008); pushU16(0x1032); pushAscii('SQ'); pushU16(0); pushU32(0xffffffff)
    // Không có (FFFE,E0DD): tag phía sau không được đọc lệch khung.
    pushU16(0x0020); pushU16(0x000d); pushAscii('UI'); pushU16(UID_STUDY.length + 1)
    pushAscii(`${UID_STUDY}\0`)

    const h = parseDicomHeader(new Uint8Array(chunks).buffer)
    expect(h.modality).toBe('MR')
    expect(h.studyInstanceUid).toBeNull()
  })

  it('độ dài element vượt quá cuối buffer thì dừng, không ném lỗi', () => {
    const full = new Uint8Array(mrFile())
    const cut = full.slice(0, full.length - 5)
    const h = parseDicomHeader(cut.buffer)
    expect(h.sopInstanceUid).toBe(UID_SOP)
    expect(h.instanceNumber).toBeNull()
  })
})

describe('readDicomHeader', () => {
  it('đọc header từ File', async () => {
    const h = await readDicomHeader(new File([mrFile()], 'IM_0001.dcm'))
    expect(h.studyInstanceUid).toBe(UID_STUDY)
    expect(h.modality).toBe('MR')
  })

  it('đọc file lỗi thì trả header rỗng (bản sao, không phải chính EMPTY_HEADER)', async () => {
    const broken = new File([mrFile()], 'x.dcm')
    Object.defineProperty(broken, 'arrayBuffer', { value: () => Promise.reject(new Error('io')) })
    const h = await readDicomHeader(broken)
    expect(h).toEqual(EMPTY_HEADER)
    expect(h).not.toBe(EMPTY_HEADER)
  })
})

describe('dicomFiles — giới hạn và định dạng dung lượng', () => {
  it('loại file lớn hơn giới hạn một file, kèm dung lượng dễ đọc', () => {
    const huge = { name: 'big.nii', size: MAX_FILE_BYTES + 1 } as File
    expect(rejectReason(huge)).toBe('File lớn hơn 1.0 GB — tách thành nhiều lần tải hoặc nén thành .zip theo chuỗi')
  })

  it('loại .7z / .tar / .gz đơn lẻ, nhận file đúng tên DICOM viết hoa', () => {
    const f = (name: string) => ({ name, size: 10 }) as File
    expect(rejectReason(f('a.7z'))).toMatch(/\.zip/)
    expect(rejectReason(f('a.tar'))).toMatch(/\.zip/)
    expect(rejectReason(f('a.gz'))).toMatch(/\.zip/)
    expect(rejectReason(f('A.MGZ'))).toMatch(/FreeSurfer MGZ/)
    expect(rejectReason(f('IM.DCM'))).toBeNull()
  })

  it('formatBytes: B, KB, MB, GB; dưới 10 có một chữ số thập phân, không vượt quá GB', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1023)).toBe('1023 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(50 * 1024)).toBe('50 KB')
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB')
    expect(formatBytes(250 * 1024 * 1024)).toBe('250 MB')
    expect(formatBytes(2 * 1024 ** 3)).toBe('2.0 GB')
    expect(formatBytes(5000 * 1024 ** 3)).toBe('5000 GB')
  })

  it('accept của ô chọn file gồm DICOM, NIfTI, zip và MIME', () => {
    const parts = IMAGE_UPLOAD_ACCEPT.split(',')
    expect(parts).toEqual(expect.arrayContaining(['.dcm', '.nii', '.nii.gz', '.zip', 'application/dicom', 'application/zip']))
  })
})
