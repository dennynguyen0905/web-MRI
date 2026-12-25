import { describe, expect, it } from 'vitest'
import { isScheduledInPast, toDateTimeLocalValue } from './scheduling'

describe('toDateTimeLocalValue', () => {
  it('định dạng giờ máy theo YYYY-MM-DDTHH:mm, đệm số 0', () => {
    expect(toDateTimeLocalValue(new Date(2026, 0, 5, 7, 3))).toBe('2026-01-05T07:03')
    expect(toDateTimeLocalValue(new Date(2026, 11, 12, 16, 45))).toBe('2026-12-12T16:45')
  })
})

describe('isScheduledInPast', () => {
  const min = '2026-12-12T09:30'
  it('trước thời điểm mở form là quá khứ', () => {
    expect(isScheduledInPast('2026-12-12T09:29', min)).toBe(true)
    expect(isScheduledInPast('2026-12-11T23:59', min)).toBe(true)
    expect(isScheduledInPast('2025-12-12T10:00', min)).toBe(true)
  })
  it('đúng thời điểm mở form hoặc sau đó thì hợp lệ (kể cả sang ngày/năm khác)', () => {
    expect(isScheduledInPast('2026-12-12T09:30', min)).toBe(false)
    expect(isScheduledInPast('2026-12-12T09:31', min)).toBe(false)
    expect(isScheduledInPast('2027-01-01T00:00', min)).toBe(false)
  })
  it('rỗng không phải quá khứ (đã có kiểm tra bắt buộc)', () => {
    expect(isScheduledInPast('', min)).toBe(false)
  })
})
