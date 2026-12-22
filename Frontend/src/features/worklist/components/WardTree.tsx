import { useState } from 'react'
import type { Ward, WardRoom } from '@/shared/lib/types'
import { Checkbox, cx } from '@/shared/ui/controls'
import { ChevronDown, ChevronRight, Lock } from '@/shared/ui/Icon'
import {
  type WardSelection, isRoomCovered, selectedCountInWard, toggleBed, toggleRoom, toggleWard,
} from '../lib/wardSelection'

/*
 * Nhánh "khoa lâm sàng" (Cấp cứu, Nội tổng hợp, Ngoại tổng hợp…) trong cây bên trái worklist.
 *
 * Khoa Chẩn đoán hình ảnh mở ra nhóm máy → máy chụp; khoa lâm sàng không có máy mà có buồng → giường
 * (`doc/17-quan-ly-buong-giuong.md`), nên mở ra đúng cấu trúc đó. Dữ liệu (kể cả số ca ở từng nút) lấy
 * một lần từ `GET /wards` theo cùng bộ lọc với bảng. Tích khoa / buồng / giường thì worklist chỉ còn ca do
 * khoa đó chỉ định, hoặc có phiếu ghi buồng / giường đó, hoặc của bệnh nhân đang nằm ở đó.
 */

interface WardNodeProps {
  ward: Ward
  selection: WardSelection
  onChange: (next: WardSelection) => void
}

/** Số ca ở một nút; 0 thì làm mờ để mắt tập trung vào nút có ca. */
function CountBadge({ n, label }: { n: number; label: string }) {
  return (
    <span
      title={`${n} ca chụp ${label}`}
      className={cx(
        'shrink-0 rounded px-1 text-[10px] font-semibold tabular-nums',
        n > 0 ? 'bg-line-soft text-ink-2' : 'text-ink-4',
      )}
    >
      {n}
    </span>
  )
}

export function WardNode({ ward, selection, onChange }: WardNodeProps) {
  // Khoa lâm sàng mặc định thu gọn: mỗi khoa có vài buồng, mở hết thì cây quá dài.
  const [open, setOpen] = useState(false)
  const roomCodes = ward.rooms.map(r => r.code)
  const wardChecked = selection.wardDepartmentIds.includes(ward.departmentId)
  const selected = selectedCountInWard(selection, ward.departmentId, roomCodes)
  const fullRooms = ward.rooms.filter(r => r.isFull).length

  return (
    <div data-ward={ward.code}>
      <div className="flex h-[22px] w-full items-center gap-1 rounded px-0.5 transition-colors hover:bg-line-soft desktop:h-[26px]">
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          aria-label={`${open ? 'Thu gọn' : 'Mở'} khoa ${ward.name}`}
          className="focus-ring flex h-4 w-4 shrink-0 items-center justify-center rounded text-ink-4"
        >
          {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        </button>
        <Checkbox
          checked={wardChecked}
          onChange={() => onChange(toggleWard(selection, ward.departmentId, roomCodes))}
          className="min-w-0 flex-1"
          label={(
            <span className="flex min-w-0 items-center gap-1" title={`Lọc ca do khoa ${ward.name} chỉ định hoặc của bệnh nhân đang nằm khoa`}>
              <Lock size={11} className="shrink-0 text-brand-500" />
              <span className="min-w-0 flex-1 truncate text-[11px] font-semibold uppercase tracking-wide text-ink desktop:text-[12px]">
                {ward.name}
              </span>
            </span>
          )}
        />
        {selected > 0 && !wardChecked && (
          <span title="Số mục đang chọn" className="shrink-0 rounded bg-brand-50 px-1 text-[10px] font-semibold text-brand-700">
            {selected} chọn
          </span>
        )}
        <CountBadge n={ward.studyCount} label={`của khoa ${ward.name}`} />
      </div>

      {open && (
        <div className="pl-3">
          {ward.rooms.length === 0 ? (
            <div className="py-1 pl-5 text-[10.5px] text-ink-4 desktop:text-[11.5px]">Khoa chưa khai báo buồng.</div>
          ) : (
            <div className="py-0.5 pl-5 text-[10px] text-ink-4 desktop:text-[11px]">
              {ward.roomCount} buồng · {ward.occupiedBedCount}/{ward.bedCount} giường có người
              {fullRooms > 0 ? ` · ${fullRooms} buồng hết chỗ` : ''}
            </div>
          )}
          {ward.rooms.map(room => (
            <RoomNode key={room.id} departmentId={ward.departmentId} room={room} selection={selection} onChange={onChange} />
          ))}
        </div>
      )}
    </div>
  )
}

function RoomNode({ departmentId, room, selection, onChange }: {
  departmentId: number
  room: WardRoom
  selection: WardSelection
  onChange: (next: WardSelection) => void
}) {
  const [open, setOpen] = useState(false)
  const wardCovered = selection.wardDepartmentIds.includes(departmentId)
  const covered = isRoomCovered(selection, departmentId, room.code)

  return (
    <div data-room={room.code}>
      <div className="flex h-[22px] items-center gap-1 rounded px-0.5 hover:bg-line-soft desktop:h-[26px]">
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          aria-label={`${open ? 'Thu gọn' : 'Mở'} buồng ${room.code}`}
          className="focus-ring flex h-4 w-4 shrink-0 items-center justify-center rounded text-ink-4"
        >
          {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        </button>
        <Checkbox
          checked={covered}
          disabled={wardCovered}
          onChange={() => onChange(toggleRoom(selection, room.code))}
          className="min-w-0 flex-1"
          label={(
            <span
              className="flex min-w-0 items-center gap-1.5"
              title={`Buồng ${room.code} · Tầng ${room.floorNo} · ${room.occupiedBedCount}/${room.bedCount} giường có người`}
            >
              {/* Mã buồng luôn hiện đủ; phần phụ (tầng, giường có người) mới bị cắt khi thanh bên hẹp. */}
              <span className="shrink-0 text-[11px] text-ink-2 desktop:text-[12px]">Buồng {room.code}</span>
              <span className="min-w-0 truncate text-[10px] text-ink-4">
                T{room.floorNo} · {room.occupiedBedCount}/{room.bedCount}
              </span>
            </span>
          )}
        />
        <span
          className={cx(
            'shrink-0 rounded px-1 text-[10px] font-medium',
            room.isFull ? 'bg-[#fdf2f2] text-[#c81e1e]' : 'bg-[#ecfdf3] text-[#067647]',
          )}
        >
          {room.isFull ? 'Hết chỗ' : 'Còn chỗ'}
        </span>
        <CountBadge n={room.studyCount} label={`ở buồng ${room.code}`} />
      </div>

      {open && (
        <div className="pl-5">
          {room.beds.length === 0 && <div className="py-0.5 pl-5 text-[10.5px] text-ink-4">Buồng chưa có giường.</div>}
          {room.beds.map(bed => (
            <div key={bed.id} data-bed={bed.code} className="flex h-[22px] items-center gap-1 pl-5 desktop:h-[26px]">
              <Checkbox
                checked={covered || selection.beds.includes(bed.code)}
                disabled={covered}
                onChange={() => onChange(toggleBed(selection, bed.code))}
                className="min-w-0 flex-1"
                label={<span className="truncate text-[10.5px] text-ink-3 desktop:text-[11.5px]">Giường {bed.code}</span>}
              />
              <span
                title={bed.isOccupied ? 'Đang có bệnh nhân' : 'Giường trống'}
                className={cx('h-1.5 w-1.5 shrink-0 rounded-full', bed.isOccupied ? 'bg-brand-600' : 'bg-line')}
              />
              <span className="sr-only">{bed.isOccupied ? 'Đang có bệnh nhân' : 'Giường trống'}</span>
              <CountBadge n={bed.studyCount} label={`ở giường ${bed.code}`} />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
