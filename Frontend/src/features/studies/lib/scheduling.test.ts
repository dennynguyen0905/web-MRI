import { describe, expect, it } from 'vitest'
import { isScheduledInPast, toDateTimeLocalValue } from './scheduling'

describe('toDateTimeLocalValue', () => {
  it('định dạng YYYY-MM-DDTHH:mm theo giờ địa phương, có số 0 đứng đầu', () => {
    expect(toDateTimeLocalValue(new Date(2026, 0, 5, 7, 3, 59))).toBe('2026-01-05T07:03')
  })

  it('giữ đúng giờ cuối ngày, cuối năm', () => {
    expect(toDateTimeLocalValue(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31T23:59')
  })

  it('khớp định dạng ô datetime-local', () => {
    expect(toDateTimeLocalValue(new Date())).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  })
})

describe('isScheduledInPast', () => {
  const min = '2026-12-18T09:30'

  it('sớm hơn mốc là quá khứ', () => {
    expect(isScheduledInPast('2026-12-18T09:29', min)).toBe(true)
    expect(isScheduledInPast('2026-12-17T23:59', min)).toBe(true)
    expect(isScheduledInPast('2025-12-31T10:00', min)).toBe(true)
  })

  it('đúng bằng mốc hoặc muộn hơn thì hợp lệ', () => {
    expect(isScheduledInPast(min, min)).toBe(false)
    expect(isScheduledInPast('2026-12-18T09:31', min)).toBe(false)
    expect(isScheduledInPast('2027-01-01T00:00', min)).toBe(false)
  })

  it('so theo phút, bỏ qua phần giây', () => {
    expect(isScheduledInPast('2026-12-18T09:30:00', '2026-12-18T09:30:45')).toBe(false)
  })

  it('ô trống hoặc sai định dạng không bị coi là quá khứ', () => {
    expect(isScheduledInPast('', min)).toBe(false)
    expect(isScheduledInPast('abc', min)).toBe(false)
    expect(isScheduledInPast('2026-12-18T09:00', '')).toBe(false)
  })
})
