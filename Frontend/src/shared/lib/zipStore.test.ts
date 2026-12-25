import { describe, expect, it } from 'vitest'
import { readStoredZip } from '@/test/zipReader'
import { buildZip, crc32 } from './zipStore'

describe('zipStore', () => {
  it('CRC-32 đúng giá trị chuẩn', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
    expect(crc32(new Uint8Array())).toBe(0)
  })

  it('đóng gói nhiều file (tên UTF-8, có thư mục) và đọc lại đúng nội dung', () => {
    const enc = new TextEncoder()
    const zip = buildZip([
      { name: 'a.txt', data: enc.encode('xin chào') },
      { name: 'thư mục/b.xml', data: enc.encode('<x>Bệnh nhân</x>') },
      { name: 'rỗng.txt', data: new Uint8Array() },
    ])
    expect(readStoredZip(zip)).toEqual({ 'a.txt': 'xin chào', 'thư mục/b.xml': '<x>Bệnh nhân</x>', 'rỗng.txt': '' })
    // Bit 11 (tên file UTF-8) được đặt.
    expect(new DataView(zip.buffer).getUint16(6, true) & 0x0800).toBe(0x0800)
  })

  it('không có file nào thì vẫn là ZIP rỗng hợp lệ', () => {
    expect(readStoredZip(buildZip([]))).toEqual({})
  })
})
