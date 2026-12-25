import { formatDateTime } from '@/shared/lib/format'
import type { IdentityConflict } from '@/shared/lib/types'
import { Button, EmptyState, Tag, cx } from '@/shared/ui/controls'
import { Check, Warning } from '@/shared/ui/Icon'
import {
  RESOLUTION_META, SOURCE_LABELS, conflictFieldLabel, conflictValueLabel,
} from '../lib/conflictFields'

/**
 * Bảng "Danh sách lệch dữ liệu" (`doc/04-his-ris-reconciliation.md` mục 8).
 *
 * `ris_value`/`his_value` là **dữ liệu bệnh nhân** — openapi ghi rõ "bảo vệ như bảng `patient`",
 * nên bảng này chỉ mở được sau khi đăng nhập và chỉ cho vai trò có `conflict.resolve`.
 * Không hiện họ tên bệnh nhân ở cột riêng: dòng lệch chỉ mang `patient_id`, muốn biết hồ sơ thì
 * mở hộp thoại xử lý (một lần gọi `GET /patients/{id}`, ghi đúng một dòng audit).
 */
export function ConflictTable({ rows, loading, canResolve, onOpen }: {
  rows: IdentityConflict[]
  loading: boolean
  canResolve: boolean
  onOpen: (conflict: IdentityConflict) => void
}) {
  if (loading && rows.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-[12px] text-ink-4">
        Đang tải danh sách lệch dữ liệu…
      </div>
    )
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Check size={16} />}
        title="Không có bản ghi lệch dữ liệu nào"
        hint="Mỗi lần phát hiện lệch giữa HIS và RIS, hệ thống ghi một dòng vào đây (doc/04 mục 4). Thử bỏ bộ lọc trạng thái xử lý để xem cả các bản đã xử lý."
      />
    )
  }

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-[640px] border-collapse text-[12px]">
        <thead className="sticky top-0 z-10 bg-line-soft">
          <tr className="text-left text-[11px] font-semibold uppercase tracking-wide text-ink-3">
            <Th className="w-[136px]">Phát hiện lúc</Th>
            <Th className="w-[120px]">Nguồn</Th>
            <Th className="w-[120px]">Trường lệch</Th>
            <Th>Giá trị trong RIS</Th>
            <Th>Giá trị bên HIS</Th>
            <Th className="w-[128px]">Liên quan</Th>
            <Th className="w-[132px]">Xử lý</Th>
            <Th className="w-[92px]" />
          </tr>
        </thead>
        <tbody>
          {rows.map(c => {
            const meta = RESOLUTION_META[c.resolution]
            const pending = c.resolution === 'PENDING'
            return (
              <tr key={c.id} className="border-b border-line transition-colors hover:bg-brand-50/40">
                <Td className="whitespace-nowrap tabular-nums text-ink-2">{formatDateTime(c.detectedAt)}</Td>
                <Td className="text-ink-2">{SOURCE_LABELS[c.source]}</Td>
                <Td className="font-medium text-ink">{conflictFieldLabel(c.fieldName)}</Td>
                <Td className="text-ink">{conflictValueLabel(c.fieldName, c.risValue)}</Td>
                <Td className={cx(pending && 'font-medium text-[#b45309]')}>
                  {conflictValueLabel(c.fieldName, c.hisValue)}
                </Td>
                <Td className="whitespace-nowrap text-[11px] text-ink-4">
                  {c.patientId == null ? 'Chưa khớp bệnh nhân' : `Bệnh nhân #${c.patientId}`}
                  {c.orderId != null && <><br />{`Chỉ định #${c.orderId}`}</>}
                </Td>
                <Td>
                  <Tag tone={meta.tone}>{meta.label}</Tag>
                  {c.resolvedBy && (
                    <div className="mt-0.5 text-[10.5px] leading-tight text-ink-4">
                      {c.resolvedBy.fullName}
                      {c.resolvedAt && <><br />{formatDateTime(c.resolvedAt)}</>}
                    </div>
                  )}
                </Td>
                <Td>
                  <Button
                    variant={pending ? 'primary' : 'ghost'}
                    icon={pending ? <Warning size={12} /> : undefined}
                    disabled={pending && !canResolve}
                    title={pending && !canResolve ? 'Cần vai trò: Admin, KTV' : undefined}
                    onClick={() => onOpen(c)}
                  >
                    {pending ? 'Xử lý' : 'Xem'}
                  </Button>
                </Td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Th({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <th className={cx('border-b border-line px-2.5 py-2 font-semibold', className)}>{children}</th>
}

function Td({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <td className={cx('px-2.5 py-2 align-top', className)}>{children}</td>
}
