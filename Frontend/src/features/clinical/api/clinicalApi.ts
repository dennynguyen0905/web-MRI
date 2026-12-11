import { api } from '@/shared/api/client'
import type {
  ClinicalSnapshotDto, ClinicalSnapshotVersionDto, ClinicalSnapshotVersionSummaryDto,
} from '@/shared/api/dto'
import {
  buildUpdateBody, parsePayload, toClinicalSnapshot,
  type ClinicalEdit, type ClinicalSnapshot, type SnapshotSource,
} from '../lib/snapshotEdit'

export type { ClinicalSnapshot } from '../lib/snapshotEdit'

/** Một dòng lịch sử phiên bản (không kèm nội dung). */
export interface SnapshotVersionSummary {
  versionNo: number
  source: SnapshotSource
  editedAt: string
  editedBy: string | null
  changeNote: string | null
  current: boolean
}

/** Một phiên bản cụ thể kèm nội dung đã parse. */
export interface SnapshotVersionDetail extends SnapshotVersionSummary {
  orderId: number
  content: ReturnType<typeof parsePayload>
}

const toSummary = (d: ClinicalSnapshotVersionSummaryDto): SnapshotVersionSummary => ({
  versionNo: d.version_no,
  source: d.source,
  editedAt: d.edited_at,
  editedBy: d.edited_by,
  changeNote: d.change_note,
  current: d.current,
})

/** `GET /imaging-orders/{id}/clinical-snapshot`. */
export async function fetchClinicalSnapshot(orderId: number, signal?: AbortSignal): Promise<ClinicalSnapshot> {
  const dto = await api.request<ClinicalSnapshotDto>({
    method: 'GET',
    path: `/imaging-orders/${orderId}/clinical-snapshot`,
    signal,
  })
  return toClinicalSnapshot(dto)
}

/**
 * `PUT /imaging-orders/{id}/clinical-snapshot`: ghi một phiên bản mới. `base` là bản người dùng đang xem
 * (`versionNo = 0` nếu chỉ định chưa có dữ liệu → tạo mới); `patch` là phần vừa sửa, các phần còn lại giữ nguyên.
 * Lỗi 409 `CLINICAL_SNAPSHOT_VERSION_CONFLICT` nghĩa là có người sửa trước — gọi lại `fetchClinicalSnapshot`.
 */
export async function saveClinicalSnapshot(
  orderId: number,
  base: ClinicalSnapshot,
  patch: Partial<ClinicalEdit>,
  changeNote?: string | null,
): Promise<ClinicalSnapshot> {
  const dto = await api.request<ClinicalSnapshotDto>({
    method: 'PUT',
    path: `/imaging-orders/${orderId}/clinical-snapshot`,
    body: buildUpdateBody(base, patch, changeNote),
  })
  return toClinicalSnapshot(dto)
}

/** `GET /imaging-orders/{id}/clinical-snapshot/versions`, mới nhất trước. */
export async function fetchSnapshotVersions(orderId: number, signal?: AbortSignal): Promise<SnapshotVersionSummary[]> {
  const dtos = await api.request<ClinicalSnapshotVersionSummaryDto[]>({
    method: 'GET',
    path: `/imaging-orders/${orderId}/clinical-snapshot/versions`,
    signal,
  })
  return dtos.map(toSummary)
}

/** `GET /imaging-orders/{id}/clinical-snapshot/versions/{versionNo}`. */
export async function fetchSnapshotVersion(
  orderId: number,
  versionNo: number,
  signal?: AbortSignal,
): Promise<SnapshotVersionDetail> {
  const dto = await api.request<ClinicalSnapshotVersionDto>({
    method: 'GET',
    path: `/imaging-orders/${orderId}/clinical-snapshot/versions/${versionNo}`,
    signal,
  })
  return { ...toSummary(dto), orderId: dto.order_id, content: parsePayload(dto.payload) }
}
