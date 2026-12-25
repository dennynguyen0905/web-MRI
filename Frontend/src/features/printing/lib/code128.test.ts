import { describe, expect, it } from 'vitest'
import { code128Bars, code128Symbols } from './code128'

describe('Code 128', () => {
  // Lấy từ `Barcode128.getRawText` của OpenPDF (đường in máy chủ); hai bên phải chọn cùng bộ mã.
  it.each([
    ['2026103100001', [105, 20, 26, 10, 31, 0, 0, 100, 17]],
    ['TEST0001', [104, 52, 37, 51, 52, 99, 0, 1]],
    ['BN2608618', [104, 34, 46, 99, 26, 8, 61, 100, 24]],
    ['A12', [104, 33, 17, 18]],
    ['1', [104, 17]],
  ])('chọn bộ mã giống OpenPDF — %s', (text, expected) => {
    expect(code128Symbols(text)!.slice(0, -1)).toEqual(expected)
  })

  it('mã kiểm tra theo chuẩn: tổng có trọng số chia 103', () => {
    // PJJ123C là ví dụ kinh điển của bộ mã B: 104 + 48·1 + 42·2 + 42·3 + 17·4 + 18·5 + 19·6 + 35·7 = 879 ≡ 55.
    expect(code128Symbols('PJJ123C')!.at(-1)).toBe(55)
  })

  it('mỗi ký hiệu rộng 11 đơn vị, riêng ký hiệu dừng rộng 13', () => {
    const bars = code128Bars('2026103100001')!
    expect(bars.reduce((a, b) => a + b, 0)).toBe(10 * 11 + 13)
    expect(bars).toHaveLength(10 * 6 + 7)
  })

  it('ký tự ngoài ASCII thì không vẽ mã vạch sai', () => {
    expect(code128Bars('Mã01')).toBeNull()
    expect(code128Bars('')).toBeNull()
  })
})
