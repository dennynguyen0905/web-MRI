import type { Department, Device, Modality, PatientClass, StudyStatus } from '@/shared/lib/types'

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
  statuses: StudyStatus[]
  patientClass: PatientClass | ''
  serviceItemId: string
  bodyPart: string
}

/**
 * `statuses: []` nghĩa là "chưa chọn trạng thái nào" — tương đương không lọc theo trạng thái
 * (xem `worklistApi.ts`: mảng rỗng không gửi tham số `status`), nhưng khác với
 * `[...DONE_STATUSES]` ở chỗ các checkbox trong `TopStatusFilterBar` hiển thị **chưa tick**
 * thay vì tick hết. Dùng `[]` ở đây để nút "Xóa bộ lọc" (resetAll) trả UI về trạng thái rỗng
 * thật sự, không bị hiểu nhầm thành "đã chọn tất cả" (lỗi báo cáo 2026-12-08).
 */
export const DEFAULT_STUDY_FILTERS: StudyFilters = {
  machineType: '',
  deviceId: '',
  statuses: [],
  patientClass: '',
  serviceItemId: '',
  bodyPart: '',
}

/** Số ô lọc đang bật trên `StudyFilterBar` (không tính bộ lọc trạng thái, vốn nằm ở hàng tab). */
export function activeFilterCount(f: StudyFilters): number {
  return [f.machineType, f.deviceId, f.patientClass, f.serviceItemId, f.bodyPart].filter(Boolean).length
}

/** Tên khoa sở hữu máy chụp (khoa gốc của cây khoa → nhóm → máy); chưa tải xong danh mục thì rỗng. */
export function imagingDepartmentName(departments: Department[], devices: Device[]): string {
  const ownsDevice = (id: number): boolean =>
    devices.some(d => d.departmentId === id) || departments.some(d => d.parentId === id && ownsDevice(d.id))
  return departments.find(d => d.parentId === null && ownsDevice(d.id))?.name ?? ''
}
