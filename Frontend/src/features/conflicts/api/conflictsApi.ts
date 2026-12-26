/**
 * Tầng API của màn "Danh sách lệch dữ liệu" (`conflict.resolve`).
 *
 * Bám `doc/api/openapi.yaml`: `GET /identity-conflicts`, `GET /identity-conflicts/{id}`,
 * `POST /identity-conflicts/{id}/resolution`. Quy tắc nghiệp vụ ở
 * `doc/04-his-ris-reconciliation.md` mục 2 — Frontend **không** tự áp giá trị nào, chỉ gửi lựa
 * chọn lên backend (`service/impl/IdentityConflictServiceImpl`) rồi hiển thị kết quả.
 */
import { api } from '@/shared/api/client'
import type { ConflictQueryDto, ConflictResolutionRequestDto, IdentityConflictDto, PageDto } from '@/shared/api/dto'
import { toIdentityConflict, toPage } from '@/shared/api/mappers'
import type { ConflictResolution, ConflictSource, IdentityConflict, Page } from '@/shared/lib/types'

/** Bộ lọc ở dạng kiểu miền; đổi sang query snake_case ngay dưới đây. */
export interface ConflictFilters {
  /** Rỗng = mọi trạng thái xử lý. */
  resolution: ConflictResolution | ''
  source: ConflictSource | ''
  fieldName: string
  page: number
  pageSize: number
  /** Theo openapi: `detected_at,asc|desc`; rỗng = backend tự xếp `detected_at` tăng dần. Trường khác backend không nhận. */
  sort: string
}

export const DEFAULT_CONFLICT_FILTERS: ConflictFilters = {
  resolution: 'PENDING',
  source: '',
  fieldName: '',
  page: 1,
  pageSize: 20,
  sort: '',
}

export function toConflictQuery(f: ConflictFilters): ConflictQueryDto {
  return {
    resolution: f.resolution || undefined,
    source: f.source || undefined,
    field_name: f.fieldName.trim() || undefined,
    page: f.page,
    page_size: f.pageSize,
    sort: f.sort || undefined,
  }
}

/** `GET /identity-conflicts` (openapi `listIdentityConflicts`). */
export async function fetchConflicts(
  filters: ConflictFilters,
  signal?: AbortSignal,
): Promise<Page<IdentityConflict>> {
  const dto = await api.request<PageDto<IdentityConflictDto>>({
    method: 'GET',
    path: '/identity-conflicts',
    query: toConflictQuery(filters) as Record<string, never>,
    signal,
  })
  return toPage(dto, toIdentityConflict)
}

/** `GET /identity-conflicts/{id}` (openapi `getIdentityConflict`). */
export async function fetchConflict(id: number, signal?: AbortSignal): Promise<IdentityConflict> {
  const dto = await api.request<IdentityConflictDto>({
    method: 'GET',
    path: `/identity-conflicts/${id}`,
    signal,
  })
  return toIdentityConflict(dto)
}

/**
 * `POST /identity-conflicts/{id}/resolution` (openapi `resolveIdentityConflict`).
 *
 * `TAKE_HIS` và `MANUAL_EDIT` **đổi dữ liệu `patient`** và ghi `audit_log` kèm
 * `before_value`/`after_value` — không phải một nút đánh dấu cho gọn danh sách.
 */
export async function resolveConflict(
  id: number,
  body: ConflictResolutionRequestDto,
  signal?: AbortSignal,
): Promise<IdentityConflict> {
  const dto = await api.request<IdentityConflictDto>({
    method: 'POST',
    path: `/identity-conflicts/${id}/resolution`,
    body,
    signal,
  })
  return toIdentityConflict(dto)
}
