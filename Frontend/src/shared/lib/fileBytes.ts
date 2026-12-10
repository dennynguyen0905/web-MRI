/**
 * Đọc byte từ `File`/`Blob` của trình duyệt.
 *
 * Tách riêng vì cả bộ đọc DICOM và bộ đọc NIfTI đều cần, và vì phải có nhánh dự phòng:
 * `Blob.arrayBuffer()` là đường chính, nhưng môi trường test (jsdom) không có nó, nên vẫn giữ
 * `FileReader` để cùng một đoạn mã chạy được ở cả hai nơi.
 */

/** Đọc `bytes` byte đầu của một file (hoặc cả file nếu `bytes >= file.size`). */
export function readFileHead(file: Blob, bytes: number): Promise<ArrayBuffer> {
  const slice = bytes >= file.size ? file : file.slice(0, bytes)
  if (typeof slice.arrayBuffer === 'function') return slice.arrayBuffer()
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = () => reject(reader.error ?? new Error('Không đọc được file'))
    reader.readAsArrayBuffer(slice)
  })
}

/** Đọc toàn bộ file. */
export const readWholeFile = (file: Blob): Promise<ArrayBuffer> => readFileHead(file, file.size)
