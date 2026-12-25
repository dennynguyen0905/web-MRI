import { Blob as NodeBlob, File as NodeFile } from 'node:buffer'
import { deflateRawSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ZipError, unzip } from './zip'

interface Item { name: string; data: Uint8Array; method?: number; flags?: number }

/** Dựng file ZIP tối thiểu theo đúng đặc tả (local header, mục lục, phần cuối). */
function buildZip(items: Item[], comment = ''): Uint8Array {
  const parts: Buffer[] = []
  const directory: Buffer[] = []
  let offset = 0
  for (const { name, data, method = 8, flags = 0 } of items) {
    const packed = method === 8 ? deflateRawSync(data) : Buffer.from(data)
    const nameBytes = Buffer.from(name, 'utf8')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(method, 8)
    local.writeUInt16LE(nameBytes.length, 26)
    // Phần phụ của local header thường khác mục lục: bộ đọc phải lấy độ dài ở đúng local header.
    local.writeUInt16LE(4, 28)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(flags, 8)
    entry.writeUInt16LE(method, 10)
    entry.writeUInt32LE(packed.length, 20)
    entry.writeUInt32LE(data.length, 24)
    entry.writeUInt16LE(nameBytes.length, 28)
    entry.writeUInt32LE(offset, 42)
    directory.push(entry, nameBytes)
    parts.push(local, nameBytes, Buffer.alloc(4), packed)
    offset += 30 + nameBytes.length + 4 + packed.length
  }
  const dir = Buffer.concat(directory)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(items.length, 10)
  end.writeUInt32LE(dir.length, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(comment.length, 20)
  return new Uint8Array(Buffer.concat([...parts, dir, end, Buffer.from(comment)]))
}

const zipFile = (bytes: Uint8Array) => new NodeFile([bytes], 'ca.zip') as unknown as File
const text = async (file: File) => new TextDecoder().decode(await file.arrayBuffer())
const bytesOf = (value: string) => new TextEncoder().encode(value)
const LIMIT = 1024 * 1024

describe('unzip', () => {
  // Blob/File của jsdom thiếu `.arrayBuffer()` và `.stream()` mà trình duyệt thật có; mượn của Node.
  beforeEach(() => {
    vi.stubGlobal('Blob', NodeBlob)
    vi.stubGlobal('File', NodeFile)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('bung cả file nén lẫn file lưu nguyên, giữ đường dẫn trong tên', async () => {
    const long = 'lát cắt '.repeat(2000)
    const files = await unzip(zipFile(buildZip([
      { name: 'T1/IM_0001', data: bytesOf(long) },
      { name: 'T1/IM_0002', data: bytesOf('nguyên'), method: 0 },
    ], 'ghi chú cuối file')), LIMIT)
    expect(files.map(f => f.name)).toEqual(['ca.zip/T1/IM_0001', 'ca.zip/T1/IM_0002'])
    expect(await text(files[0])).toBe(long)
    expect(await text(files[1])).toBe('nguyên')
  })

  it('bỏ thư mục và file phụ của hệ điều hành', async () => {
    const files = await unzip(zipFile(buildZip([
      { name: 'T1/', data: bytesOf(''), method: 0 },
      { name: '__MACOSX/T1/._IM_1', data: bytesOf('x') },
      { name: 'T1/.DS_Store', data: bytesOf('x') },
      { name: 'DICOMDIR', data: bytesOf('x') },
      { name: 'T1/IM_1', data: bytesOf('ảnh') },
    ])), LIMIT)
    expect(files.map(f => f.name)).toEqual(['ca.zip/T1/IM_1'])
  })

  it('file có mật khẩu, kiểu nén lạ, vượt dung lượng, hoặc hỏng thì báo lý do', async () => {
    const one = (over: Partial<Item>) => zipFile(buildZip([{ name: 'a', data: bytesOf('abcdef'), ...over }]))
    await expect(unzip(one({ flags: 1 }), LIMIT)).rejects.toThrow(/mật khẩu/)
    await expect(unzip(one({ method: 14 }), LIMIT)).rejects.toThrow(/kiểu nén lạ/)
    await expect(unzip(one({}), 3)).rejects.toThrow(/vượt dung lượng/)
    await expect(unzip(zipFile(bytesOf('không phải zip, chỉ là chữ dài hơn 22 byte')), LIMIT)).rejects.toBeInstanceOf(ZipError)

    const broken = buildZip([{ name: 'a', data: bytesOf('abcdef'.repeat(50)) }])
    broken.fill(0xff, 36, 44)
    await expect(unzip(zipFile(broken), LIMIT)).rejects.toThrow(/bị hỏng/)
  })
})
