import type { Department, Device, Modality, PatientClass } from '@/shared/lib/types'

/** Loại máy hiện trên bộ lọc. "X-quang" gộp hai mã DICOM: `CR` và `DX`. */
export type MachineType = 'XRAY' | 'CT' | 'MRI' | 'US'

export const MACHINE_TYPES: { value: MachineType; label: string; modalities: Modality[] }[] = [
  { value: 'XRAY', label: 'X-quang', modalities: ['CR', 'DX'] },
  { value: 'CT', label: 'CT', modalities: ['CT'] },
  { value: 'MRI', label: 'MRI', modalities: ['MR'] },
  { value: 'US', label: 'Siêu âm', modalities: ['US'] },
]

/** Các mã modality của một loại máy; chưa chọn loại thì rỗng, tức là không lọc. */
export function modalitiesOf(type: MachineType | ''): Modality[] {
  return MACHINE_TYPES.find(t => t.value === type)?.modalities ?? []
}

/** Máy thuộc loại đang chọn; chưa chọn loại thì chưa có máy nào để chọn. */
export function devicesOfType(devices: Device[], type: MachineType | ''): Device[] {
  const modalities = modalitiesOf(type)
  return devices.filter(d => modalities.includes(d.modality))
}

export interface StudyFilters {
  machineType: MachineType | ''
  /** Chỉ có giá trị khi đã chọn loại máy; đổi loại máy thì về rỗng. */
  deviceId: string
  patientClass: PatientClass | ''
  serviceItemId: string
  bodyPart: string
}

/**
 * Bộ lọc máy chụp / ca chụp mặc định (không lọc gì). Bộ lọc trạng thái không nằm ở đây mà đi theo tab
 * worklist đang chọn (`WORKLIST_TABS` trong `shared/lib/status.ts`), nên "Xóa bộ lọc" không đổi tab.
 */
export const DEFAULT_STUDY_FILTERS: StudyFilters = {
  machineType: '',
  deviceId: '',
  patientClass: '',
  serviceItemId: '',
  bodyPart: '',
}

/** Số ô lọc đang bật trên `StudyFilterBar` (không tính trạng thái — trạng thái đi theo tab). */
export function activeFilterCount(f: StudyFilters): number {
  return [f.machineType, f.deviceId, f.patientClass, f.serviceItemId, f.bodyPart].filter(Boolean).length
}

/** Tên khoa sở hữu máy chụp (khoa gốc của cây khoa → nhóm → máy); chưa tải xong danh mục thì rỗng. */
export function imagingDepartmentName(departments: Department[], devices: Device[]): string {
  const ownsDevice = (id: number): boolean =>
    devices.some(d => d.departmentId === id) || departments.some(d => d.parentId === id && ownsDevice(d.id))
  return departments.find(d => d.parentId === null && ownsDevice(d.id))?.name ?? ''
}
