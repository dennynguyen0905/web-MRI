import { api } from '@/shared/api/client'
import type { ClinicalSnapshotDto, ReportDto, StudyDto, WorklistRowDto } from '@/shared/api/dto'
import { ApiError } from '@/shared/api/http'
import type { PrintSource } from '../lib/sheet'

/** Năm phần in được, khớp 5 tab lâm sàng + báo cáo kết quả của RIS. */
export type PrintSection = 'OVERVIEW' | 'LABS' | 'FUNCTIONAL' | 'DRUGS' | 'SURGERY'

export const PRINT_SECTIONS: { key: PrintSection; label: string; hasRealData: boolean; note?: string }[] = [
  { key: 'OVERVIEW', label: 'Kết quả tổng quan khám', hasRealData: true, note: 'Dữ liệu giả từ clinical_snapshot' },
  { key: 'LABS', label: 'Kết quả xét nghiệm', hasRealData: true, note: 'Dữ liệu giả từ clinical_snapshot' },
  { key: 'FUNCTIONAL', label: 'Kết quả chẩn đoán hình ảnh', hasRealData: true, note: 'Dữ liệu thật của RIS, chỉ in khi báo cáo đã duyệt' },
  { key: 'DRUGS', label: 'Đơn thuốc/vật tư trong phiếu khám', hasRealData: true, note: 'Dữ liệu giả từ clinical_snapshot' },
  { key: 'SURGERY', label: 'Dữ liệu phẫu thuật thủ thuật', hasRealData: true, note: 'Dữ liệu giả từ clinical_snapshot' },
]

/** `GET` mà 404 với đúng mã này nghĩa là "chưa có dữ liệu"; mọi lỗi khác (403, 500…) phải báo, không in như thể trống. */
async function getOrNull<T>(path: string, notFoundCode: string): Promise<T | null> {
  try {
    return await api.request<T>({ method: 'GET', path })
  } catch (err) {
    if (err instanceof ApiError && err.status === 404 && err.code === notFoundCode) return null
    throw err
  }
}

/** Cột giờ trong database là UTC; chuỗi không kèm múi giờ (máy chủ chưa trả `ordered_at_utc`) hiểu theo đó. */
const asUtc = (iso: string) => (/(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`)

/**
 * Lấy dữ liệu **mới nhất** từ máy chủ cho một lần in. Chỉ gọi phần cần dùng: báo cáo khi có FUNCTIONAL, dữ liệu lâm
 * sàng khi có một trong bốn phần còn lại.
 */
export async function fetchPrintSource(
  studyId: number,
  sections: PrintSection[],
  printedBy: string,
): Promise<PrintSource> {
  const row = await api.request<WorklistRowDto>({ method: 'GET', path: `/studies/${studyId}` })
  // Backend thật trả phẳng các trường của ca chụp, mock lồng trong `study` (giống `toWorklistRow`).
  const study = row.study ?? (row as unknown as StudyDto)
  const [report, snapshot] = await Promise.all([
    sections.includes('FUNCTIONAL')
      ? getOrNull<ReportDto>(`/studies/${studyId}/reports/current`, 'REPORT_NOT_FOUND')
      : null,
    sections.some(s => s !== 'FUNCTIONAL')
      ? getOrNull<ClinicalSnapshotDto>(`/imaging-orders/${row.order.id}/clinical-snapshot`, 'CLINICAL_SNAPSHOT_NOT_FOUND')
      : null,
  ])
  return {
    patient: row.patient,
    order: { ...row.order, ordered_at_utc: row.order.ordered_at_utc ?? asUtc(row.order.ordered_at) },
    accession_number: study.accession_number,
    department_name: row.department?.name ?? null,
    service_name: row.service_item.name,
    device_name: row.device?.name ?? null,
    report: report && { ...report, created_by_name: report.created_by?.full_name ?? null },
    snapshot: snapshot?.payload ?? null,
    printed_by: printedBy,
    printed_at_utc: new Date().toISOString(),
  }
}

/**
 * `GET /patients/{id}/print-documents` — mỗi lần gọi trả **một** PDF cho **một** phần,
 * đúng yêu cầu "mỗi thông tin là 1 tờ/file riêng". Backend ghi `audit_log` action `PRINT`
 * kèm `patient_id` cho từng lần gọi (`doc/09` mục 2.2). Phần FUNCTIONAL khi báo cáo chưa duyệt: 422
 * `PRINT_REPORT_NOT_APPROVED`.
 */
export async function downloadPrintDocument(
  patientId: number,
  studyId: number,
  section: PrintSection,
): Promise<{ blob: Blob; filename: string }> {
  return api.requestBlob({
    method: 'GET',
    path: `/patients/${patientId}/print-documents`,
    query: { study_id: studyId, section },
  })
}

/**
 * Khi người dùng in bằng hộp thoại của trình duyệt (không tải PDF từ máy chủ), dữ liệu vẫn
 * rời khỏi hệ thống nên vẫn phải ghi `audit_log`. Endpoint này chỉ ghi log, không trả file, và từ chối
 * (422 `PRINT_REPORT_NOT_APPROVED`) khi có FUNCTIONAL mà báo cáo chưa duyệt.
 */
export async function logPrintEvent(
  patientId: number,
  studyId: number,
  sections: PrintSection[],
): Promise<void> {
  await api.request<void>({
    method: 'POST',
    path: `/patients/${patientId}/print-events`,
    body: { study_id: studyId, sections },
  })
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
