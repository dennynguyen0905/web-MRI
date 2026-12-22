import { describe, expect, it } from 'vitest'
import {
  EMPTY_WARD_SELECTION, bedBelongsToRoom, isRoomCovered, selectedCountInWard, toggleBed, toggleRoom, toggleWard,
} from './wardSelection'

const CC = 6
const NOI = 7
const roomsCC = ['101', '102']

describe('wardSelection', () => {
  it('mã giường thuộc buồng theo dạng <buồng>.<số>, không nhầm buồng có mã là tiền tố', () => {
    expect(bedBelongsToRoom('103.2', '103')).toBe(true)
    expect(bedBelongsToRoom('1030.1', '103')).toBe(false)
    expect(bedBelongsToRoom('203.1', '103')).toBe(false)
  })

  it('tích cả khoa thì bỏ buồng, giường riêng lẻ của khoa đó nhưng giữ của khoa khác', () => {
    const sel = { wardDepartmentIds: [], rooms: ['101', '201'], beds: ['102.3', '201.1'] }
    const next = toggleWard(sel, CC, roomsCC)
    expect(next).toEqual({ wardDepartmentIds: [CC], rooms: ['201'], beds: ['201.1'] })
    // Bỏ tích khoa là bỏ trọn nhánh.
    expect(toggleWard(next, CC, roomsCC)).toEqual({ wardDepartmentIds: [], rooms: ['201'], beds: ['201.1'] })
  })

  it('tích buồng thì bỏ giường riêng lẻ của buồng đó; tích lại thì bỏ chọn buồng', () => {
    const sel = { ...EMPTY_WARD_SELECTION, beds: ['201.1', '202.2'] }
    const next = toggleRoom(sel, '201')
    expect(next).toEqual({ wardDepartmentIds: [], rooms: ['201'], beds: ['202.2'] })
    expect(toggleRoom(next, '201').rooms).toEqual([])
  })

  it('tích / bỏ tích từng giường', () => {
    const once = toggleBed(EMPTY_WARD_SELECTION, '101.4')
    expect(once.beds).toEqual(['101.4'])
    expect(toggleBed(once, '101.4').beds).toEqual([])
  })

  it('buồng được coi là đã chọn khi chọn trực tiếp hoặc khi cả khoa đã chọn', () => {
    expect(isRoomCovered(EMPTY_WARD_SELECTION, NOI, '201')).toBe(false)
    expect(isRoomCovered({ ...EMPTY_WARD_SELECTION, rooms: ['201'] }, NOI, '201')).toBe(true)
    expect(isRoomCovered({ ...EMPTY_WARD_SELECTION, wardDepartmentIds: [NOI] }, NOI, '201')).toBe(true)
    expect(isRoomCovered({ ...EMPTY_WARD_SELECTION, wardDepartmentIds: [CC] }, NOI, '201')).toBe(false)
  })

  it('đếm số mục đang chọn trong một khoa', () => {
    expect(selectedCountInWard(EMPTY_WARD_SELECTION, CC, roomsCC)).toBe(0)
    expect(selectedCountInWard({ wardDepartmentIds: [], rooms: ['101', '201'], beds: ['102.1', '201.2'] }, CC, roomsCC)).toBe(2)
    expect(selectedCountInWard({ ...EMPTY_WARD_SELECTION, wardDepartmentIds: [CC] }, CC, roomsCC)).toBe(1)
  })
})
