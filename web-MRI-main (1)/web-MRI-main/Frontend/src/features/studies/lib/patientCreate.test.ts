import { describe, expect, it } from 'vitest'
import { nextMockPatientCode } from '@/shared/api/mock/mockClient'
import { isValidPhone, normalizePhone } from '../components/AddStudyModal'

describe('mã bệnh nhân tự sinh (mock, khớp rule.PatientCodeGenerator)', () => {
  const day = new Date(2026, 11, 5)

  it('bệnh nhân đầu tiên trong ngày nhận số 0001', () => {
    expect(nextMockPatientCode(['TEST0001', 'BN202612040007'], day)).toBe('BN202612050001')
  })

  it('tăng dần theo thứ tự trong ngày', () => {
    expect(nextMockPatientCode(['BN202612050001', 'BN202612050002'], day)).toBe('BN202612050003')
  })
})

describe('số điện thoại', () => {
  it('bỏ khoảng trắng, dấu chấm, gạch nối', () => {
    expect(normalizePhone('090 123-45.67')).toBe('0901234567')
  })

  it('chấp nhận 10–11 số bắt đầu bằng 0', () => {
    expect(isValidPhone('0901234567')).toBe(true)
    expect(isValidPhone('02412345678')).toBe(true)
    expect(isValidPhone('901234567')).toBe(false)
    expect(isValidPhone('12345')).toBe(false)
  })
})
