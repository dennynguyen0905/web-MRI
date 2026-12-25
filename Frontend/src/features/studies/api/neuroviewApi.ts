/**
 * Client gọi dịch vụ NeuroView cục bộ (mặc định http://127.0.0.1:8899)
 * để duyệt thư mục ảnh MRI trên máy local, khảo sát 4 chuỗi xung và nạp vào hồ sơ bệnh nhân RIS.
 */

import { api } from '@/shared/api/client'
import type { NeuroViewStatusDto } from '@/shared/api/dto'
import { getSystemConfig, resolveUrlForActiveHost } from '@/shared/lib/systemConfig'

export function getNeuroViewBaseUrl(): string {
  const configured = typeof window !== 'undefined' ? getSystemConfig().neuroviewBaseUrl : ''
  const base = configured || import.meta.env.VITE_OHIF_BASE_URL || 'http://127.0.0.1:8899'
  return resolveUrlForActiveHost(base)
}

export interface LocalFolderItem {
  ten: string
  duong_dan: string
}

export interface LocalFolderShortcut {
  nhan: string
  duong_dan: string
}

export interface BrowseLocalFoldersResponse {
  hien_tai: string
  cha: string
  thu_muc_con: LocalFolderItem[]
  goi_y: LocalFolderShortcut[]
  so_tep_nii?: number
  so_tep_dcm?: number
  loi?: string
}

export interface SurveyedSequence {
  ten_viet: string
  thu_muc: string
  duong_dan: string
  mo_ta: string
  so_anh: number
  day_mm: number
  axial: boolean
}

export interface SurveyCaseFolderResponse {
  tho: string
  thu_muc?: string
  chon?: Partial<Record<'t1n' | 't1c' | 't2w' | 't2f', SurveyedSequence>>
  thieu?: string[]
  tat_ca?: { thu_muc: string; so_anh: number }[]
  loi?: string
}

export interface StartRisIngestInput {
  tho: string
  accessionNumber: string
  studyId: number
  patientCode: string
  patientName: string
  studyDescription: string
}

export interface StartRisIngestResponse {
  ma: string
  tenCa: string
}

export interface RisIngestResult {
  xong: true
  ten_ca: string
  study_instance_uid: string
  patient_id: string
  patient_name: string
  accession_number: string
  so_chuoi: number
  so_anh: number
  giay: number
  viewer_url: string
}

export interface PollRisIngestResponse {
  tenCa: string
  buoc: string
  tyLe: number
  loiNhan: string
  xong: boolean
  loi: string | null
  ketQua: RisIngestResult | null
  giay?: number
}

export interface NeuroViewStatusResponse {
  sanSang: boolean
  dangChay: string | null
  thietBi?: 'cuda' | 'cpu'
  tenThietBi?: string
  vramGb?: number
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { loi?: string }
  if (!res.ok) {
    throw new Error(data?.loi || `Máy chủ NeuroView trả về lỗi ${res.status}`)
  }
  return data
}

function wrapNetworkError(err: unknown): Error {
  if (err instanceof Error && err.message && !err.message.includes('Failed to fetch')) {
    return err
  }
  return new Error(
    `Không kết nối được máy chủ NeuroView tại ${getNeuroViewBaseUrl()}. Hãy đảm bảo dịch vụ đang chạy trên cổng 8899.`,
  )
}

export async function fetchNeuroViewStatus(): Promise<NeuroViewStatusResponse> {
  try {
    const res = await fetch(`${getNeuroViewBaseUrl()}/api/ai-san-sang`)
    return await parseJson<NeuroViewStatusResponse>(res)
  } catch (err) {
    throw wrapNetworkError(err)
  }
}

/**
 * Trang mở bằng `https` thì trình duyệt chặn mọi lời gọi `http` tới máy khác (mixed content), dù NeuroView đang chạy.
 * Địa chỉ loopback là ngoại lệ được trình duyệt cho phép.
 */
export function isNeuroViewBlockedByHttps(baseUrl = getNeuroViewBaseUrl(), pageProtocol = window.location.protocol): boolean {
  if (pageProtocol !== 'https:' || !baseUrl.startsWith('http://')) return false
  return !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(baseUrl)
}

/**
 * Tình trạng NeuroView cho trang quản trị (chỉ ADMIN). Khi trình duyệt không gọi thẳng được thì hỏi qua backend RIS:
 * NeuroView không có đăng nhập nên không được mở ra Internet, backend chỉ chuyển lại tình trạng.
 */
export async function fetchNeuroViewHealth(): Promise<NeuroViewStatusResponse> {
  if (!isNeuroViewBlockedByHttps()) return fetchNeuroViewStatus()
  const d = await api.request<NeuroViewStatusDto>({ method: 'GET', path: '/admin/neuroview/status' })
  return {
    sanSang: d.ready,
    dangChay: d.running_job ?? null,
    thietBi: d.device === 'cuda' ? 'cuda' : 'cpu',
    tenThietBi: d.device_name ?? undefined,
    vramGb: d.vram_gb ?? undefined,
  }
}

export async function browseLocalFolders(path = ''): Promise<BrowseLocalFoldersResponse> {
  try {
    const res = await fetch(
      `${getNeuroViewBaseUrl()}/api/ai/duyet-thu-muc?path=${encodeURIComponent(path)}`,
    )
    return await parseJson<BrowseLocalFoldersResponse>(res)
  } catch (err) {
    throw wrapNetworkError(err)
  }
}

export async function surveyLocalCaseFolder(tho: string): Promise<SurveyCaseFolderResponse> {
  try {
    const res = await fetch(`${getNeuroViewBaseUrl()}/api/ai/chon-thu-muc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tho }),
    })
    return await parseJson<SurveyCaseFolderResponse>(res)
  } catch (err) {
    throw wrapNetworkError(err)
  }
}

export async function startRisCaseIngest(input: StartRisIngestInput): Promise<StartRisIngestResponse> {
  try {
    const res = await fetch(`${getNeuroViewBaseUrl()}/api/ris/nap-ca`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tho: input.tho,
        accession_number: input.accessionNumber,
        study_id: input.studyId,
        patient_code: input.patientCode,
        patient_name: input.patientName,
        study_description: input.studyDescription,
      }),
    })
    return await parseJson<StartRisIngestResponse>(res)
  } catch (err) {
    throw wrapNetworkError(err)
  }
}

export async function pollRisCaseIngest(ma: string): Promise<PollRisIngestResponse> {
  try {
    const res = await fetch(`${getNeuroViewBaseUrl()}/api/ris/nap-ca/${encodeURIComponent(ma)}`)
    return await parseJson<PollRisIngestResponse>(res)
  } catch (err) {
    throw wrapNetworkError(err)
  }
}
