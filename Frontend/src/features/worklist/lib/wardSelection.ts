import type { Room } from '@/shared/lib/types'

/*
 * Lựa chọn trên cây khoa lâm sàng (Cấp cứu, Nội tổng hợp, Ngoại tổng hợp…) ở thanh bên trái worklist.
 *
 * Ba cấp: khoa → buồng (`103`) → giường (`103.2`). Backend gộp ba danh sách bằng OR thành một điều kiện
 * "vị trí" (`StudyDaoImpl.locationPredicate`), nên chọn cấp cao hơn đã bao trùm cấp dưới: tích cả khoa thì
 * mọi buồng, giường của khoa đó được coi là đã chọn và bị bỏ khỏi danh sách riêng — tránh gửi thừa và để
 * bỏ tích khoa là bỏ trọn nhánh.
 */
export interface WardSelection {
  wardDepartmentIds: number[]
  rooms: string[]
  beds: string[]
}

export const EMPTY_WARD_SELECTION: WardSelection = { wardDepartmentIds: [], rooms: [], beds: [] }

/** Mã giường thuộc buồng: `<mã buồng>.<số giường>` (`doc/17-quan-ly-buong-giuong.md`). */
export function bedBelongsToRoom(bedCode: string, roomCode: string): boolean {
  return bedCode.startsWith(`${roomCode}.`)
}

/** Tích / bỏ tích cả khoa. Tích thì bỏ các buồng, giường riêng lẻ của khoa đó (đã được bao trùm). */
export function toggleWard(sel: WardSelection, departmentId: number, roomsOfWard: Room[]): WardSelection {
  if (sel.wardDepartmentIds.includes(departmentId)) {
    return { ...sel, wardDepartmentIds: sel.wardDepartmentIds.filter(id => id !== departmentId) }
  }
  const roomCodes = roomsOfWard.map(r => r.code)
  return {
    wardDepartmentIds: [...sel.wardDepartmentIds, departmentId],
    rooms: sel.rooms.filter(code => !roomCodes.includes(code)),
    beds: sel.beds.filter(bed => !roomCodes.some(room => bedBelongsToRoom(bed, room))),
  }
}

/** Tích / bỏ tích cả buồng. Tích thì bỏ các giường riêng lẻ của buồng đó. */
export function toggleRoom(sel: WardSelection, roomCode: string): WardSelection {
  if (sel.rooms.includes(roomCode)) {
    return { ...sel, rooms: sel.rooms.filter(code => code !== roomCode) }
  }
  return {
    ...sel,
    rooms: [...sel.rooms, roomCode],
    beds: sel.beds.filter(bed => !bedBelongsToRoom(bed, roomCode)),
  }
}

/** Tích / bỏ tích một giường. */
export function toggleBed(sel: WardSelection, bedCode: string): WardSelection {
  return sel.beds.includes(bedCode)
    ? { ...sel, beds: sel.beds.filter(code => code !== bedCode) }
    : { ...sel, beds: [...sel.beds, bedCode] }
}

/** Buồng đã được chọn trọn — trực tiếp hoặc vì cả khoa của nó đã được chọn. */
export function isRoomCovered(sel: WardSelection, room: Room): boolean {
  return sel.rooms.includes(room.code) || sel.wardDepartmentIds.includes(room.departmentId)
}

/** Số mục đang chọn ở một khoa (tính cả khoa, buồng, giường) — hiện cạnh tên khoa. */
export function selectedCountInWard(sel: WardSelection, departmentId: number, roomsOfWard: Room[]): number {
  if (sel.wardDepartmentIds.includes(departmentId)) return 1
  const roomCodes = roomsOfWard.map(r => r.code)
  const rooms = sel.rooms.filter(code => roomCodes.includes(code)).length
  const beds = sel.beds.filter(bed => roomCodes.some(room => bedBelongsToRoom(bed, room))).length
  return rooms + beds
}
