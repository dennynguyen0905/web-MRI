import { useAsync } from '@/shared/hooks/useAsync'
import type { IdentityConflict, Page } from '@/shared/lib/types'
import { fetchConflicts, type ConflictFilters } from '../api/conflictsApi'

/**
 * Component chỉ dùng hook trong file này, không gọi thẳng tầng api (`doc/15` mục 7).
 *
 * `reloadKey` để riêng, không nhét vào `filters`: `filters` được so sánh bằng JSON rồi gửi
 * nguyên lên API, thêm một số đếm vào đó là gửi kèm một tham số lọc không có trong contract
 * (xem ghi chú ở `useWorklist`).
 */
export function useConflicts(filters: ConflictFilters, reloadKey: number) {
  return useAsync<Page<IdentityConflict>>(
    signal => fetchConflicts(filters, signal),
    [JSON.stringify(filters)],
    { reloadKey },
  )
}
