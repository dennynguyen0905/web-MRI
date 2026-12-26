import { useAsync } from '@/shared/hooks/useAsync'
import type { IdentityConflict, Page } from '@/shared/lib/types'
import { fetchConflicts, type ConflictFilters } from '../api/conflictsApi'

/**
 * Component đọc danh sách lệch qua hook này (`doc/15` mục 7).
 *
 * `reloadKey` để riêng, không nhét vào `filters`: `filters` (so sánh bằng JSON) làm `deps`, đổi nó
 * thì `data` về `null`; còn đổi `reloadKey` thì giữ nguyên dữ liệu đang hiện trong lúc tải lại
 * (xem `useAsync`).
 */
export function useConflicts(filters: ConflictFilters, reloadKey: number) {
  return useAsync<Page<IdentityConflict>>(
    signal => fetchConflicts(filters, signal),
    [JSON.stringify(filters)],
    { reloadKey },
  )
}
