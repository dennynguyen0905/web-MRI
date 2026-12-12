import { describe, expect, it } from 'vitest'
import {
  bedBelongsToRoom, bedCode, bedOptions, findRoom, floorOf, isValidBedCode, isValidRoomCode, roomCode,
  roomCodeOfBed, roomOptions, withCurrent,
} from './roomBed'
import type { Bed, Room } from './types'

/** Khóa Frontend vào đúng `rule.RoomBedNamingRule` (backend) và `doc/17` mục 2. */
describe('quy tắc đặt mã buồng', () => {
  it('tầng + số phòng 2 chữ số', () => {
    expect(roomCode(1, 3)).toBe('103')
    expect(roomCode(1, 10)).toBe('110')
    expect(roomCode(11, 3)).toBe('1103')
    expect(roomCode(3, 99)).toBe('399')
  })

  it('tầng 1 phòng 11 không nhầm với tầng 11 phòng 1', () => {
    expect(roomCode(1, 11)).toBe('111')
    expect(roomCode(11, 1)).toBe('1101')
  })

  it('tầng hoặc phòng ngoài khoảng bị từ chối', () => {
    expect(() => roomCode(0, 3)).toThrow(RangeError)
    expect(() => roomCode(1, 0)).toThrow(RangeError)
    expect(() => roomCode(1, 100)).toThrow(RangeError)
  })

  it.each(['101', '103', '110', '199', '201', '1103', '2099'])('chấp nhận %s', code => {
    expect(isValidRoomCode(code)).toBe(true)
  })

  it.each(['', ' ', 'P101', 'p101', '100', '1', '10', '01', '0103', '103 ', ' 103', '1.03', '103.2', '1000', '101a'])(
    'từ chối %j', code => {
      expect(isValidRoomCode(code)).toBe(false)
    })
})

describe('quy tắc đặt mã giường', () => {
  it('thêm hậu tố số giường', () => {
    expect(bedCode('103', 2)).toBe('103.2')
    expect(bedCode('103', 10)).toBe('103.10')
    expect(bedCode('1103', 1)).toBe('1103.1')
  })

  it.each(['103.1', '103.2', '103.10', '201.12', '1103.1'])('chấp nhận %s', code => {
    expect(isValidBedCode(code)).toBe(true)
  })

  it.each(['', '103', '103.', '103.0', '103.01', '.2', '103.2.1', 'P101.1', '100.1', '103,2', '3', '103.a'])(
    'từ chối %j', code => {
      expect(isValidBedCode(code)).toBe(false)
    })

  it('mã buồng sai hoặc số giường không hợp lệ thì bedCode từ chối', () => {
    expect(() => bedCode('100', 1)).toThrow(RangeError)
    expect(() => bedCode('P101', 1)).toThrow(RangeError)
    expect(() => bedCode('', 1)).toThrow(RangeError)
    expect(() => bedCode('103', 0)).toThrow(RangeError)
    expect(() => bedCode('103', -2)).toThrow(RangeError)
    expect(() => bedCode('103', 1.5)).toThrow(RangeError)
  })

  it('tách mã buồng khỏi mã giường và so khớp đúng buồng', () => {
    expect(roomCodeOfBed('103.10')).toBe('103')
    expect(roomCodeOfBed('1103.2')).toBe('1103')
    expect(roomCodeOfBed('abc')).toBeNull()
    expect(bedBelongsToRoom('103.2', '103')).toBe(true)
    expect(bedBelongsToRoom('103.2', '104')).toBe(false)
    // Giường của buồng 1103 không thuộc buồng 103.
    expect(bedBelongsToRoom('1103.2', '103')).toBe(false)
    // Mã buồng đem so sánh cũng phải hợp quy tắc, không chỉ mã giường.
    expect(bedBelongsToRoom('100.2', '100')).toBe(false)
  })
})

describe('suy ra tầng và tra cứu buồng', () => {
  it('floorOf lấy phần tầng của mã buồng, mã sai thì null', () => {
    expect(floorOf('103')).toBe(1)
    expect(floorOf('110')).toBe(1)
    expect(floorOf('199')).toBe(1)
    expect(floorOf('1103')).toBe(11)
    expect(floorOf('2099')).toBe(20)
    // Mã sai quy tắc (`100` không có phòng 00, `P101` có chữ) không được suy ra tầng.
    expect(floorOf('100')).toBeNull()
    expect(floorOf('P101')).toBeNull()
    expect(floorOf('10')).toBeNull()
    expect(floorOf('')).toBeNull()
  })

  it('floorOf khớp đúng floorNo mà roomCode sinh ra', () => {
    for (const [floorNo, roomNo] of [[1, 3], [1, 10], [7, 99], [11, 1], [20, 99]]) {
      expect(floorOf(roomCode(floorNo, roomNo))).toBe(floorNo)
    }
  })

  it('findRoom lấy đúng buồng theo mã (để gọi GET /rooms/{id}/beds)', () => {
    const rooms = [room(1, '201'), room(2, '202', true), room(3, '1103')]
    expect(findRoom(rooms, '202')?.id).toBe(2)
    expect(findRoom(rooms, '1103')?.id).toBe(3)
    expect(findRoom(rooms, '203')).toBeUndefined()
    expect(findRoom([], '201')).toBeUndefined()
  })
})

const room = (id: number, code: string, isFull = false): Room =>
  ({ id, code, floorNo: Number(code.slice(0, -2)), departmentId: 7, isFull })
const bed = (id: number, code: string, isOccupied = false): Bed =>
  ({ id, roomId: 1, code, bedNo: Number(code.split('.')[1]), isOccupied })

describe('danh sách chọn buồng / giường', () => {
  it('ẩn buồng hết chỗ nhưng giữ buồng hiện tại của chỉ định đang sửa', () => {
    const rooms = [room(1, '201'), room(2, '202', true), room(3, '203', true)]
    expect(roomOptions(rooms).map(o => o.value)).toEqual(['201'])
    expect(roomOptions(rooms, '202').map(o => o.value)).toEqual(['201', '202'])
    expect(roomOptions(rooms, '202').find(o => o.value === '202')?.label).toBe('202 (hết chỗ)')
  })

  it('withCurrent thêm giá trị cũ không còn trong danh mục, không nhân đôi giá trị đã có', () => {
    const options = [{ value: '201', label: '201' }]
    expect(withCurrent(options, '201')).toEqual(options)
    expect(withCurrent(options, '')).toEqual(options)
    expect(withCurrent(options, 'P101')).toEqual([
      { value: 'P101', label: 'P101 (không có trong danh mục)' },
      { value: '201', label: '201' },
    ])
  })

  it('ẩn giường có người nhưng giữ giường bệnh nhân này đang nằm', () => {
    const beds = [bed(1, '201.1', true), bed(2, '201.2'), bed(3, '201.3', true)]
    expect(bedOptions(beds).map(o => o.value)).toEqual(['201.2'])
    expect(bedOptions(beds, '201.3').map(o => o.value)).toEqual(['201.2', '201.3'])
  })
})
