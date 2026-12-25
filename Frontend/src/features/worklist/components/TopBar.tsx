import { useNavigate } from 'react-router-dom'
import { ROLE_META, can, deniedReason, isAdminUser } from '@/shared/lib/auth'
import { useSystemConfig } from '@/shared/lib/systemConfig'
import type { AppUser, TimeField } from '@/shared/lib/types'
import { Button, IconButton, Input, Popover, cx, usePopover } from '@/shared/ui/controls'
import {
  ChevronDown, Download, Grid, Lock, Plus, Printer, Refresh, Settings, User, UserPlus, Warning, X,
} from '@/shared/ui/Icon'

/**
 * Các nút khoảng thời gian nhanh (Hôm nay / Hôm qua / −3 / −7 / Tất cả) **đã bỏ** theo yêu cầu
 * (Task 4). Việc lọc theo thời gian vẫn còn, nhưng chỉ qua hai ô chọn ngày bên dưới —
 * đúng hợp đồng API: `GET /studies` chỉ nhận `date_from`/`date_to`, không có tham số
 * khoảng thời gian dựng sẵn, nên **không có gì phải gỡ ở backend**.
 */
export interface TopBarState {
  patientCode: string
  patientName: string
  visitCode: string
  dateFrom: string
  dateTo: string
  timeField: TimeField
}

interface Props {
  /** Tên khoa, hiện chính giữa hàng trên cùng của trang. */
  departmentName: string
  state: TopBarState
  onChange: (next: Partial<TopBarState>) => void
  onReset: () => void
  onReload: () => void
  onAddPatient: () => void
  onOpenConflicts: () => void
  onExportAll?: () => void
  onPrintAll?: () => void
  user: AppUser
  onLogout: () => void
}

export function TopBar({
  departmentName, state, onChange, onReset, onReload, onAddPatient, onOpenConflicts, onExportAll, onPrintAll, user, onLogout,
}: Props) {
  const navigate = useNavigate()
  const config = usePopover()
  const account = usePopover()
  const isAdmin = isAdminUser(user)

  return (
    <header className="shrink-0 space-y-1.5 border-b border-line bg-white px-3 py-2">
      {/*
        Hàng 1: logo góc trái — tên khoa chính giữa — tài khoản góc phải. Hai cột bên rộng bằng nhau (`1fr`) nên
        tên khoa luôn ở đúng giữa trang. Màn hình nhỏ không đủ chỗ thì tên khoa đứng riêng một hàng trên cùng.
      */}
      <div className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1.5 lg:grid-cols-[1fr_auto_1fr]">
        {/* Thương hiệu */}
        <div data-testid="brand" className="flex shrink-0 items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
            <Plus size={17} strokeWidth={2.4} />
          </div>
          <div className="leading-tight">
            <div className="text-[13px] font-bold tracking-tight text-ink">VR-RIS PACS</div>
            <div className="text-[9px] font-medium uppercase tracking-wider text-ink-4">RIS tích hợp PACS</div>
          </div>
        </div>

        <h1 className="order-first col-span-2 min-h-5 text-center text-[14px] font-bold uppercase tracking-wide text-[#1e3a6b] lg:order-none lg:col-span-1 lg:text-[16px]">
          {departmentName}
        </h1>

        <div className="flex shrink-0 items-center gap-1.5 justify-self-end">
          {isAdmin && (
            <Button
              variant="outline"
              icon={<Grid size={13} />}
              onClick={() => navigate('/admin')}
              title="Chuyển về Trung tâm Quản trị Hệ thống (/admin)"
            >
              <span className="max-sm:hidden">Quản trị hệ thống</span>
            </Button>
          )}

        <div className="relative">
          <button
            onClick={account.toggle}
            className="focus-ring flex h-9 items-center gap-1.5 rounded-md border border-line px-1.5 pr-2 transition-colors hover:bg-line-soft lg:h-7"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-[10px] font-bold text-white">
              {user.fullName.slice(0, 1)}
            </span>
            <span className="max-w-[130px] truncate text-[12px] font-medium text-ink-2 max-sm:hidden">{user.username}</span>
            <ChevronDown size={12} className="text-ink-4" />
          </button>

          <Popover open={account.open} onClose={account.close} className="w-[216px] p-2.5">
            <div className="mb-2 flex items-center gap-2 border-b border-line pb-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[12px] font-bold text-white">
                {user.fullName.slice(0, 1)}
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-[12px] font-semibold text-ink">{user.fullName}</span>
                <span className="block truncate text-[10.5px] text-ink-4">{user.email || user.username}</span>
              </span>
            </div>

            <div className="mb-2 section-label">Vai trò</div>
            <div className="mb-2.5 space-y-1">
              {user.roles.map(r => (
                <div key={r} className="flex items-center gap-1.5 text-[11.5px] text-ink-2">
                  <User size={11} className="text-brand-500" />
                  {ROLE_META[r].label}
                </div>
              ))}
            </div>

            <Button variant="ghost" block icon={<Lock size={12} />} onClick={onLogout}>Đăng xuất</Button>
          </Popover>
        </div>
        </div>
      </div>

      {/* Hàng 2: ô tìm kiếm nhanh, khoảng ngày và các nút */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <div className="flex w-full items-center gap-1.5 lg:w-auto lg:shrink-0">
          <div className="min-w-0 flex-1 lg:w-[108px] lg:flex-none desktop:w-[118px]">
            <Input
              placeholder="Mã bệnh nhân"
              value={state.patientCode}
              onChange={e => onChange({ patientCode: e.target.value })}
            />
          </div>
          <div className="min-w-0 flex-[1.3] lg:w-[136px] lg:flex-none desktop:w-[148px]">
            <Input
              placeholder="Họ tên bệnh nhân"
              value={state.patientName}
              onChange={e => onChange({ patientName: e.target.value })}
            />
          </div>
          <div className="min-w-0 flex-1 lg:w-[88px] lg:flex-none desktop:w-[96px]">
            <Input
              placeholder="Mã LSVV"
              value={state.visitCode}
              onChange={e => onChange({ visitCode: e.target.value })}
            />
          </div>
        </div>

        {/* Khoảng ngày — `date_from` / `date_to` của GET /studies */}
        <div className="flex w-full flex-wrap items-center gap-1.5 lg:w-auto lg:shrink-0 lg:flex-nowrap">
          <input
            type="date"
            aria-label="Từ ngày"
            value={state.dateFrom}
            onChange={e => onChange({ dateFrom: e.target.value })}
            className="focus-ring h-9 min-w-[8.5rem] flex-1 rounded-md border border-line bg-white px-2 text-[12px] text-ink sm:flex-none lg:h-7"
          />
          <span className="text-ink-4">—</span>
          <input
            type="date"
            aria-label="Đến ngày"
            value={state.dateTo}
            onChange={e => onChange({ dateTo: e.target.value })}
            className="focus-ring h-9 min-w-[8.5rem] flex-1 rounded-md border border-line bg-white px-2 text-[12px] text-ink sm:flex-none lg:h-7"
          />
          <IconButton title="Xóa bộ lọc" onClick={onReset}><X size={14} /></IconButton>
          <IconButton title="Tải lại" onClick={onReload}><Refresh size={14} /></IconButton>
          <IconButton
            title={can(user, 'patient.create') ? 'Thêm bệnh nhân' : deniedReason('patient.create')}
            disabled={!can(user, 'patient.create')}
            onClick={onAddPatient}
            className={!can(user, 'patient.create') ? 'cursor-not-allowed opacity-40' : undefined}
          >
            <UserPlus size={14} />
          </IconButton>
          {/*
            Lối vào màn "Danh sách lệch dữ liệu" (doc/04 mục 8). Vẫn dựng khi thiếu quyền nhưng khóa
            kèm lý do, giống các nút khác — màn đó tự kiểm quyền lần nữa và backend trả 403.
          */}
          <IconButton
            title={can(user, 'conflict.resolve') ? 'Danh sách lệch dữ liệu HIS ↔ RIS' : deniedReason('conflict.resolve')}
            disabled={!can(user, 'conflict.resolve')}
            onClick={onOpenConflicts}
            className={!can(user, 'conflict.resolve') ? 'cursor-not-allowed opacity-40' : undefined}
          >
            <Warning size={14} />
          </IconButton>
          <div className="relative">
            <IconButton
              title={can(user, 'config.system') ? 'Cấu hình hệ thống & Quản trị' : deniedReason('config.system')}
              disabled={!can(user, 'config.system')}
              onClick={config.toggle}
              className={cx(
                config.open && 'border-brand-300 bg-brand-50 text-brand-600',
                !can(user, 'config.system') && 'cursor-not-allowed opacity-40',
              )}
            >
              <Settings size={14} />
            </IconButton>
            <SystemConfigMenu
              open={config.open}
              onClose={config.close}
              onAddPatient={onAddPatient}
              onExportAll={onExportAll}
              onPrintAll={onPrintAll}
              onOpenAdmin={() => { config.close(); void navigate('/admin') }}
              onOpenSettings={() => { config.close(); void navigate('/admin?section=settings') }}
              user={user}
            />
          </div>
        </div>
      </div>
    </header>
  )
}

/* ------------------------------------------------ Popover Cấu hình hệ thống */

function SystemConfigMenu({
  open, onClose, onAddPatient, onExportAll, onPrintAll, onOpenAdmin, onOpenSettings, user,
}: {
  open: boolean
  onClose: () => void
  onAddPatient: () => void
  onExportAll?: () => void
  onPrintAll?: () => void
  onOpenAdmin: () => void
  onOpenSettings: () => void
  user: AppUser
}) {
  const { config } = useSystemConfig()
  return (
    <Popover open={open} onClose={onClose} className="w-[310px] p-3">
      <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-brand-700">
        <Settings size={13} />
        Cấu hình & Quản trị hệ thống
      </div>

      <div className="space-y-1.5 rounded-md border border-line bg-[#fafbfc] p-2.5 text-[11.5px]">
        <div className="flex items-center justify-between">
          <span className="text-ink-3">Cỡ trang Worklist</span>
          <strong className="text-ink">{config.defaultPageSize} dòng</strong>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-ink-3">Double-click dòng</span>
          <strong className="text-ink">
            {config.doubleClickAction === 'VIEWER' ? 'Mở ảnh NeuroView' : 'Mở báo cáo / lâm sàng'}
          </strong>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-ink-3">Tự động làm mới</span>
          <strong className="text-ink">
            {config.autoRefreshSeconds > 0 ? `Mỗi ${config.autoRefreshSeconds}s` : 'Thủ công'}
          </strong>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-ink-3">Cảnh báo khóa mềm</span>
          <strong className="text-ink">{config.softLockWarnMinutes} phút</strong>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-ink-3">NeuroView AI</span>
          <code className="truncate font-mono text-[10.5px] text-brand-700">{config.neuroviewBaseUrl}</code>
        </div>
      </div>

      <div className="mt-2.5 space-y-1.5 border-t border-line pt-2.5">
        <Button block icon={<Grid size={13} />} onClick={onOpenAdmin}>
          Mở Trung tâm Quản trị (/admin)
        </Button>
        <Button variant="outline" block icon={<Settings size={13} />} onClick={onOpenSettings}>
          Chỉnh sửa Cấu hình Hệ thống
        </Button>
        <Button
          variant="outline" block icon={<Printer size={13} />}
          disabled={!can(user, 'list.print')}
          title={can(user, 'list.print') ? undefined : deniedReason('list.print')}
          onClick={() => { onPrintAll?.(); onClose() }}
        >
          In toàn bộ danh sách
        </Button>
        <Button
          variant="outline" block icon={<UserPlus size={13} />}
          disabled={!can(user, 'patient.create')}
          title={can(user, 'patient.create') ? undefined : deniedReason('patient.create')}
          onClick={() => { onAddPatient(); onClose() }}
        >
          Thêm bệnh nhân
        </Button>
        <Button
          variant="outline" block icon={<Download size={13} />}
          disabled={!can(user, 'list.print')}
          title={can(user, 'list.print') ? undefined : deniedReason('list.print')}
          onClick={() => { onExportAll?.(); onClose() }}
        >
          Tải toàn bộ danh sách
        </Button>
      </div>
    </Popover>
  )
}
