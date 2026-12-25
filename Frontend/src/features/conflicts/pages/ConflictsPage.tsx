import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth, useCurrentUser } from '@/features/auth/hooks/useAuth'
import { can, deniedReason, roleLabel } from '@/shared/lib/auth'
import type { ConflictResolution, ConflictSource, IdentityConflict } from '@/shared/lib/types'
import { useToast } from '@/shared/ui/Toast'
import { Button, EmptyState, IconButton, Select, cx } from '@/shared/ui/controls'
import { ChevronLeft, Lock, Refresh, Warning } from '@/shared/ui/Icon'
import { Pagination } from '@/features/worklist/components/Pagination'
import { ConflictTable } from '../components/ConflictTable'
import { ResolveConflictDialog } from '../components/ResolveConflictDialog'
import { DEFAULT_CONFLICT_FILTERS, type ConflictFilters } from '../api/conflictsApi'
import { CONFLICT_FIELD_LABELS, RESOLUTION_META, conflictFieldLabel } from '../lib/conflictFields'
import { useConflicts } from '../hooks/useConflicts'

/**
 * Màn "Danh sách lệch dữ liệu HIS ↔ RIS" (`doc/04-his-ris-reconciliation.md` mục 8,
 * `doc/06b-ui-permission-spec.md` mục 3 — quyền `conflict.resolve`).
 *
 * Đây là **nơi duy nhất** trong Frontend xử lý lệch dữ liệu. Không nhầm với
 * "Cập nhật chỉ định từ HIS" (`features/studies/components/UpdateFromHisModal.tsx`): modal đó tra
 * cứu chỉ định/bệnh nhân, còn nút đồng bộ ở đó vẫn khóa vì chưa có endpoint đồng bộ HIS
 * (Mock HIS theo HL7 v2 còn `H-03` [HOÃN], `doc/01-scope.md` mục 4).
 */
export function ConflictsPage() {
  const user = useCurrentUser()
  const { signOut } = useAuth()
  const toast = useToast()

  const allowed = can(user, 'conflict.resolve')
  const [filters, setFilters] = useState<ConflictFilters>(DEFAULT_CONFLICT_FILTERS)
  const [reloadKey, setReloadKey] = useState(0)
  const [openId, setOpenId] = useState<number | null>(null)

  const conflicts = useConflicts(filters, reloadKey)
  const rows = conflicts.data?.items ?? []
  const total = conflicts.data?.total ?? 0

  // Lấy thẳng từ trang hiện tại thay vì gọi `GET /identity-conflicts/{id}`: dòng đang mở chắc chắn
  // vừa về trong danh sách, và mỗi lần đọc chi tiết lại ghi thêm một dòng audit READ.
  const selected = rows.find(c => c.id === openId) ?? null

  const patch = (next: Partial<ConflictFilters>) =>
    setFilters(f => ({ ...f, ...next, page: next.page ?? 1 }))

  const onResolved = (updated: IdentityConflict) => {
    toast.success(
      `Đã xử lý lệch dữ liệu #${updated.id}`,
      [
        `${conflictFieldLabel(updated.fieldName)} — ${RESOLUTION_META[updated.resolution].label}`,
        updated.resolution === 'KEEP_RIS'
          ? 'Dữ liệu bệnh nhân không thay đổi.'
          : 'Hồ sơ bệnh nhân đã được cập nhật và ghi audit log.',
      ],
    )
    setReloadKey(k => k + 1)
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-app">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-white px-3 py-2 desktop:h-[52px] desktop:flex-nowrap desktop:py-0">
        <Link
          to="/worklist"
          className="focus-ring inline-flex h-9 items-center gap-1 rounded-md border border-line px-2 text-[12px] text-ink-2 lg:h-7 transition-colors hover:bg-line-soft"
        >
          <ChevronLeft size={13} />
          Worklist
        </Link>

        <div className="min-w-0 leading-tight">
          <div className="truncate text-[13px] font-bold tracking-tight text-ink">
            Danh sách lệch dữ liệu HIS ↔ RIS
          </div>
          <div className="truncate text-[10px] font-medium uppercase tracking-wider text-ink-4">
            Đối chiếu danh tính · identity_conflict
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <span className="hidden text-[11.5px] text-ink-4 desktop:inline">
            {user.fullName} · {roleLabel(user)}
          </span>
          <Button variant="ghost" icon={<Lock size={12} />} onClick={() => void signOut()}>Đăng xuất</Button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden p-2 desktop:p-3">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-white">
          {/* Thanh bộ lọc — đúng các tham số `GET /identity-conflicts` nhận */}
          <div className="flex min-h-[38px] shrink-0 flex-wrap items-center gap-1.5 border-b border-line px-2 py-1.5">
            <div className="w-full sm:w-[160px]">
              <Select
                aria-label="Trạng thái xử lý"
                value={filters.resolution}
                onChange={e => patch({ resolution: e.target.value as ConflictResolution | '' })}
                placeholder="Mọi trạng thái xử lý"
                options={(Object.keys(RESOLUTION_META) as ConflictResolution[])
                  .map(r => ({ value: r, label: RESOLUTION_META[r].label }))}
              />
            </div>
            <div className="w-full sm:w-[160px]">
              <Select
                aria-label="Nguồn phát hiện"
                value={filters.source}
                onChange={e => patch({ source: e.target.value as ConflictSource | '' })}
                placeholder="Mọi nguồn"
                options={[
                  { value: 'HIS', label: 'So với HIS' },
                  { value: 'MANUAL', label: 'Người dùng sửa tay' },
                ]}
              />
            </div>
            <div className="w-full sm:w-[150px]">
              <Select
                aria-label="Trường lệch"
                value={filters.fieldName}
                onChange={e => patch({ fieldName: e.target.value })}
                placeholder="Mọi trường"
                options={Object.entries(CONFLICT_FIELD_LABELS).map(([v, label]) => ({ value: v, label }))}
              />
            </div>
            <div className="w-full sm:w-[150px]">
              <Select
                aria-label="Sắp xếp"
                value={filters.sort}
                onChange={e => patch({ sort: e.target.value })}
                options={[
                  { value: '', label: 'Mới phát hiện trước' },
                  { value: 'detected_at:asc', label: 'Cũ nhất trước' },
                ]}
              />
            </div>

            <IconButton title="Tải lại" onClick={() => setReloadKey(k => k + 1)}>
              <Refresh size={14} />
            </IconButton>

            <span className="ml-auto text-[11.5px] text-ink-4">
              {conflicts.loading ? 'Đang tải…' : `${total} bản ghi`}
            </span>
          </div>

          {!allowed ? (
            <EmptyState
              icon={<Lock size={16} />}
              title="Không đủ quyền xem danh sách lệch dữ liệu"
              hint={`Giá trị RIS/HIS trong màn này là dữ liệu bệnh nhân, chỉ mở cho vai trò xử lý đối chiếu. ${deniedReason('conflict.resolve')}.`}
            />
          ) : conflicts.error ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
              <div className={cx('flex items-start gap-1.5 rounded-md border px-2.5 py-2 text-[11.5px]',
                'border-[#f7cfcf] bg-[#fdf2f2] text-[#c81e1e]')}>
                <Warning size={13} className="mt-px shrink-0" />
                {conflicts.error.isForbidden
                  ? `Backend từ chối: ${conflicts.error.message}`
                  : `Không tải được danh sách. ${conflicts.error.message}`}
              </div>
              <Button variant="ghost" icon={<Refresh size={12} />} onClick={() => setReloadKey(k => k + 1)}>
                Thử lại
              </Button>
            </div>
          ) : (
            <>
              <ConflictTable
                rows={rows}
                loading={conflicts.loading}
                canResolve={allowed}
                onOpen={c => setOpenId(c.id)}
              />
              <Pagination
                page={filters.page}
                pageSize={filters.pageSize}
                total={total}
                unitLabel="bản ghi lệch"
                onPage={p => setFilters(f => ({ ...f, page: p }))}
                onPageSize={n => setFilters(f => ({ ...f, pageSize: n, page: 1 }))}
              />
            </>
          )}
        </div>
      </main>

      <ResolveConflictDialog
        open={selected != null}
        conflict={selected}
        canResolve={allowed}
        onClose={() => setOpenId(null)}
        onResolved={onResolved}
      />
    </div>
  )
}
