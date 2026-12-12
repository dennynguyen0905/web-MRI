import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileHead, readWholeFile } from '@/shared/lib/fileBytes'

/**
 * `readFileHead` có hai đường đi: `Blob.arrayBuffer()` của trình duyệt thật, và `FileReader` cho
 * môi trường thiếu `arrayBuffer` (jsdom của bộ test). Test dưới đây đi cả hai đường, nên phải tự
 * dựng Blob giả có `arrayBuffer()` — Blob của jsdom không có.
 */

const bytes = (...values: number[]) => new Uint8Array(values)
const asList = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('đọc byte qua FileReader (đường của jsdom)', () => {
  it('chỉ đọc đúng số byte đầu được yêu cầu', async () => {
    const file = new Blob([bytes(1, 2, 3, 4, 5)])
    expect(asList(await readFileHead(file, 3))).toEqual([1, 2, 3])
    expect(asList(await readFileHead(file, 1))).toEqual([1])
  })

  it('bytes >= file.size thì đọc trọn file, không cắt cụt', async () => {
    const file = new Blob([bytes(9, 8, 7)])
    expect(asList(await readFileHead(file, 3))).toEqual([9, 8, 7])
    expect(asList(await readFileHead(file, 100))).toEqual([9, 8, 7])
  })

  it('readWholeFile đọc hết, kể cả file rỗng', async () => {
    expect(asList(await readWholeFile(new Blob([bytes(4, 5, 6)])))).toEqual([4, 5, 6])
    expect(asList(await readWholeFile(new Blob([])))).toEqual([])
  })
})

/** Blob giả **có** `arrayBuffer()` để kiểm đường chính của trình duyệt thật. */
const blobWithArrayBuffer = (data: Uint8Array) => {
  const calls: string[] = []
  const make = (chunk: Uint8Array): Blob => ({
    size: chunk.byteLength,
    slice: (start: number, end: number) => {
      calls.push(`slice(${start},${end})`)
      return make(chunk.slice(start, end))
    },
    arrayBuffer: () => {
      calls.push('arrayBuffer')
      return Promise.resolve(chunk.slice().buffer as ArrayBuffer)
    },
  } as unknown as Blob)
  return { file: make(data), calls }
}

describe('đọc byte qua Blob.arrayBuffer (đường của trình duyệt)', () => {
  it('dùng arrayBuffer() của Blob chứ không qua FileReader', async () => {
    const { file, calls } = blobWithArrayBuffer(bytes(10, 20, 30, 40))
    expect(asList(await readFileHead(file, 2))).toEqual([10, 20])
    expect(calls).toEqual(['slice(0,2)', 'arrayBuffer'])
  })

  it('đọc cả file thì không cắt lát vô ích', async () => {
    const { file, calls } = blobWithArrayBuffer(bytes(10, 20, 30))
    expect(asList(await readWholeFile(file))).toEqual([10, 20, 30])
    expect(calls).toEqual(['arrayBuffer'])
  })
})

/** FileReader giả báo lỗi ngay khi được gọi, để kiểm nhánh `reader.onerror`. */
const stubFailingFileReader = (error: unknown) => {
  vi.stubGlobal('FileReader', class {
    error = error
    result: ArrayBuffer | null = null
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    readAsArrayBuffer() {
      this.onerror?.()
    }
  })
}

describe('FileReader báo lỗi', () => {
  it('giữ nguyên lỗi của reader để chỗ gọi biết nguyên nhân', async () => {
    const boom = new Error('ổ đĩa không đọc được')
    stubFailingFileReader(boom)
    await expect(readFileHead(new Blob([bytes(1)]), 1)).rejects.toBe(boom)
  })

  it('reader không kèm lỗi thì vẫn từ chối, kèm câu báo lỗi tiếng Việt', async () => {
    stubFailingFileReader(null)
    await expect(readWholeFile(new Blob([bytes(1, 2)]))).rejects.toThrow('Không đọc được file')
  })
})
