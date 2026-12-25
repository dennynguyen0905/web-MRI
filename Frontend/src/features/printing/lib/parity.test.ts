import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { PrintSection } from '../api/printApi'
import { type FlowRow, paginate } from './paginate'
import { type PrintSheet, type PrintSource, buildSheet } from './sheet'
import { cleanText, wrapText } from './text'

/**
 * Khóa hai đường in vào cùng một file đối chiếu: `doc/mau-in/doi-chieu-hai-duong-in.json`. Kỳ vọng trong file viết
 * tay theo yêu cầu, không sinh từ code. Bản song sinh bên máy chủ: `PrintParityTest.java`.
 */
interface Fixture {
  sheets: { name: string; section: PrintSection; input: PrintSource; expected: PrintSheet }[]
  clean: { raw: string; text: string }[]
  wrap: { text: string; width: number; lines: string[] }[]
  pagination: {
    name: string
    rows: { gap: number; base: number; min_height: number; lines: number[]; keep_with_next: boolean; header: number }[]
    first: number
    next: number
    sign: number
    pages: [row: number, from: number, to: number, repeated: boolean][][]
  }[]
}

const fixture = JSON.parse(
  readFileSync(resolve(process.cwd(), '../doc/mau-in/doi-chieu-hai-duong-in.json'), 'utf8'),
) as Fixture

describe('Đối chiếu hai đường in', () => {
  it.each(fixture.sheets)('nội dung tờ phiếu — $name', ({ section, input, expected }) => {
    expect(buildSheet(section, input)).toEqual(expected)
  })

  it.each(fixture.clean)('chuẩn hóa chữ — $raw', ({ raw, text }) => {
    expect(cleanText(raw)).toBe(text)
  })

  it.each(fixture.wrap)('ngắt dòng — $text', ({ text, width, lines }) => {
    expect(wrapText(text, width, () => 1)).toEqual(lines)
  })

  it.each(fixture.pagination)('chia trang — $name', ({ rows, first, next, sign, pages }) => {
    const flow = rows.map((r): FlowRow => ({
      gap: r.gap, base: r.base, minHeight: r.min_height, lines: r.lines, keepWithNext: r.keep_with_next, header: r.header,
    }))
    expect(paginate(flow, { first, next, sign }).map(p => p.map(s => [s.row, s.from, s.to, s.repeated]))).toEqual(pages)
  })
})
