import { describe, expect, it } from 'vitest'
import type { WardRoom } from '@/shared/lib/types'
import { bedOptions, roomOptions } from './wardOptions'

const ROOMS: WardRoom[] = [
  { id: 1, departmentId: 7, code: 'P101', name: 'Buồng 101', sortOrder: 1, beds: [
    { id: 1, code: '1', sortOrder: 1 }, { id: 2, code: '2', sortOrder: 2 },
  ] },
  { id: 2, departmentId: 7, code: 'P102', name: 'Buồng 102', sortOrder: 2, beds: [] },
  { id: 3, departmentId: 8, code: 'P201', name: 'Buồng 201', sortOrder: 1, beds: [
    { id: 3, code: '1', sortOrder: 1 },
  ] },
]

describe('roomOptions', () => {
  it('chỉ lấy buồng của khoa chỉ định', () => {
    expect(roomOptions(ROOMS, '7').map(o => o.value)).toEqual(['P101', 'P102'])
    expect(roomOptions(ROOMS, 8).map(o => o.value)).toEqual(['P201'])
  })

  it('chưa chọn khoa thì không có buồng nào', () => {
    expect(roomOptions(ROOMS, '')).toEqual([])
    expect(roomOptions(ROOMS, null)).toEqual([])
  })

  it('giữ giá trị cũ ngoài danh mục để không xóa mất dữ liệu HIS', () => {
    const opts = roomOptions(ROOMS, 7, 'HIS-9')
    expect(opts.at(-1)).toEqual({ value: 'HIS-9', label: 'HIS-9 (ngoài danh mục)' })
    expect(roomOptions(ROOMS, 7, 'P101')).toHaveLength(2)
  })
})

describe('bedOptions', () => {
  it('lấy giường theo buồng đã chọn trong đúng khoa', () => {
    expect(bedOptions(ROOMS, 7, 'P101').map(o => o.value)).toEqual(['1', '2'])
    expect(bedOptions(ROOMS, 8, 'P101')).toEqual([])
  })

  it('chưa chọn buồng thì không có giường', () => {
    expect(bedOptions(ROOMS, 7, '')).toEqual([])
  })
})
