import type { Bed, Room } from './types'

/**
 * Quy tắc đặt mã buồng / giường — **bản chép của `rule.RoomBedNamingRule` ở backend** (nguồn duy nhất
 * là `doc/17-quan-ly-buong-giuong.md` mục 2). Frontend chỉ dùng để chặn sớm và hiện câu báo lỗi dễ
 * hiểu; backend vẫn kiểm lại, và database có CHECK cùng quy tắc (`V11__room_bed_catalog.sql`).
 *
 * - Buồng = tầng + số phòng viết đủ 2 chữ số: tầng 1 phòng 3 → `103`, phòng 10 → `110`, tầng 11 phòng 3 → `1103`.
 * - Giường = `<mã buồng>.<số giường>`: giường 2 buồng 103 → `103.2`, giường 10 → `103.10`.
 */

const ROOM_CODE = /^[1-9][0-9]*(?:0[1-9]|[1-9][0-9])$/
const BED_CODE = /^([1-9][0-9]*(?:0[1-9]|[1-9][0-9]))[.]([1-9][0-9]*)$/

export const isValidRoomCode = (code: string): boolean => ROOM_CODE.test(code)

export const isValidBedCode = (code: string): boolean => BED_CODE.test(code)

/** Suy ra số tầng từ mã buồng hợp lệ: `"103"` → `1`, `"1103"` → `11`. */
export function floorOf(code: string): number | null {
  if (!isValidRoomCode(code)) return null
  return Number(code.slice(0, -2))
}

/** `roomCode(1, 3)` = `"103"`; ném lỗi khi tầng < 1 hoặc phòng ngoài 1…99. */
export function roomCode(floorNo: number, roomNo: number): string {
  if (!Number.isInteger(floorNo) || floorNo < 1) throw new RangeError(`Số tầng phải >= 1: ${floorNo}`)
  if (!Number.isInteger(roomNo) || roomNo < 1 || roomNo > 99) throw new RangeError(`Số phòng phải từ 1 đến 99: ${roomNo}`)
  return `${floorNo}${String(roomNo).padStart(2, '0')}`
}

/** `bedCode("103", 2)` = `"103.2"`. */
export function bedCode(room: string, bedNo: number): string {
  if (!isValidRoomCode(room)) throw new RangeError(`Mã buồng không hợp lệ: ${room}`)
  if (!Number.isInteger(bedNo) || bedNo < 1) throw new RangeError(`Số giường phải >= 1: ${bedNo}`)
  return `${room}.${bedNo}`
}

/** `"103.2"` → `"103"`; `null` khi mã giường sai quy tắc. */
export function roomCodeOfBed(bed: string): string | null {
  const m = BED_CODE.exec(bed)
  return m ? m[1] : null
}

export function bedBelongsToRoom(bed: string, room: string): boolean {
  return isValidRoomCode(room) && roomCodeOfBed(bed) === room
}

/** Một lựa chọn trong ô chọn. `disabled` = hiện nhưng không chọn được (giải thích bằng `hint`). */
export interface PickOption {
  value: string
  label: string
  disabled?: boolean
}

/**
 * Danh sách buồng cho ô chọn: **bỏ buồng hết chỗ** (không xếp thêm được), trừ buồng hiện tại của
 * chỉ định đang sửa — giữ lại để người dùng thấy giá trị đang có thay vì ô chọn bị trống.
 */
export function roomOptions(rooms: Room[], currentRoomCode = ''): PickOption[] {
  return rooms
    .filter(r => !r.isFull || r.code === currentRoomCode)
    .map(r => ({ value: r.code, label: r.isFull ? `${r.code} (hết chỗ)` : r.code }))
}

/**
 * Danh sách giường cho ô chọn: **bỏ giường đang có người**, trừ giường hiện tại của chỉ định đang
 * sửa (chính bệnh nhân này đang nằm đó).
 */
export function bedOptions(beds: Bed[], currentBedCode = ''): PickOption[] {
  return beds
    .filter(b => !b.isOccupied || b.code === currentBedCode)
    .map(b => ({ value: b.code, label: b.code }))
}

/**
 * Bảo đảm giá trị đang chọn luôn có trong danh sách. Chỉ định cũ có thể mang mã buồng/giường không
 * còn trong danh mục (dữ liệu trước quy tắc mới, buồng đã ngừng dùng): nếu thiếu, ô chọn hiện trống và
 * người dùng tưởng chỉ định chưa có giường. Mục thêm vào được ghi rõ là "không có trong danh mục".
 */
export function withCurrent(options: PickOption[], current: string): PickOption[] {
  if (!current || options.some(o => o.value === current)) return options
  return [{ value: current, label: `${current} (không có trong danh mục)` }, ...options]
}

/** Phòng nào có `code` này trong danh sách (để lấy `id` gọi `GET /rooms/{id}/beds`). */
export const findRoom = (rooms: Room[], code: string): Room | undefined => rooms.find(r => r.code === code)
