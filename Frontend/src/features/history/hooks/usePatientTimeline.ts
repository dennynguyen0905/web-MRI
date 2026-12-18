import { useAsync } from '@/shared/hooks/useAsync'
import { fetchPatientTimeline } from '../api/historyApi'

/** Tải timeline của một bệnh nhân; không gọi API khi `enabled = false` hoặc chưa biết `patientId`. */
export function usePatientTimeline(patientId: number | null, enabled: boolean) {
  return useAsync(
    signal => fetchPatientTimeline(patientId!, signal),
    [patientId],
    { enabled: enabled && patientId != null },
  )
}
