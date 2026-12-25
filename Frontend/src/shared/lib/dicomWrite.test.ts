import { describe, expect, it } from 'vitest'
import { parseDicomHeader } from './dicom'
import {
  buildDicomFile, dsElement, EXPLICIT_VR_LE, formatDs, MR_IMAGE_STORAGE, rawElement, strElement, ulElement, usElement,
} from './dicomWrite'

const bytesOf = (el: { bytes: Uint8Array }) => Array.from(el.bytes)

describe('dicomWrite — dựng element', () => {
  it('strElement đệm độ dài chẵn: UI đệm \\0, chuỗi thường đệm khoảng trắng', () => {
    const ui = strElement(0x0020, 0x000d, 'UI', '1.2.3')
    expect(ui.bytes.length).toBe(6)
    expect(ui.bytes[5]).toBe(0)
    const lo = strElement(0x0008, 0x103e, 'LO', 'ABC')
    expect(lo.bytes.length).toBe(4)
    expect(lo.bytes[3]).toBe(0x20)
  })

  it('usElement / ulElement ghi little-endian', () => {
    expect(bytesOf(usElement(0x0028, 0x0010, 0x0102, 3))).toEqual([0x02, 0x01, 3, 0])
    expect(usElement(0x0028, 0x0010, 1).vr).toBe('US')
    const ul = ulElement(0x0002, 0x0000, 0x01020304)
    expect(ul.vr).toBe('UL')
    expect(bytesOf(ul)).toEqual([4, 3, 2, 1])
  })

  it('rawElement giữ nguyên dữ liệu độ dài chẵn, đệm một byte 0 khi lẻ', () => {
    const even = new Uint8Array([1, 2])
    expect(rawElement(0x7fe0, 0x0010, 'OW', even).bytes).toBe(even)
    const odd = rawElement(0x0002, 0x0001, 'OB', new Uint8Array([9, 8, 7]))
    expect(bytesOf(odd)).toEqual([9, 8, 7, 0])
  })

  it('dsElement nối nhiều giá trị bằng dấu \\\\', () => {
    const el = dsElement(0x0028, 0x0030, 0.5, 1.25)
    expect(el.vr).toBe('DS')
    expect(new TextDecoder().decode(el.bytes).trim()).toBe('0.5\\1.25')
  })
})

describe('formatDs', () => {
  it('số không hữu hạn thành "0"; số nguyên giữ nguyên', () => {
    expect(formatDs(Number.NaN)).toBe('0')
    expect(formatDs(Infinity)).toBe('0')
    expect(formatDs(-42)).toBe('-42')
  })

  it('số rất lớn / rất nhỏ / nhiều chữ số đều vừa 16 ký tự và gần đúng giá trị', () => {
    for (const v of [1e20, -1e20, 3.0517578125e-5, -1.234567890123456e-300, Math.PI * 1e10, 1 / 3]) {
      const text = formatDs(v)
      expect(text.length).toBeLessThanOrEqual(16)
      expect(Math.abs(Number(text) - v) / Math.abs(v)).toBeLessThan(1e-6)
    }
  })
})

describe('buildDicomFile', () => {
  it('ghi preamble + DICM + meta (group length đúng) + dataset đã sắp xếp theo tag; parser đọc lại được', () => {
    const file = buildDicomFile({
      sopClassUid: MR_IMAGE_STORAGE,
      sopInstanceUid: '2.25.123',
      // Cố tình xếp ngược thứ tự tag, có cả element dạng dài (OW).
      dataset: [
        rawElement(0x7fe0, 0x0010, 'OW', new Uint8Array([1, 0, 2, 0])),
        strElement(0x0020, 0x000d, 'UI', '2.25.999'),
        strElement(0x0008, 0x0060, 'CS', 'MR'),
        strElement(0x0008, 0x0018, 'UI', '2.25.123'),
      ],
    })
    expect(new TextDecoder().decode(file.slice(128, 132))).toBe('DICM')
    const view = new DataView(file.buffer)
    // (0002,0000) UL ở ngay sau DICM.
    expect(view.getUint16(132, true)).toBe(0x0002)
    expect(view.getUint16(134, true)).toBe(0x0000)
    const groupLength = view.getUint32(140, true)
    // Ngay sau meta là tag đầu tiên của dataset theo thứ tự tăng dần: (0008,0018).
    const firstDataset = 144 + groupLength
    expect(view.getUint16(firstDataset, true)).toBe(0x0008)
    expect(view.getUint16(firstDataset + 2, true)).toBe(0x0018)
    // PixelData là element cuối; dạng dài: 2 byte reserved + 4 byte độ dài.
    expect(Array.from(file.slice(file.length - 4))).toEqual([1, 0, 2, 0])
    expect(view.getUint32(file.length - 8, true)).toBe(4)

    const h = parseDicomHeader(file.buffer)
    expect(h.transferSyntaxUid).toBe(EXPLICIT_VR_LE)
    expect(h.sopInstanceUid).toBe('2.25.123')
    expect(h.modality).toBe('MR')
    expect(h.studyInstanceUid).toBe('2.25.999')
  })
})
