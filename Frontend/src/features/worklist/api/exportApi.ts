import { api } from '@/shared/api/client'

/**
 * `GET /patients/export` — tải danh sách bệnh nhân dạng CSV (UTF-8 kèm BOM).
 */
export async function downloadPatientsCsv(
  params?: { q?: string; patientCode?: string; fullName?: string; sort?: string },
  signal?: AbortSignal,
): Promise<{ blob: Blob; filename: string }> {
  return api.requestBlob({
    method: 'GET',
    path: '/patients/export',
    query: {
      q: params?.q?.trim() || undefined,
      patient_code: params?.patientCode?.trim() || undefined,
      full_name: params?.fullName?.trim() || undefined,
      sort: params?.sort || undefined,
    },
    signal,
  })
}

/**
 * `POST /patients/export-events` — ghi nhận một lần xuất hoặc in danh sách từ trình duyệt (IN-25).
 */
export async function logListExportEvent(payload: {
  target: 'PATIENTS' | 'STUDIES'
  mode: 'EXPORT' | 'PRINT'
  rowCount: number
  patientId?: number | null
}): Promise<void> {
  await api.request<void>({
    method: 'POST',
    path: '/patients/export-events',
    body: {
      target: payload.target,
      mode: payload.mode,
      row_count: payload.rowCount,
      patient_id: payload.patientId ?? null,
    },
  })
}

