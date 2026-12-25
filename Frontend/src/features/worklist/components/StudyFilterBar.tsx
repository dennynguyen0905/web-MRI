import type { Device, PatientClass, ServiceItem } from '@/shared/lib/types'
import { Select, cx } from '@/shared/ui/controls'
import { MACHINE_TYPES, devicesOfType, type MachineType, type StudyFilters } from '../lib/studyFilters'

interface Props {
  filters: StudyFilters
  onChange: (next: Partial<StudyFilters>) => void
  devices: Device[]
  serviceItems: ServiceItem[]
  /** Dưới `lg` hàng lọc ẩn đi, mở bằng nút "Bộ lọc"; từ `lg` luôn hiện. */
  mobileOpen?: boolean
}

/**
 * Hàng lọc ngay trên bảng worklist, gồm hai cụm: máy chụp (loại máy → tên máy thuộc loại đó) và thông tin
 * ca chụp (loại bệnh nhân, chỉ định, bộ phận chụp). Bộ lọc trạng thái nằm ở hàng tab phía trên.
 */
export function StudyFilterBar({ filters, onChange, devices, serviceItems, mobileOpen = false }: Props) {
  const typeDevices = devicesOfType(devices, filters.machineType)

  return (
    <div
      role="group"
      aria-label="Bộ lọc worklist"
      className={cx(
        'grid shrink-0 grid-cols-2 gap-1.5 border-b border-line px-2 py-1.5 lg:flex lg:flex-wrap lg:items-center',
        !mobileOpen && 'max-lg:hidden',
      )}
    >
      <div className="lg:w-[118px]">
        <Select
          aria-label="Loại máy"
          placeholder="Loại máy"
          value={filters.machineType}
          // Máy của loại cũ không còn thuộc loại mới, nên đổi loại là bỏ chọn máy.
          onChange={e => onChange({ machineType: e.target.value as MachineType | '', deviceId: '' })}
          options={MACHINE_TYPES.map(t => ({ value: t.value, label: t.label }))}
        />
      </div>
      <div className="lg:w-[190px]" title={filters.machineType ? undefined : 'Chọn loại máy trước'}>
        <Select
          aria-label="Tên máy"
          placeholder={filters.machineType ? 'Tất cả máy' : 'Tên máy'}
          disabled={!filters.machineType}
          value={filters.deviceId}
          onChange={e => onChange({ deviceId: e.target.value })}
          options={typeDevices.map(d => ({ value: String(d.id), label: d.name }))}
          className="disabled:cursor-not-allowed disabled:bg-line-soft"
        />
      </div>

      <span className="mx-1 hidden h-4 w-px bg-line lg:block" />

      <div className="lg:w-[132px]">
        <Select
          aria-label="Loại bệnh nhân"
          placeholder="Loại bệnh nhân"
          value={filters.patientClass}
          onChange={e => onChange({ patientClass: e.target.value as PatientClass | '' })}
          options={[
            { value: 'INPATIENT', label: 'Nội trú' },
            { value: 'OUTPATIENT', label: 'Ngoại trú' },
          ]}
        />
      </div>
      <div className="lg:w-[220px]">
        <Select
          aria-label="Chỉ định"
          placeholder="Chỉ định"
          value={filters.serviceItemId}
          onChange={e => onChange({ serviceItemId: e.target.value })}
          options={serviceItems.map(s => ({ value: String(s.id), label: s.name }))}
        />
      </div>
      <div className="max-lg:col-span-2 lg:w-[132px]">
        <Select
          aria-label="Bộ phận chụp"
          placeholder="Bộ phận chụp"
          value={filters.bodyPart}
          onChange={e => onChange({ bodyPart: e.target.value })}
          options={[...new Set(serviceItems.map(s => s.bodyPart))].map(b => ({ value: b, label: b }))}
        />
      </div>
    </div>
  )
}
