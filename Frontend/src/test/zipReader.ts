/* Đọc lại file ZIP kiểu store (dùng trong test của zipStore và file Word tải danh sách). */
import { expect } from 'vitest'
import { crc32 } from '@/shared/lib/zipStore'

/** Đọc lại một file ZIP kiểu store: trả {tên → nội dung}, đồng thời kiểm CRC và kích thước khai báo. */
export function readStoredZip(bytes: Uint8Array): Record<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const eocd = bytes.length - 22
  expect(view.getUint32(eocd, true)).toBe(0x06054b50)
  const count = view.getUint16(eocd + 10, true)
  let central = view.getUint32(eocd + 16, true)
  const out: Record<string, string> = {}
  const dec = new TextDecoder()
  for (let n = 0; n < count; n++) {
    expect(view.getUint32(central, true)).toBe(0x02014b50)
    const crc = view.getUint32(central + 16, true)
    const size = view.getUint32(central + 20, true)
    const nameLen = view.getUint16(central + 28, true)
    const local = view.getUint32(central + 42, true)
    const name = dec.decode(bytes.subarray(central + 46, central + 46 + nameLen))
    expect(view.getUint32(local, true)).toBe(0x04034b50)
    expect(view.getUint16(local + 8, true)).toBe(0) // store
    const data = bytes.subarray(local + 30 + nameLen, local + 30 + nameLen + size)
    expect(crc32(data)).toBe(crc)
    out[name] = dec.decode(data)
    central += 46 + nameLen
  }
  return out
}

/** Byte của một Blob — jsdom chưa có `Blob.arrayBuffer()`, nên đọc qua FileReader. */
export function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error ?? new Error('Không đọc được Blob'))
    reader.readAsArrayBuffer(blob)
  })
}
