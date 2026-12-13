import { describe, expect, it } from 'vitest'
import { isSamePerson, normalizeName, normalizePhone, samePhone } from './patientDuplicate'

describe('normalizePhone', () => {
  it('bỏ ký tự ngăn cách', () => {
    expect(normalizePhone('0912 345 678')).toBe('0912345678')
    expect(normalizePhone('(091) 234-5678')).toBe('0912345678')
    expect(normalizePhone('0912.345.678')).toBe('0912345678')
  })

  it('đổi đầu số quốc tế về 0', () => {
    expect(normalizePhone('+84 912 345 678')).toBe('0912345678')
    expect(normalizePhone('84912345678')).toBe('0912345678')
  })

  it('trả null khi rỗng hoặc quá ngắn', () => {
    expect(normalizePhone(null)).toBeNull()
    expect(normalizePhone('  ')).toBeNull()
    expect(normalizePhone('abc')).toBeNull()
    expect(normalizePhone('12345')).toBeNull()
  })
})

describe('samePhone', () => {
  it('khớp qua các định dạng khác nhau', () => {
    expect(samePhone('0912 345 678', '+84912345678')).toBe(true)
    expect(samePhone('0912345678', '0912345679')).toBe(false)
    expect(samePhone(null, null)).toBe(false)
  })
})

describe('normalizeName / isSamePerson', () => {
  it('bỏ dấu, gộp khoảng trắng, không phân biệt hoa thường', () => {
    expect(normalizeName('  Nguyễn   Văn  Đạt ')).toBe('nguyen van dat')
  })

  it('cần đủ họ tên và ngày sinh', () => {
    expect(isSamePerson('Nguyễn Văn A', '1990-05-20', 'NGUYEN VAN A', '1990-05-20')).toBe(true)
    expect(isSamePerson('Nguyễn Văn A', '1990-05-20', 'Nguyễn Văn B', '1990-05-20')).toBe(false)
    expect(isSamePerson('Nguyễn Văn A', '1990-05-20', 'Nguyễn Văn A', '1990-05-21')).toBe(false)
  })

  it('thiếu ngày sinh thì không đủ căn cứ để chặn', () => {
    expect(isSamePerson('Nguyễn Văn A', null, 'Nguyễn Văn A', '1990-05-20')).toBe(false)
    expect(isSamePerson('', '1990-05-20', '', '1990-05-20')).toBe(false)
  })
})
