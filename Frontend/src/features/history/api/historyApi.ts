import { api } from '@/shared/api/client'
import type { PatientTimelineDto } from '@/shared/api/dto'
import { toPatientTimeline } from '@/shared/api/mappers'
import type { PatientTimeline } from '@/shared/lib/types'

/**
 * `GET /patients/{id}/timeline` (IN-27): mọi lần khám của một bệnh nhân, mới nhất trước. Chỉ đọc; backend ghi
 * `audit_log` `READ`. 404 `PATIENT_NOT_FOUND` khi không có bệnh nhân. CLINICIAN xem chỉ định của bác sĩ khác thì
 * `clinical = null` và `clinicalRestricted = true` (D34) — đó là dữ liệu bình thường, không phải lỗi.
 */
export async function fetchPatientTimeline(patientId: number, signal?: AbortSignal): Promise<PatientTimeline> {
  const dto = await api.request<PatientTimelineDto>({
    method: 'GET',
    path: `/patients/${patientId}/timeline`,
    signal,
  })
  return toPatientTimeline(dto)
}
