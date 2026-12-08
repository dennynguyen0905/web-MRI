import { describe, expect, it } from 'vitest'
import { hasDicmMagic, parseDicomHeader } from './dicom'
import { classifyByName, isArchive, isNifti, rejectReason } from './dicomFiles'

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
