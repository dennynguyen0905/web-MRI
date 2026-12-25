/**
 * Mã vạch Code 128 cho phiếu in, sinh tại chỗ (không gọi dịch vụ ngoài).
 *
 * Chọn bộ mã B/C theo đúng cách của `Barcode128` trong OpenPDF, nên mã vạch của hai đường in giống nhau từng vạch.
 */

/** Bề rộng 6 vạch/khoảng của từng ký hiệu 0…105, ký hiệu 106 (dừng) để riêng vì có 7 vạch. */
const PATTERNS = (
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 ' +
  '221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 ' +
  '221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 ' +
  '212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 ' +
  '231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 ' +
  '231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 ' +
  '314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 ' +
  '112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 ' +
  '111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 ' +
  '214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 ' +
  '114131 311141 411131 211412 211214 211232'
).split(' ')

const START_B = 104
const START_C = 105
const TO_B = 100
const TO_C = 99
const STOP = '2331112'

const digitsAt = (text: string, index: number, count: number) =>
  new RegExp(`^\\d{${count}}`).test(text.slice(index))

/** Dãy ký hiệu gồm cả mã bắt đầu và mã kiểm tra; `null` nếu có ký tự ngoài ASCII in được. */
export function code128Symbols(text: string): number[] | null {
  if (!/^[\x20-\x7e]+$/.test(text)) return null
  let inC = digitsAt(text, 0, 2)
  const symbols = [inC ? START_C : START_B]
  let i = 0
  while (i < text.length) {
    if (digitsAt(text, i, inC ? 2 : 4)) {
      if (!inC) symbols.push(TO_C)
      inC = true
      symbols.push(Number(text.slice(i, i + 2)))
      i += 2
    } else {
      if (inC) symbols.push(TO_B)
      inC = false
      symbols.push(text.charCodeAt(i) - 32)
      i += 1
    }
  }
  symbols.push(symbols.reduce((sum, symbol, position) => sum + symbol * Math.max(1, position), 0) % 103)
  return symbols
}

/** Bề rộng lần lượt của vạch đen, khoảng trắng, vạch đen…; `null` nếu không mã hóa được. */
export function code128Bars(text: string): number[] | null {
  const symbols = code128Symbols(text)
  return symbols && [...symbols.map(s => PATTERNS[s]).join(''), ...STOP].map(Number)
}
