/**
 * Đọc file .zip ngay trong trình duyệt (không thêm thư viện), dùng cho file nén lớn hơn mức một lần gửi cho phép:
 * bung ra rồi gửi từng đợt (`imageUploadApi.ts`). Chỉ hỗ trợ đúng hai kiểu nén mà file ZIP thông dụng dùng.
 */

export class ZipError extends Error {}

const END_SIGNATURE = 0x06054b50
const ENTRY_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50
/** Phần cuối file ZIP: 22 byte cố định và tối đa 65535 byte ghi chú. */
const MAX_END_BYTES = 22 + 0xffff
const ZIP64_MARK = 0xffffffff
const STORED = 0
const DEFLATED = 8

const viewOf = async (blob: Blob) => new DataView(await blob.arrayBuffer())

/** Thư mục, file ẩn và file phụ của hệ điều hành; cùng luật với `StudyImageServiceImpl.isOsMetadata`. */
function isOsMetadata(name: string): boolean {
  const path = name.replace(/\\/g, '/')
  const base = path.slice(path.lastIndexOf('/') + 1)
  return base === '' || base.startsWith('.') || path.split('/').includes('__MACOSX')
    || base.toLowerCase() === 'thumbs.db' || base === 'DICOMDIR'
}

/** Bung toàn bộ file trong `archive`. Ném `ZipError` nếu file hỏng, có mật khẩu, hoặc vượt `maxTotalBytes`. */
export async function unzip(archive: File, maxTotalBytes: number): Promise<File[]> {
  const tailStart = Math.max(0, archive.size - MAX_END_BYTES)
  const tail = await viewOf(archive.slice(tailStart))
  let end = tail.byteLength - 22
  while (end >= 0 && tail.getUint32(end, true) !== END_SIGNATURE) end--
  if (end < 0) throw new ZipError('File .zip bị hỏng hoặc tải về chưa đủ')

  const directorySize = tail.getUint32(end + 12, true)
  const directoryStart = tail.getUint32(end + 16, true)
  if (directoryStart === ZIP64_MARK) throw new ZipError('File .zip quá lớn, hãy giải nén rồi chọn cả thư mục')
  const directory = await viewOf(archive.slice(directoryStart, directoryStart + directorySize))

  const files: File[] = []
  let total = 0
  for (let at = 0; at + 46 <= directory.byteLength && directory.getUint32(at, true) === ENTRY_SIGNATURE;) {
    const flags = directory.getUint16(at + 8, true)
    const method = directory.getUint16(at + 10, true)
    const packedSize = directory.getUint32(at + 20, true)
    const size = directory.getUint32(at + 24, true)
    const nameLength = directory.getUint16(at + 28, true)
    const localStart = directory.getUint32(at + 42, true)
    const name = new TextDecoder().decode(new Uint8Array(directory.buffer, at + 46, nameLength))
    at += 46 + nameLength + directory.getUint16(at + 30, true) + directory.getUint16(at + 32, true)
    if (isOsMetadata(name)) continue

    if (flags & 1) throw new ZipError('File .zip có mật khẩu, hãy giải nén rồi chọn cả thư mục')
    if (packedSize === ZIP64_MARK || size === ZIP64_MARK || localStart === ZIP64_MARK) {
      throw new ZipError('File .zip quá lớn, hãy giải nén rồi chọn cả thư mục')
    }
    if (method !== STORED && method !== DEFLATED) {
      throw new ZipError('File .zip dùng kiểu nén lạ, hãy giải nén rồi chọn cả thư mục')
    }
    total += size
    if (total > maxTotalBytes) throw new ZipError('Nội dung file .zip vượt dung lượng cho phép')

    const local = await viewOf(archive.slice(localStart, localStart + 30))
    if (local.byteLength < 30 || local.getUint32(0, true) !== LOCAL_SIGNATURE) throw new ZipError('File .zip bị hỏng')
    const dataStart = localStart + 30 + local.getUint16(26, true) + local.getUint16(28, true)
    const packed = archive.slice(dataStart, dataStart + packedSize)
    const content = method === STORED ? packed : await inflate(packed)
    if (content.size !== size) throw new ZipError('File .zip bị hỏng')
    files.push(new File([content], `${archive.name}/${name}`))
  }
  return files
}

async function inflate(packed: Blob): Promise<Blob> {
  const Ctor = (globalThis as { DecompressionStream?: typeof DecompressionStream }).DecompressionStream
  if (!Ctor) throw new ZipError('Trình duyệt quá cũ, hãy giải nén rồi chọn cả thư mục')
  try {
    return await new Response(packed.stream().pipeThrough(new Ctor('deflate-raw'))).blob()
  } catch {
    throw new ZipError('File .zip bị hỏng')
  }
}
