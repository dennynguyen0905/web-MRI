import { useState } from 'react'
import { formatThousands } from '@/shared/lib/format'
import type {
  Department, Device, Modality, PatientClass, ServiceItem, StatusCounts, StudyStatus,
} from '@/shared/lib/types'
import { Checkbox, Select, cx } from '@/shared/ui/controls'
import { ChevronDown, ChevronLeft, ChevronRight, Folder, Lock, Settings, X } from '@/shared/ui/Icon'

const MODALITIES: Modality[] = ['CT', 'MR', 'CR', 'DX', 'US']

const SIDEBAR_COLLAPSE_KEY = 'vr-ris.worklist.sidebarCollapsed'

function readSidebarCollapsed(): boolean {
  try { return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1' } catch { return false }
}

function writeSidebarCollapsed(v: boolean) {
  try { localStorage.setItem(SIDEBAR_COLLAPSE_KEY, v ? '1' : '0') } catch { /* ignore */ }
}

export interface SidebarFilters {
  modality: Modality | ''
  deviceIds: number[]
  statuses: StudyStatus[]
  patientClass: PatientClass | ''
  serviceItemId: string
  bodyPart: string
}

/**
 * `statuses: []` nghĩa là "chưa chọn trạng thái nào" — tương đương không lọc theo trạng thái
 * (xem `worklistApi.ts`: mảng rỗng không gửi tham số `status`), nhưng khác với
 * `[...DONE_STATUSES]` ở chỗ các checkbox trong `TopStatusFilterBar` hiển thị **chưa tick**
 * thay vì tick hết. Dùng `[]` ở đây để nút "Xóa bộ lọc" (resetAll) trả UI về trạng thái rỗng
 * thật sự, không bị hiểu nhầm thành "đã chọn tất cả" (lỗi báo cáo 2026-12-08).
 */
export const DEFAULT_SIDEBAR_FILTERS: SidebarFilters = {
  modality: '',
  deviceIds: [],
  statuses: [],
  patientClass: '',
  serviceItemId: '',
  bodyPart: '',
}

interface Props {
  filters: SidebarFilters
  onChange: (next: Partial<SidebarFilters>) => void
  departments: Department[]
  devices: Device[]
  serviceItems: ServiceItem[]
  counts: StatusCounts | null
  visibleCount: number
  /** Dưới `lg` bộ lọc là ngăn kéo trượt từ trái — trạng thái mở do trang Worklist giữ. */
  mobileOpen?: boolean
  onMobileClose?: () => void
}

/**
 * Bộ lọc trái (Danh sách máy + Thông tin ca chụp).
 * Bộ lọc "Trạng thái ca chụp" đã được chuyển lên thanh công cụ phía trên bảng worklist
 * cạnh hai tab "Chờ" và "Đã thực hiện".
 */
export function Sidebar({
  filters, onChange, departments, devices, serviceItems, counts, visibleCount, mobileOpen = false, onMobileClose,
}: Props) {
  const [panelCollapsed, setPanelCollapsed] = useState(readSidebarCollapsed)

  const toggleCollapsed = () => {
    setPanelCollapsed(prev => {
      const next = !prev
      writeSidebarCollapsed(next)
      return next
    })
  }

  return (
    <>
      {/* Lớp nền mờ của ngăn kéo — chỉ có ở màn hình nhỏ. */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[rgba(16,24,40,.45)] lg:hidden"
          onClick={onMobileClose}
          aria-hidden="true"
        />
      )}

      {/* Dạng thu gọn (chỉ desktop). */}
      {panelCollapsed && (
        <aside className="hidden w-12 shrink-0 flex-col items-center border-r border-line bg-white pt-2.5 lg:flex">
          <button
            onClick={toggleCollapsed}
            title="Mở rộng danh sách máy"
            className="focus-ring flex h-7 w-7 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-line-soft hover:text-ink"
          >
            <ChevronRight size={14} />
          </button>
        </aside>
      )}

      <aside
        aria-label="Bộ lọc worklist"
        className={cx(
          'flex shrink-0 flex-col overflow-hidden border-r border-line bg-white',
          // < lg: ngăn kéo cố định bên trái, trượt vào/ra.
          'fixed inset-y-0 left-0 z-40 w-[min(88vw,340px)] transition-transform duration-200',
          mobileOpen ? 'translate-x-0 shadow-[0_0_40px_rgba(16,24,40,.35)]' : '-translate-x-full invisible',
          // >= lg: cột cố định như cũ.
          'lg:visible lg:static lg:z-auto lg:w-[var(--sidebar-w)] lg:translate-x-0 lg:shadow-none',
          panelCollapsed && 'lg:hidden',
        )}
      >
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-line bg-[#e7eefb] px-3 lg:hidden">
          <span className="text-[13px] font-semibold text-[#1e3a6b]">Bộ lọc</span>
          <button
            onClick={onMobileClose}
            aria-label="Đóng bộ lọc"
            className="focus-ring rounded p-2 text-[#1e3a6b] hover:bg-brand-100"
          >
            <X size={16} />
          </button>
        </div>

      <DeviceTree
        filters={filters}
        onChange={onChange}
        departments={departments}
        devices={devices}
        total={counts?.total ?? 0}
        visibleCount={visibleCount}
        onCollapse={toggleCollapsed}
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2.5">
        <div className="mt-2.5 mb-1.5 flex items-center justify-between">
          <span className="section-label">Thông tin ca chụp</span>
          <Settings size={12} className="shrink-0 text-brand-500" />
        </div>

        <div className="space-y-1.5">
          <Select
            placeholder="Chọn loại bệnh nhân"
            value={filters.patientClass}
            onChange={e => onChange({ patientClass: e.target.value as PatientClass | '' })}
            options={[
              { value: 'INPATIENT', label: 'Nội trú' },
              { value: 'OUTPATIENT', label: 'Ngoại trú' },
            ]}
            className="desktop:h-8 desktop:text-[12.5px]"
          />
          <Select
            placeholder="Chỉ định"
            value={filters.serviceItemId}
            onChange={e => onChange({ serviceItemId: e.target.value })}
            options={serviceItems.map(s => ({ value: String(s.id), label: s.name }))}
            className="desktop:h-8 desktop:text-[12.5px]"
          />
          <Select
            placeholder="Bộ phận chụp"
            value={filters.bodyPart}
            onChange={e => onChange({ bodyPart: e.target.value })}
            options={[...new Set(serviceItems.map(s => s.bodyPart))].map(b => ({ value: b, label: b }))}
            className="desktop:h-8 desktop:text-[12.5px]"
          />
        </div>
      </div>
    </aside>
    </>
  )
}

/* ------------------------------------------------------------- Cây máy chụp */

function DeviceTree({ filters, onChange, departments, devices, total, visibleCount, onCollapse }: {
  filters: SidebarFilters
  onChange: (next: Partial<SidebarFilters>) => void
  departments: Department[]
  devices: Device[]
  total: number
  visibleCount: number
  onCollapse?: () => void
}) {
  const [collapsedNodes, setCollapsedNodes] = useState<Set<number>>(new Set())
  const roots = departments.filter(d => d.parentId === null)

  const toggleNode = (id: number) =>
    setCollapsedNodes(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const toggleDevice = (id: number) =>
    onChange({
      deviceIds: filters.deviceIds.includes(id)
        ? filters.deviceIds.filter(d => d !== id)
        : [...filters.deviceIds, id],
    })

  return (
    <div className="shrink-0 border-b border-line px-2 pb-2 pt-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-1.5">
        <span className="section-label shrink-0">Danh sách máy</span>
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate text-[10.5px] font-semibold text-ink-3 desktop:text-[11.5px]">
            {visibleCount} <span className="text-ink-4">| {formatThousands(total)}</span>
          </span>
          {onCollapse && (
            <button
              onClick={onCollapse}
              title="Thu gọn panel"
              className="focus-ring hidden h-5 w-5 shrink-0 items-center justify-center rounded text-ink-4 lg:flex transition-colors hover:bg-line-soft hover:text-ink"
            >
              <ChevronLeft size={12} />
            </button>
          )}
        </div>
      </div>

      <div className="mb-2 flex items-center gap-1.5">
        <span className="flex h-6 shrink-0 items-center rounded-md border border-line bg-line-soft px-1.5 text-[10.5px] font-semibold text-ink-3 desktop:h-7 desktop:text-[11.5px]">
          ALL
        </span>
        <Select
          placeholder="Modality"
          value={filters.modality}
          onChange={e => onChange({ modality: e.target.value as Modality | '' })}
          options={MODALITIES.map(m => ({ value: m, label: m }))}
          className="h-6 desktop:h-7"
        />
      </div>

      <div className="max-h-[40dvh] space-y-px overflow-y-auto pr-0.5 lg:max-h-[260px] desktop:max-h-[340px]">
        {roots.map(khoa => {
          const groups = departments.filter(d => d.parentId === khoa.id)
          const open = !collapsedNodes.has(khoa.id)
          const direct = devices.filter(d => d.departmentId === khoa.id)
          // Khoa không có nhóm máy và không có máy (Cấp cứu, Nội, Ngoại…) không có gì để lọc ở cây máy:
          // không hiện, để không còn mục bấm vào mà không ra gì (quyết định của nhóm, 2026-12-23).
          if (groups.length === 0 && direct.length === 0) return null
          return (
            <div key={khoa.id}>
              <button
                onClick={() => toggleNode(khoa.id)}
                title={khoa.name}
                className="flex h-9 w-full items-center gap-1 rounded px-0.5 text-left transition-colors hover:bg-line-soft lg:h-[22px] desktop:h-[26px]"
              >
                {open ? <ChevronDown size={11} className="shrink-0 text-ink-4" /> : <ChevronRight size={11} className="shrink-0 text-ink-4" />}
                <Lock size={11} className="shrink-0 text-brand-500" />
                <span className="min-w-0 flex-1 truncate text-[11px] font-semibold uppercase tracking-wide text-ink desktop:text-[12px]">{khoa.name}</span>
              </button>

              {open && direct.map(dev => (
                <DeviceRow key={dev.id} device={dev} checked={filters.deviceIds.includes(dev.id)} onToggle={toggleDevice} indent="pl-6" />
              ))}

              {open && groups.map(nhom => {
                const groupDevices = devices.filter(d => d.departmentId === nhom.id)
                const gopen = !collapsedNodes.has(nhom.id)
                return (
                  <div key={nhom.id} className="pl-3">
                    <button
                      onClick={() => toggleNode(nhom.id)}
                      title={nhom.name}
                      className="flex h-9 w-full items-center gap-1 rounded px-0.5 text-left transition-colors hover:bg-line-soft lg:h-[22px] desktop:h-[26px]"
                    >
                      {gopen ? <ChevronDown size={11} className="shrink-0 text-ink-4" /> : <ChevronRight size={11} className="shrink-0 text-ink-4" />}
                      <Folder size={11} className="shrink-0 text-ink-4" />
                      <span className="min-w-0 flex-1 truncate text-[11px] text-ink-2 desktop:text-[12px]">{nhom.name}</span>
                    </button>
                    {gopen && groupDevices.map(dev => (
                      <DeviceRow key={dev.id} device={dev} checked={filters.deviceIds.includes(dev.id)} onToggle={toggleDevice} indent="pl-6" />
                    ))}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function DeviceRow({ device, checked, onToggle, indent }: {
  device: Device
  checked: boolean
  onToggle: (id: number) => void
  indent: string
}) {
  return (
    <div className={`flex h-9 items-center lg:h-[22px] desktop:h-[26px] ${indent}`} title={device.name}>
      <Checkbox
        checked={checked}
        onChange={() => onToggle(device.id)}
        className="w-full min-w-0"
        label={<span className="block min-w-0 flex-1 truncate text-[10.5px] text-ink-3 desktop:text-[11.5px]">{device.name}</span>}
      />
    </div>
  )
}
