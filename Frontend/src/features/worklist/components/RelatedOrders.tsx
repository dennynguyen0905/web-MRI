import { useMemo } from 'react'
import { formatTimeShort } from '@/shared/lib/format'
import type { WorklistRow } from '@/shared/lib/types'
import { StatusChip } from '@/shared/ui/StatusChip'
import { EmptyState, cx } from '@/shared/ui/controls'
import { Pin, Settings } from '@/shared/ui/Icon'
import { groupByVisit } from '../lib/groupByVisit'

const HEADERS = [
  { label: 'Mã phiếu', w: '110px' },
  { label: 'Mã LSVV', w: '100px' },
  { label: 'Mã BN', w: '100px' },
  { label: 'Họ tên', w: '190px' },
  { label: 'Trạng thái', w: '130px' },
  { label: 'Máy chụp', w: '150px' },
  { label: 'TG chỉ định', w: '130px' },
  { label: 'TG chụp', w: '130px' },
]

/**
 * Bảng các ca chụp khác của cùng bệnh nhân (IN-08), gom theo đợt khám (mã LSVV).
 * Bảng ngang 960px không dùng được trên điện thoại nên ẩn dưới `md` (xem `PatientPanel` thay thế).
 */
export function RelatedOrders({ rows, selectedId, onSelect, loading }: {
  rows: WorklistRow[]
  selectedId: number | null
  onSelect: (row: WorklistRow) => void
  loading: boolean
}) {
  const sorted = useMemo(() => groupByVisit(rows), [rows])
  const selectedVisit = rows.find(r => r.study.id === selectedId)?.order.visitCode ?? null

  return (
    <div className="hidden h-[150px] shrink-0 flex-col overflow-hidden border-t border-line bg-white md:flex">
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[960px] border-collapse text-[12px] desktop:text-[13px]">
          <thead className="sticky top-0 z-10">
            <tr className="bg-[#e7eefb]">
              <th className="w-[46px] border-b border-brand-100 px-1.5 py-0 text-left">
                <div className="flex h-[28px] items-center gap-0.5 text-brand-700">
                  <Settings size={12} />
                  <Pin size={12} />
                </div>
              </th>
              {HEADERS.map(h => (
                <th
                  key={h.label}
                  style={{ width: h.w }}
                  className="border-b border-brand-100 px-2 py-0 text-left text-[11.5px] font-semibold text-[#1e3a6b] desktop:text-[12px]"
                >
                  <div className="flex h-[28px] items-center">{h.label}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r, i) => (
              <tr
                key={r.study.id}
                onClick={() => onSelect(r)}
                className={cx(
                  'cursor-pointer border-b border-line-soft transition-colors',
                  // Đổi sang đợt khám khác thì kẻ đậm một đường để nhìn ra ranh giới giữa các đợt.
                  i > 0 && r.order.visitCode !== sorted[i - 1].order.visitCode && 'border-t-2 border-t-brand-100',
                  r.study.id === selectedId ? 'bg-[#e8f0fe]' : 'hover:bg-[#f6f9ff]',
                )}
              >
                <td className="px-2 py-1.5 text-[11px] tabular-nums text-ink-4">{i + 1}</td>
                <td className="px-2 py-1.5 tabular-nums">{r.order.orderCode}</td>
                <td
                  className={cx(
                    'px-2 py-1.5 tabular-nums',
                    r.order.visitCode && r.order.visitCode === selectedVisit ? 'font-semibold text-brand-700' : 'text-ink-3',
                  )}
                  title={r.order.visitCode && r.order.visitCode === selectedVisit ? 'Cùng đợt khám với ca đang chọn' : undefined}
                  data-testid="related-visit-code"
                >
                  {r.order.visitCode ?? '—'}
                </td>
                <td className="px-2 py-1.5 tabular-nums">{r.patient.patientCode}</td>
                <td className="px-2 py-1.5 font-semibold text-ink">{r.patient.fullName}</td>
                <td className="px-2 py-1.5"><StatusChip status={r.study.status} /></td>
                <td className="px-2 py-1.5 text-ink-3">{r.device?.name ?? '—'}</td>
                <td className="px-2 py-1.5 tabular-nums text-ink-3">{formatTimeShort(r.order.orderedAt)}</td>
                <td className="px-2 py-1.5 tabular-nums text-ink-3">{formatTimeShort(r.study.completedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {rows.length === 0 && !loading && (
          <EmptyState compact title="Chưa chọn ca chụp" hint="Các ca chụp của cùng bệnh nhân sẽ hiển thị tại đây" />
        )}
      </div>
    </div>
  )
}
