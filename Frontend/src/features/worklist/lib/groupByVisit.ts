import type { WorklistRow } from '@/shared/lib/types'

const time = (iso: string | null) => (iso ? Date.parse(iso) || 0 : 0)

/**
 * Gom các ca của cùng bệnh nhân theo đợt khám (mã LSVV): đợt có chỉ định mới nhất lên trước, trong đợt
 * ca mới nhất lên trước; ca chưa gắn LSVV xếp cuối. Chỉ sắp xếp ở frontend — `visit_code` là một chuỗi
 * nằm trên từng chỉ định, chưa có bảng "đợt khám" riêng (xem doc/02-erd.md mục 9).
 */
export function groupByVisit(rows: WorklistRow[]): WorklistRow[] {
  const latest = new Map<string, number>()
  for (const r of rows) {
    const v = r.order.visitCode
    if (v) latest.set(v, Math.max(latest.get(v) ?? 0, time(r.order.orderedAt)))
  }
  return [...rows].sort((a, b) => {
    const va = a.order.visitCode, vb = b.order.visitCode
    if (va !== vb) {
      if (!va) return 1
      if (!vb) return -1
      const d = (latest.get(vb) ?? 0) - (latest.get(va) ?? 0)
      return d !== 0 ? d : va.localeCompare(vb)
    }
    return time(b.order.orderedAt) - time(a.order.orderedAt)
  })
}
