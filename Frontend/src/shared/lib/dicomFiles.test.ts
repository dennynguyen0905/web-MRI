import { describe, expect, it } from 'vitest'
import { MAX_FILES_PER_PICK, isIgnoredPath } from './dicomFiles'

/** `File` trong jsdom không cho gán `webkitRelativePath` qua constructor — định nghĩa tay như trình duyệt làm. */
const fileAt = (relativePath: string): File => {
  const name = relativePath.split('/').pop() ?? relativePath
  const file = new File(['x'], name)
  if (relativePath.includes('/')) Object.defineProperty(file, 'webkitRelativePath', { value: relativePath })
  return file
}

describe('isIgnoredPath', () => {
  it('bỏ file nằm trong thư mục công cụ/mã nguồn', () => {
    expect(isIgnoredPath(fileAt('proj/node_modules/react/index.js'))).toBe(true)
    expect(isIgnoredPath(fileAt('proj/.git/HEAD'))).toBe(true)
    expect(isIgnoredPath(fileAt('proj/sub/dist/app.js'))).toBe(true)
  })

  it('giữ file ảnh trong thư mục ca bình thường', () => {
    expect(isIgnoredPath(fileAt('00005/T1/IM_0001'))).toBe(false)
    expect(isIgnoredPath(fileAt('Ca MRI/series 3/1.2.840.113619.dcm'))).toBe(false)
  })

  it('chỉ xét thư mục, không xét tên file trùng tên thư mục bị bỏ qua', () => {
    expect(isIgnoredPath(fileAt('ca-01/dist'))).toBe(false)
  })

  it('file chọn lẻ (không có đường dẫn tương đối) không bao giờ bị bỏ', () => {
    expect(isIgnoredPath(new File(['x'], 'node_modules'))).toBe(false)
  })

  it('giới hạn số file một lần chọn là con số hợp lý', () => {
    expect(MAX_FILES_PER_PICK).toBeGreaterThanOrEqual(1000)
  })
})
