// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { STATUS_META, STATUS_ORDER } from './status'

// Đọc thẳng từ đĩa: Vitest thay nội dung file CSS bằng chuỗi rỗng kể cả khi import `?raw`.
const css = readFileSync('src/index.css', 'utf8')

/** Nhóm màu trạng thái người dùng chốt 2026-12-26; giá trị thật nằm ở biến CSS trong index.css. */
const colorOf = (status: keyof typeof STATUS_META) => {
  const name = STATUS_META[status].color.slice('var('.length, -1)
  return new RegExp(`${name}:\\s*(#[0-9a-f]{6})`).exec(css)?.[1]
}

describe('nhóm màu trạng thái', () => {
  it('đỏ: chờ đọc, chờ duyệt · xanh dương: đang có người làm · đen: hoàn tất · vàng: chưa tới lượt, đã hủy', () => {
    expect(Object.fromEntries(STATUS_ORDER.map(s => [s, colorOf(s)]))).toEqual({
      SCHEDULED: '#a16207',
      UNREAD: '#e02424',
      READING: '#1c64f2',
      READ: '#e02424',
      APPROVING: '#1c64f2',
      APPROVED: '#111928',
      CANCELLED: '#a16207',
    })
  })
})
