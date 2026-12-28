import { type ReactNode, useState } from 'react'
import { dash, formatAge, formatDob, formatTimeShort, genderLabel } from '@/shared/lib/format'
import type { WorklistRow } from '@/shared/lib/types'
import { StatusChip } from '@/shared/ui/StatusChip'
import { EmptyState, cx } from '@/shared/ui/controls'
import { Sort } from '@/shared/ui/Icon'

export type ColumnKey =
  | 'index' | 'status' | 'patientCode' | 'patientInfo' | 'fullName' | 'dob' | 'age' | 'gender'
  | 'service' | 'orderingDoctor' | 'bodyPart' | 'conclusion' | 'scannedAt' | 'startedAt' | 'completedAt'
  | 'orderCode' | 'groupCode' | 'groupName' | 'recordCode' | 'specimenCode' | 'archiveCode'

export interface Column {
  key: ColumnKey
  label: string
  width?: string
  /**
   * Bề rộng khi bảng dùng bố cục gọn (`compactWidths`, tab "Chờ chụp / Chờ đọc": phần lớn ca chưa có kết
   * luận); không đặt thì dùng `width`.
   */
  compactWidth?: string
  align?: 'left' | 'center'
  /** Khóa sắp xếp gửi lên API (`sort=<field>,<asc|desc>`); không có thì cột không sắp xếp được. */
  sortField?: string
  filterKey?: 'patientCode' | 'fullName' | 'orderCode' | 'visitCode'
  render: (row: WorklistRow, index: number) => ReactNode
}

/** Các cột tùy chọn, bật/tắt qua `useOptionalColumns().toggle` (chưa có giao diện chọn cột nên đang theo `defaultOn`). */
export const OPTIONAL_COLUMNS: { key: ColumnKey; label: string; defaultOn: boolean }[] = [
  { key: 'orderingDoctor', label: 'Bác sĩ chỉ định', defaultOn: true },
  { key: 'service', label: 'Chỉ định', defaultOn: true },
  { key: 'bodyPart', label: 'Bộ phận chụp', defaultOn: true },
  { key: 'conclusion', label: 'Kết luận', defaultOn: true },
  { key: 'groupCode', label: 'Mã đoàn khám', defaultOn: false },
  { key: 'groupName', label: 'Tên đoàn khám', defaultOn: false },
  { key: 'recordCode', label: 'Mã hồ sơ', defaultOn: false },
  { key: 'specimenCode', label: 'Mã bệnh phẩm', defaultOn: false },
  { key: 'archiveCode', label: 'Mã lưu trữ', defaultOn: false },
  { key: 'startedAt', label: 'Bắt đầu', defaultOn: false },
  { key: 'completedAt', label: 'Kết thúc', defaultOn: false },
]

/* ----------------------------------------------------------- Định nghĩa cột */

const cellMuted = 'text-ink-3'

/** Cột hẹp thì xuống dòng giữa ngày và giờ, không ngắt giữa ngày ("29-10-" / "2026"). */
function DateAndTime({ value }: { value: string }) {
  const [date, time] = value.split(' ')
  return (
    <div>
      <span className="whitespace-nowrap">{date}</span>
      {time && <> <span className="whitespace-nowrap">{time}</span></>}
    </div>
  )
}

export const COLUMNS: Record<ColumnKey, Column> = {
  index: {
    key: 'index', label: 'STT', width: '36px', align: 'center',
    render: (_r, i) => <span className="tabular-nums text-ink-4">{i + 1}</span>,
  },
  status: {
    key: 'status', label: 'Trạng thái', width: '128px', sortField: 'status',
    render: r => (
      <div className="leading-tight">
        <StatusChip status={r.study.status} icon={false} />
        <div className="mt-0.5 text-[10.5px] text-ink-4">{r.device?.name ?? '—'}</div>
      </div>
    ),
  },
  patientCode: {
    key: 'patientCode', label: 'Mã bệnh nhân', width: '108px', sortField: 'patient_code', filterKey: 'patientCode',
    render: r => <span className="tabular-nums">{r.patient.patientCode}</span>,
  },
  patientInfo: {
    key: 'patientInfo', label: 'Thông tin bệnh nhân', width: '196px', sortField: 'full_name', filterKey: 'fullName',
    render: r => (
      <div className="leading-tight">
        <div className="font-semibold text-ink">{r.patient.fullName}</div>
        <div className="mt-0.5 text-[10.5px] tabular-nums text-ink-4">
          {r.patient.patientCode} · {genderLabel(r.patient.gender).charAt(0)} ·{' '}
          {formatDob(r.patient.dateOfBirth, r.patient.dobPrecision)}
        </div>
      </div>
    ),
  },
  fullName: {
    key: 'fullName', label: 'Họ tên', width: '168px', sortField: 'full_name', filterKey: 'fullName',
    render: r => <span className="font-semibold text-ink">{r.patient.fullName}</span>,
  },
  dob: {
    key: 'dob', label: 'Ngày sinh', width: '88px',
    render: r => <span className="tabular-nums">{formatDob(r.patient.dateOfBirth, r.patient.dobPrecision)}</span>,
  },
  age: {
    key: 'age', label: 'Tuổi', width: '52px', align: 'center',
    render: r => (
      <span
        className="tabular-nums"
        title={r.patient.ageApproximate ? 'Tuổi xấp xỉ vì ngày sinh chỉ có năm hoặc tháng' : undefined}
      >
        {formatAge(r.patient)}
      </span>
    ),
  },
  gender: {
    key: 'gender', label: 'Giới tính', width: '64px',
    render: r => genderLabel(r.patient.gender),
  },
  service: {
    // Hai cột chữ dài (Chỉ định, Kết luận) chia nhau chỗ trống theo tỉ lệ. Trước đây Chỉ định không có `width` nên
    // lấy hết chỗ trống, còn Kết luận bị cắt chữ.
    key: 'service', label: 'Chỉ định', width: '20%', compactWidth: '28%',
    // `min-w`: khi mở khung thông tin bệnh nhân cột này từng bị bóp còn "Chụp X-…".
    render: r => <span className="line-clamp-2 min-w-[180px] text-ink-2">{r.service.name}</span>,
  },
  orderingDoctor: {
    key: 'orderingDoctor', label: 'Bác sĩ chỉ định', width: '176px',
    render: r => (
      <div className="leading-tight">
        <div className="font-medium text-ink-2">{r.order.orderingDoctorName}</div>
        <div className="mt-0.5 text-[10.5px] text-ink-4">{r.department?.name ?? '—'}</div>
      </div>
    ),
  },
  bodyPart: {
    key: 'bodyPart', label: 'Bộ phận chụp', width: '112px',
    render: r => <span className={cellMuted}>{r.service.bodyPart}</span>,
  },
  conclusion: {
    key: 'conclusion', label: 'Kết luận', width: '26%', compactWidth: '12%',
    render: r => (
      <span
        className={cx(cellMuted, 'line-clamp-2', r.reportSummary?.conclusion && 'min-w-[180px]')}
        title={r.reportSummary?.conclusion ?? undefined}
      >
        {dash(r.reportSummary?.conclusion)}
      </span>
    ),
  },
  scannedAt: {
    key: 'scannedAt', label: 'Thời gian chụp', width: '124px', sortField: 'scheduled_at',
    render: r => (
      <div className="leading-tight tabular-nums">
        <DateAndTime value={formatTimeShort(r.study.scheduledAt)} />
        <div className="mt-0.5 text-[10.5px] text-ink-4">{r.service.modality} · {r.service.code}</div>
      </div>
    ),
  },
  startedAt: {
    key: 'startedAt', label: 'Bắt đầu', width: '118px',
    render: r => <span className="tabular-nums">{formatTimeShort(r.study.startedAt)}</span>,
  },
  completedAt: {
    key: 'completedAt', label: 'Kết thúc', width: '118px', sortField: 'completed_at',
    render: r => <span className="tabular-nums">{formatTimeShort(r.study.completedAt)}</span>,
  },
  orderCode: {
    key: 'orderCode', label: 'Mã phiếu', width: '110px', sortField: 'order_code', filterKey: 'orderCode',
    render: r => <span className="tabular-nums">{r.order.orderCode}</span>,
  },
  groupCode: { key: 'groupCode', label: 'Mã đoàn khám', width: '104px', render: () => <span className={cellMuted}>—</span> },
  groupName: { key: 'groupName', label: 'Tên đoàn khám', width: '120px', render: () => <span className={cellMuted}>—</span> },
  recordCode: { key: 'recordCode', label: 'Mã hồ sơ', width: '112px', render: r => <span className="tabular-nums">{r.study.accessionNumber}</span> },
  specimenCode: { key: 'specimenCode', label: 'Mã bệnh phẩm', width: '104px', render: () => <span className={cellMuted}>—</span> },
  archiveCode: { key: 'archiveCode', label: 'Mã lưu trữ', width: '96px', render: () => <span className={cellMuted}>—</span> },
}

/* --------------------------------------------------------------------- Bảng */

export interface ColumnFilters {
  patientCode: string
  fullName: string
  orderCode: string
  visitCode: string
}

interface Props {
  rows: WorklistRow[]
  loading: boolean
  columns: ColumnKey[]
  selectedId: number | null
  onSelect: (row: WorklistRow) => void
  onOpen?: (row: WorklistRow) => void
  visibleOptional: Set<ColumnKey>
  sort: string
  onSort: (field: string) => void
  /** Dùng `compactWidth` của các cột (tab "Chờ chụp / Chờ đọc"). */
  compactWidths?: boolean
}

export function WorklistTable({
  rows, loading, columns, selectedId, onSelect, onOpen,
  visibleOptional, sort, onSort, compactWidths = false,
}: Props) {
  const cols = columns
    .filter(k => !OPTIONAL_COLUMNS.some(o => o.key === k) || visibleOptional.has(k))
    .map(k => COLUMNS[k])

  const [sortField] = sort.split(',')

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* < md (điện thoại): mỗi ca một thẻ — bảng 920px+ không đọc được trên màn hình hẹp. */}
      <div className="min-h-0 flex-1 overflow-auto md:hidden">
        <ul className="divide-y divide-[#cbd5e1]" aria-label="Danh sách ca chụp">
          {rows.map(row => {
            const selected = row.study.id === selectedId
            return (
              <li key={row.study.id}>
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelect(row)}
                  className={cx(
                    'relative flex w-full flex-col gap-1.5 px-3 py-2.5 text-left text-[13px] transition-colors active:bg-[#e8f0fe]',
                    selected ? 'bg-[#e8f0fe]' : 'bg-white',
                  )}
                >
                  {selected && <span className="absolute inset-y-0 left-0 w-[3px] bg-brand-600" />}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">{COLUMNS.patientInfo.render(row, 0)}</div>
                    <div className="shrink-0">{COLUMNS.status.render(row, 0)}</div>
                  </div>
                  <div className="text-ink-2">{row.service.name}</div>
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11.5px] text-ink-3">
                    <span className="tabular-nums">{formatTimeShort(row.study.scheduledAt)}</span>
                    <span className="truncate">{row.order.orderingDoctorName}</span>
                  </div>
                </button>
              </li>
            )
          })}
        </ul>
        {rows.length === 0 && !loading && (
          <EmptyState
            title="Không có ca chụp nào"
            hint="Thay đổi khoảng thời gian hoặc bộ lọc để xem dữ liệu"
          />
        )}
        {rows.length === 0 && loading && (
          <div className="flex flex-1 items-center justify-center py-10 text-[12px] text-ink-4">Đang tải…</div>
        )}
      </div>

      <div className="hidden min-h-0 flex-1 overflow-auto md:block">
        <table className="w-full min-w-[920px] border-collapse text-[12px] desktop:text-[13px]">
          <thead className="sticky top-0 z-20">
            <tr className="bg-[#e7eefb]">
              {cols.map(c => (
                <th
                  key={c.key}
                  style={{ width: (compactWidths && c.compactWidth) || c.width }}
                  className={cx(
                    'border-b border-brand-100 px-2 py-0 text-[11.5px] font-semibold text-[#1e3a6b] desktop:text-[12px]',
                    c.align === 'center' ? 'text-center' : 'text-left',
                  )}
                >
                  <button
                    disabled={!c.sortField}
                    onClick={() => c.sortField && onSort(c.sortField)}
                    className={cx(
                      'flex h-[30px] w-full items-center gap-1 desktop:h-[34px]',
                      c.align === 'center' && 'justify-center',
                      c.sortField && 'cursor-pointer hover:text-brand-700',
                    )}
                  >
                    {c.label}
                    {c.sortField && (
                      <Sort
                        size={11}
                        className={cx(
                          'shrink-0 transition-colors',
                          sortField === c.sortField ? 'text-brand-600' : 'text-[#9fb4d8]',
                        )}
                      />
                    )}
                  </button>
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {rows.map((row, i) => {
              const selected = row.study.id === selectedId
              return (
                <tr
                  key={row.study.id}
                  // Hàng đang chọn trước đây chỉ khác màu nền (lỗi A11Y-03).
                  aria-selected={selected}
                  onClick={() => onSelect(row)}
                  onDoubleClick={() => onOpen?.(row)}
                  className={cx(
                    'cursor-pointer border-b border-[#cbd5e1] transition-colors',
                    selected ? 'bg-[#e8f0fe]' : 'hover:bg-[#f6f9ff]',
                  )}
                >
                  {cols.map((c, col) => (
                    <td
                      key={c.key}
                      className={cx('relative px-2 py-1.5 align-top desktop:py-2', c.align === 'center' && 'text-center')}
                    >
                      {/* Vạch đánh dấu hàng đang chọn nằm ngay trong ô đầu, không tốn một cột trống riêng. */}
                      {selected && col === 0 && <span className="absolute inset-y-0 left-0 w-[3px] bg-brand-600" />}
                      {c.render(row, i)}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>

        {rows.length === 0 && !loading && (
          <EmptyState
            title="Không có ca chụp nào"
            hint="Thay đổi khoảng thời gian hoặc bộ lọc để xem dữ liệu"
          />
        )}
        {rows.length === 0 && loading && (
          <div className="flex flex-1 items-center justify-center py-10 text-[12px] text-ink-4">Đang tải…</div>
        )}
      </div>
    </div>
  )
}

export function useOptionalColumns() {
  const [visible, setVisible] = useState<Set<ColumnKey>>(
    () => new Set(OPTIONAL_COLUMNS.filter(c => c.defaultOn).map(c => c.key)),
  )
  const toggle = (k: ColumnKey) =>
    setVisible(prev => {
      const next = new Set(prev)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })
  return { visible, toggle }
}
