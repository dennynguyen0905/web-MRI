import { useCallback, useEffect, useState } from 'react'
import { fetchNeuroViewHealth, getNeuroViewBaseUrl, isNeuroViewBlockedByHttps, type NeuroViewStatusResponse } from '@/features/studies/api/neuroviewApi'
import { isMockMode } from '@/shared/api/client'
import { formatDateTime, formatThousands } from '@/shared/lib/format'
import { STATUS_META, STATUS_ORDER } from '@/shared/lib/status'
import { useSystemConfig } from '@/shared/lib/systemConfig'
import type {
  AdminDevice, AdminRoomOverview, AdminUser, AuditLogEntry, IdentityConflictItem,
  StatusCounts, WorklistRow,
} from '@/shared/lib/types'
import { StatusGlyph } from '@/shared/ui/StatusChip'
import { Button, Tag, cx } from '@/shared/ui/controls'
import { Check, Clock, Grid, Lock, Monitor, Refresh, Sync, User, Warning } from '@/shared/ui/Icon'

export type AdminSectionKey =
  | 'dashboard'
  | 'users'
  | 'catalogs'
  | 'operations'
  | 'conflicts'
  | 'audit'
  | 'settings'

interface Props {
  counts: StatusCounts | null
  allStudies: WorklistRow[]
  users: AdminUser[]
  devices: AdminDevice[]
  rooms: AdminRoomOverview[]
  pendingConflicts: IdentityConflictItem[]
  recentAudit: AuditLogEntry[]
  onNavigate: (section: AdminSectionKey, subTab?: string) => void
}

const MODALITY_LABELS: Record<string, string> = {
  MR: 'MRI',
  CT: 'CT',
  CR: 'X-quang (CR)',
  DX: 'X-quang số (DX)',
  US: 'Siêu âm (US)',
}

export function AdminDashboardSection({
  counts,
  allStudies,
  users,
  devices,
  rooms,
  pendingConflicts,
  recentAudit,
  onNavigate,
}: Props) {
  const { config } = useSystemConfig()
  const [aiStatus, setAiStatus] = useState<NeuroViewStatusResponse | null>(null)
  const [aiError, setAiError] = useState<string | null>(null)
  const [aiLoading, setAiLoading] = useState(false)

  const checkAi = useCallback(async () => {
    setAiLoading(true)
    setAiError(null)
    try {
      const res = await fetchNeuroViewHealth()
      setAiStatus(res)
    } catch (err) {
      setAiStatus(null)
      setAiError(err instanceof Error ? err.message : 'Không kết nối được dịch vụ NeuroView AI.')
    } finally {
      setAiLoading(false)
    }
  }, [])

  useEffect(() => {
    void checkAi()
  }, [checkAi, config.neuroviewBaseUrl])

  const totalStudies = counts?.total ?? allStudies.length
  const approvedCount = counts?.byStatus.APPROVED ?? allStudies.filter(r => r.study.status === 'APPROVED').length
  const readingCount = counts?.byStatus.READING ?? allStudies.filter(r => r.study.status === 'READING').length
  const approvingCount = counts?.byStatus.APPROVING ?? allStudies.filter(r => r.study.status === 'APPROVING').length
  const softLockCount = readingCount + approvingCount
  const completionPct = totalStudies > 0 ? Math.round((approvedCount / totalStudies) * 100) : 0

  const allBeds = rooms.flatMap(r => r.beds)
  const activeBeds = allBeds.filter(b => b.isActive)
  const occupiedBeds = activeBeds.filter(b => b.isOccupied)
  const fullRoomsCount = rooms.filter(r => r.isActive && r.isFull).length
  const occupancyPct = activeBeds.length > 0 ? Math.round((occupiedBeds.length / activeBeds.length) * 100) : 0

  const activeUsersCount = users.filter(u => u.isActive).length
  const lockedUsersCount = users.length - activeUsersCount
  const activeDevicesCount = devices.filter(d => d.isActive).length
  const maintenanceDevicesCount = devices.length - activeDevicesCount

  const modalityCounts = allStudies.reduce<Record<string, number>>((acc, row) => {
    const mod = row.service.modality
    acc[mod] = (acc[mod] ?? 0) + 1
    return acc
  }, {})

  return (
    <div className="space-y-4">
      {/* Row 1: 4 Executive KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => onNavigate('operations')}
          className="card group p-3.5 text-left transition-colors hover:border-brand-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-4">Tổng ca toàn viện</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-50 text-brand-600">
              <Grid size={14} />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-[22px] font-bold leading-none text-ink">{formatThousands(totalStudies)}</span>
            <Tag tone="green">{completionPct}% đã duyệt</Tag>
          </div>
          <div className="mt-2 text-[11px] text-ink-4">
            Đã duyệt: <strong className="text-ink-2">{approvedCount}</strong> · Chưa đọc:{' '}
            <strong className="text-ink-2">{counts?.byStatus.UNREAD ?? 0}</strong> · Chờ chụp:{' '}
            <strong className="text-ink-2">{counts?.byStatus.SCHEDULED ?? 0}</strong>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('operations', 'locks')}
          className="card group p-3.5 text-left transition-colors hover:border-brand-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-4">Khóa mềm đang giữ</span>
            <span className={cx(
              'flex h-7 w-7 items-center justify-center rounded-md',
              softLockCount > 0 ? 'bg-[#fdf4e3] text-[#b45309]' : 'bg-[#e6f5ef] text-[#057a55]',
            )}>
              <Lock size={14} />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-[22px] font-bold leading-none text-ink">{softLockCount}</span>
            <Tag tone={readingCount > 0 ? 'amber' : 'gray'}>
              {readingCount} đang đọc · {approvingCount} đang duyệt
            </Tag>
          </div>
          <div className="mt-2 text-[11px] text-ink-4">
            Ngưỡng cảnh báo SLA: <strong className="text-ink-2">{config.softLockWarnMinutes} phút</strong> · Bấm để giải phóng khóa T4
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('conflicts')}
          className="card group p-3.5 text-left transition-colors hover:border-brand-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-4">Xung đột HIS – RIS</span>
            <span className={cx(
              'flex h-7 w-7 items-center justify-center rounded-md',
              pendingConflicts.length > 0 ? 'bg-[#fdecec] text-[#c81e1e]' : 'bg-[#e6f5ef] text-[#057a55]',
            )}>
              <Sync size={14} />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-[22px] font-bold leading-none text-ink">{pendingConflicts.length}</span>
            <Tag tone={pendingConflicts.length > 0 ? 'red' : 'green'}>
              {pendingConflicts.length > 0 ? 'Chờ đối chiếu' : 'Đã đồng bộ sạch'}
            </Tag>
          </div>
          <div className="mt-2 text-[11px] text-ink-4">
            Lệch định danh hành chính (tên, ngày sinh, giới tính, BHXH)
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('catalogs', 'rooms')}
          className="card group p-3.5 text-left transition-colors hover:border-brand-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-4">Buồng & Giường nội trú</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-50 text-brand-600">
              <User size={14} />
            </span>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-[22px] font-bold leading-none text-ink">
              {occupiedBeds.length}<span className="text-[14px] font-medium text-ink-4">/{activeBeds.length}</span>
            </span>
            <Tag tone={occupancyPct >= 85 ? 'red' : occupancyPct >= 60 ? 'amber' : 'blue'}>
              {occupancyPct}% lấp đầy
            </Tag>
          </div>
          <div className="mt-2 text-[11px] text-ink-4">
            {rooms.filter(r => r.isActive).length} buồng hoạt động · <strong className="text-ink-2">{fullRoomsCount}</strong> buồng đầy
          </div>
        </button>
      </div>

      {/* Row 2: 7-Status Distribution + Modality & Resource Health */}
      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-[13px] font-semibold text-ink">Phân bổ ca chụp theo 7 trạng thái nghiệp vụ</h2>
              <p className="text-[11px] text-ink-4">Luồng chuẩn RIS/PACS từ tiếp nhận chỉ định (SCHEDULED) tới ký duyệt (APPROVED)</p>
            </div>
            <Button variant="ghost" onClick={() => onNavigate('operations')}>Mở điều phối</Button>
          </div>

          <div className="mb-3 flex h-2.5 overflow-hidden rounded-full bg-line-soft">
            {STATUS_ORDER.map(status => {
              const value = counts?.byStatus[status] ?? 0
              if (value === 0 || totalStudies === 0) return null
              const pct = (value / totalStudies) * 100
              return (
                <div
                  key={status}
                  style={{ width: `${pct}%`, backgroundColor: STATUS_META[status].color }}
                  title={`${STATUS_META[status].label}: ${value}`}
                />
              )
            })}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
            {STATUS_ORDER.map(status => {
              const meta = STATUS_META[status]
              const count = counts?.byStatus[status] ?? 0
              return (
                <div key={status} className="rounded-md border border-line bg-[#fafbfc] p-2">
                  <div className="flex items-center gap-1.5">
                    <StatusGlyph status={status} size={13} />
                    <span className="truncate text-[10.5px] font-medium text-ink-3">{meta.label}</span>
                  </div>
                  <div className="mt-1 text-[16px] font-bold text-ink">{count}</div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="card flex flex-col justify-between p-4">
          <div>
            <h2 className="text-[13px] font-semibold text-ink">Hạ tầng Nhân sự & Thiết bị CĐHA</h2>
            <p className="mb-3 text-[11px] text-ink-4">Tổng hợp nhanh tài khoản RBAC, máy chụp và phân bổ Modality</p>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onNavigate('users')}
                className="rounded-md border border-line bg-[#fafbfc] p-2.5 text-left hover:border-brand-300"
              >
                <div className="text-[11px] text-ink-4">Tài khoản nhân sự</div>
                <div className="mt-0.5 text-[16px] font-bold text-ink">
                  {activeUsersCount} <span className="text-[11px] font-normal text-ink-4">hoạt động</span>
                </div>
                <div className="text-[10.5px] text-ink-4">{lockedUsersCount} tài khoản đang khóa</div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('catalogs', 'devices')}
                className="rounded-md border border-line bg-[#fafbfc] p-2.5 text-left hover:border-brand-300"
              >
                <div className="text-[11px] text-ink-4">Máy chụp CĐHA</div>
                <div className="mt-0.5 text-[16px] font-bold text-ink">
                  {activeDevicesCount} <span className="text-[11px] font-normal text-ink-4">sẵn sàng</span>
                </div>
                <div className={cx('text-[10.5px]', maintenanceDevicesCount > 0 ? 'text-[#b45309]' : 'text-ink-4')}>
                  {maintenanceDevicesCount} máy đang bảo trì
                </div>
              </button>
            </div>

            <div className="mt-3 space-y-1.5">
              {Object.entries(modalityCounts).sort((a, b) => b[1] - a[1]).map(([mod, cnt]) => {
                const pct = totalStudies > 0 ? Math.round((cnt / totalStudies) * 100) : 0
                return (
                  <div key={mod} className="flex items-center gap-2 text-[11.5px]">
                    <span className="w-28 shrink-0 text-ink-3">{MODALITY_LABELS[mod] ?? mod}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-line-soft">
                      <div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-12 text-right font-mono text-[11px] text-ink-2">{cnt} ({pct}%)</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Live NeuroView AI Infrastructure + Recent Security Audit Log */}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-50 text-brand-600">
                <Monitor size={15} />
              </span>
              <div>
                <h2 className="text-[13px] font-semibold text-ink">Sức khỏe Hệ thống & Cụm AI NeuroView</h2>
                <div className="text-[11px] text-ink-4">Endpoint: <code className="font-mono text-ink-2">{isNeuroViewBlockedByHttps() ? 'qua backend RIS' : getNeuroViewBaseUrl()}</code></div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="ghost" icon={<Refresh size={12} />} onClick={() => void checkAi()} disabled={aiLoading}>
                {aiLoading ? 'Đang kiểm tra…' : 'Kiểm tra lại'}
              </Button>
              <Button variant="outline" onClick={() => onNavigate('settings')}>Cấu hình</Button>
            </div>
          </div>

          <div className="space-y-2 text-[12px]">
            <div className="flex items-center justify-between rounded-md border border-line bg-[#fafbfc] px-3 py-2">
              <span className="text-ink-3">Chế độ API RIS</span>
              <Tag tone={isMockMode ? 'amber' : 'green'}>
                {isMockMode ? 'MOCK SERVER (Trình duyệt)' : 'LIVE BACKEND (Spring Boot)'}
              </Tag>
            </div>

            <div className="flex items-center justify-between rounded-md border border-line bg-[#fafbfc] px-3 py-2">
              <span className="text-ink-3">Trạng thái dịch vụ NeuroView (:8899)</span>
              {aiStatus ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#057a55]">
                  <Check size={13} /> ONLINE — {aiStatus.sanSang ? 'Mô hình AI sẵn sàng' : 'Chưa sẵn sàng'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#c81e1e]">
                  <Warning size={13} /> OFFLINE
                </span>
              )}
            </div>

            {aiStatus && (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-md border border-line bg-white px-3 py-2">
                  <div className="text-[10.5px] uppercase text-ink-4">Phần cứng suy luận AI</div>
                  <div className="mt-0.5 font-semibold text-ink">
                    {aiStatus.thietBi === 'cuda' ? 'CUDA GPU' : 'CPU'}
                  </div>
                  <div className="truncate text-[11px] text-ink-3" title={aiStatus.tenThietBi}>
                    {aiStatus.tenThietBi || 'Không rõ thiết bị'}
                  </div>
                </div>
                <div className="rounded-md border border-line bg-white px-3 py-2">
                  <div className="text-[10.5px] uppercase text-ink-4">Bộ nhớ VRAM / Tiến trình</div>
                  <div className="mt-0.5 font-semibold text-ink">
                    {aiStatus.vramGb != null ? `${aiStatus.vramGb} GB VRAM` : '—'}
                  </div>
                  <div className="truncate text-[11px] text-ink-3">
                    {aiStatus.dangChay ? `Đang chạy: ${aiStatus.dangChay}` : 'Đang rảnh — Sẵn sàng chạy SegResNet 3D'}
                  </div>
                </div>
              </div>
            )}

            {aiError && (
              <div className="rounded-md border border-[#f7cfcf] bg-[#fdf2f2] px-3 py-2 text-[11.5px] text-[#9b1c1c]">
                {aiError}
              </div>
            )}
          </div>
        </div>

        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-50 text-brand-600">
                <Clock size={14} />
              </span>
              <div>
                <h2 className="text-[13px] font-semibold text-ink">Nhật ký Kiểm toán Bảo mật Gần nhất</h2>
                <div className="text-[11px] text-ink-4">Truy vết bất biến theo chuẩn an toàn dữ liệu y tế (IN-15)</div>
              </div>
            </div>
            <Button variant="ghost" onClick={() => onNavigate('audit')}>Xem tất cả</Button>
          </div>

          <div className="divide-y divide-line">
            {recentAudit.slice(0, 6).map(entry => {
              const tone = entry.action === 'LOGIN_FAILED' || entry.action === 'ACCESS_DENIED'
                ? 'red'
                : entry.action === 'STATUS_CHANGE'
                  ? 'blue'
                  : entry.action === 'CREATE'
                    ? 'green'
                    : 'gray'
              return (
                <div key={entry.id} className="flex items-center justify-between gap-2 py-2 text-[11.5px]">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Tag tone={tone}>{entry.action}</Tag>
                      <span className="font-semibold text-ink">{entry.actorUsername}</span>
                      <span className="text-ink-4">→ {entry.entityType}{entry.entityId != null ? ` #${entry.entityId}` : ''}</span>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10.5px] text-ink-4">{formatDateTime(entry.occurredAt)}</span>
                </div>
              )
            })}
            {recentAudit.length === 0 && (
              <div className="py-6 text-center text-[11.5px] text-ink-4">Chưa có dòng nhật ký nào.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
