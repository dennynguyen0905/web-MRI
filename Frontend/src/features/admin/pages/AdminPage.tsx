import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth, useCurrentUser } from '@/features/auth/hooks/useAuth'
import { fetchStatusCounts, fetchWorklist } from '@/features/worklist/api/worklistApi'
import { isMockMode } from '@/shared/api/client'
import { ApiError } from '@/shared/api/http'
import { roleLabel } from '@/shared/lib/auth'
import type {
  AdminDepartment, AdminDevice, AdminRoomOverview, AdminServiceItem, AdminUser, AuditLogEntry,
  IdentityConflictItem, StatusCounts, WorklistRow,
} from '@/shared/lib/types'
import { Button, Tag, cx } from '@/shared/ui/controls'
import {
  FileText, Folder, Grid, Lock, Plus, Refresh, Settings, SlidersH, Sync, User,
} from '@/shared/ui/Icon'
import {
  fetchAdminDepartments, fetchAdminDevices, fetchAdminRooms, fetchAdminServiceItems,
  fetchAdminUsers, fetchAuditLogs, fetchIdentityConflicts,
} from '../api/adminApi'
import { AdminAuditSection } from '../components/AdminAuditSection'
import { AdminCatalogsSection, type CatalogSubTab } from '../components/AdminCatalogsSection'
import { AdminConflictsSection } from '../components/AdminConflictsSection'
import { AdminDashboardSection, type AdminSectionKey } from '../components/AdminDashboardSection'
import { AdminOperationsSection, type OperationsSubTab } from '../components/AdminOperationsSection'
import { AdminSettingsSection } from '../components/AdminSettingsSection'
import { AdminUsersSection } from '../components/AdminUsersSection'

const SECTION_META: { key: AdminSectionKey; label: string; subtitle: string; icon: ReactNode }[] = [
  { key: 'dashboard', label: 'Tổng quan hệ thống', subtitle: 'KPIs toàn viện, cảnh báo nóng & sức khỏe cụm AI NeuroView', icon: <Grid size={15} /> },
  { key: 'users', label: 'Tài khoản & RBAC', subtitle: 'Quản lý nhân sự, gán đa vai trò, khóa/mở khóa & ma trận 18×5', icon: <User size={15} /> },
  { key: 'catalogs', label: 'Danh mục & Hạ tầng', subtitle: 'Khoa/nhóm, máy chụp CĐHA, dịch vụ kỹ thuật & sơ đồ buồng giường', icon: <Folder size={15} /> },
  { key: 'operations', label: 'Điều phối & Khóa mềm', subtitle: 'Giải phóng khóa T4, mở lại ca đã duyệt T9 & hủy ca lỗi T10', icon: <Lock size={15} /> },
  { key: 'conflicts', label: 'Đối chiếu HIS – RIS', subtitle: 'Xử lý lệch thông tin định danh hành chính (KEEP_RIS / TAKE_HIS / MANUAL)', icon: <Sync size={15} /> },
  { key: 'audit', label: 'Nhật ký kiểm toán', subtitle: 'Tra cứu audit_log bất biến (IN-15), đối chiếu JSON & xuất CSV', icon: <FileText size={15} /> },
  { key: 'settings', label: 'Cấu hình hệ thống', subtitle: 'Tham số Worklist, ngưỡng SLA và endpoint máy chủ AI NeuroView', icon: <Settings size={15} /> },
]

function parseSection(raw: string | null): AdminSectionKey {
  const valid = SECTION_META.map(s => s.key)
  return raw && valid.includes(raw as AdminSectionKey) ? (raw as AdminSectionKey) : 'dashboard'
}

export function AdminPage() {
  const user = useCurrentUser()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const section = parseSection(searchParams.get('section'))
  const [catalogInitialTab, setCatalogInitialTab] = useState<CatalogSubTab>('departments')
  const [opsInitialTab, setOpsInitialTab] = useState<OperationsSubTab>('locks')
  const [refreshKey, setRefreshKey] = useState(0)

  const [counts, setCounts] = useState<StatusCounts | null>(null)
  const [allStudies, setAllStudies] = useState<WorklistRow[]>([])
  const [users, setUsers] = useState<AdminUser[]>([])
  const [departments, setDepartments] = useState<AdminDepartment[]>([])
  const [devices, setDevices] = useState<AdminDevice[]>([])
  const [serviceItems, setServiceItems] = useState<AdminServiceItem[]>([])
  const [rooms, setRooms] = useState<AdminRoomOverview[]>([])
  const [pendingConflicts, setPendingConflicts] = useState<IdentityConflictItem[]>([])
  const [recentAudit, setRecentAudit] = useState<AuditLogEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const reload = useCallback(() => setRefreshKey(k => k + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setLoading(true)
    setLoadError(null)

    Promise.all([
      fetchStatusCounts(controller.signal),
      fetchWorklist({
        tab: '', timeField: 'SCHEDULED', dateFrom: '', dateTo: '', statuses: [],
        departmentIds: [], deviceIds: [], modalities: [], serviceItemIds: [], bodyParts: [], patientClass: '',
        patientCode: '', fullName: '', visitCode: '', orderCode: '', page: 1, pageSize: 200, sort: '',
      }, controller.signal),
      fetchAdminUsers({}, controller.signal),
      fetchAdminDepartments(controller.signal),
      fetchAdminDevices(controller.signal),
      fetchAdminServiceItems(controller.signal),
      fetchAdminRooms(null, controller.signal),
      fetchIdentityConflicts({ resolution: 'PENDING', page: 1, pageSize: 50 }, controller.signal),
      fetchAuditLogs({ page: 1, pageSize: 10 }, controller.signal),
    ])
      .then(([c, w, u, d, dev, srv, rm, conf, aud]) => {
        if (!active) return
        setCounts(c)
        setAllStudies(w.items)
        setUsers(u)
        setDepartments(d)
        setDevices(dev)
        setServiceItems(srv)
        setRooms(rm)
        setPendingConflicts(conf.items)
        setRecentAudit(aud.items)
      })
      .catch(err => {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) return
        setLoadError(err instanceof ApiError ? err.message : String(err))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [refreshKey])

  const goSection = (next: AdminSectionKey, subTab?: string) => {
    if (next === 'catalogs' && subTab) {
      setCatalogInitialTab(subTab as CatalogSubTab)
    }
    if (next === 'operations' && subTab) {
      setOpsInitialTab(subTab as OperationsSubTab)
    }
    setSearchParams({ section: next }, { replace: true })
  }

  const activeMeta = SECTION_META.find(s => s.key === section) ?? SECTION_META[0]
  const softLockCount = (counts?.byStatus.READING ?? 0) + (counts?.byStatus.APPROVING ?? 0)

  return (
    <div className="flex h-full flex-col overflow-hidden bg-app">
      {/* Top Admin Header */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-b border-line bg-white px-3 py-2 sm:px-4 lg:min-h-[48px] lg:py-0 desktop:min-h-[52px]">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-600 text-white">
              <Plus size={16} strokeWidth={2.5} />
            </div>
            <div className="leading-none">
              <div className="text-[13px] font-bold tracking-tight text-ink">VR-RIS PACS</div>
              <div className="text-[9.5px] font-semibold uppercase tracking-wider text-brand-700">
                Trung tâm Quản trị Hệ thống
              </div>
            </div>
          </div>
          <Tag tone={isMockMode ? 'amber' : 'green'}>{isMockMode ? 'MOCK' : 'LIVE'}</Tag>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" icon={<Refresh size={13} />} onClick={reload} disabled={loading}>
            {loading ? 'Đang tải…' : 'Làm mới'}
          </Button>
          <Button
            variant="outline"
            icon={<SlidersH size={13} />}
            onClick={() => navigate('/worklist')}
          >
            Giám sát Worklist
          </Button>

          <div className="flex items-center gap-2 border-line sm:ml-1 sm:border-l sm:pl-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">
              {user.fullName.slice(0, 1)}
            </span>
            <div className="hidden leading-tight sm:block">
              <div className="text-[12px] font-semibold text-ink">{user.fullName}</div>
              <div className="text-[10.5px] text-ink-4">{roleLabel(user)}</div>
            </div>
            <Button variant="ghost" onClick={() => void signOut()}>Đăng xuất</Button>
          </div>
        </div>
      </header>

      {/* Main Layout: Left Sidebar + Content */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
        <aside className="flex shrink-0 flex-col border-b border-line bg-white p-2 lg:w-[224px] lg:border-b-0 lg:border-r lg:p-2.5 desktop:w-[244px]">
          <div className="mb-1.5 hidden px-2 text-[10px] font-semibold uppercase tracking-wider text-ink-4 lg:block">
            Nghiệp vụ Quản trị
          </div>
          {/* < lg: menu thành một hàng chip cuộn ngang; >= lg: cột dọc như cũ. */}
          <nav className="flex gap-1 overflow-x-auto lg:block lg:space-y-0.5 lg:overflow-visible" aria-label="Nghiệp vụ Quản trị">
            {SECTION_META.map(item => {
              const active = item.key === section
              const badge = item.key === 'operations'
                ? softLockCount
                : item.key === 'conflicts'
                  ? pendingConflicts.length
                  : 0
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => goSection(item.key)}
                  className={cx(
                    'flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-left text-[12.5px] font-medium transition-colors lg:w-full lg:gap-2.5 lg:px-2.5',
                    active
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-ink-2 hover:bg-line-soft hover:text-ink',
                  )}
                >
                  <span className={cx('shrink-0', active ? 'text-brand-600' : 'text-ink-4')}>{item.icon}</span>
                  <span className="min-w-0 flex-1 lg:truncate">{item.label}</span>
                  {badge > 0 && (
                    <span className={cx(
                      'inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-bold',
                      item.key === 'conflicts'
                        ? 'bg-[#fdecec] text-[#c81e1e]'
                        : 'bg-[#fdf4e3] text-[#b45309]',
                    )}>
                      {badge}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>

          <div className="mt-auto hidden rounded-md border border-line bg-[#fafbfc] p-2.5 text-[11px] leading-relaxed text-ink-3 lg:block">
            <div className="font-semibold text-ink-2">Nguyên tắc phân tách (D15)</div>
            Tài khoản <code className="font-mono text-ink">ADMIN</code> điều hành toàn bộ hạ tầng, danh mục,
            tài khoản và xử lý ngoại lệ, nhưng không đọc/duyệt kết quả lâm sàng.
          </div>
        </aside>

        <main className="min-w-0 flex-1 overflow-auto p-3 sm:p-4 desktop:p-5">
          <div className="mx-auto max-w-[1360px] space-y-4">
            <div>
              <h1 className="text-[16px] font-bold tracking-tight text-ink">{activeMeta.label}</h1>
              <p className="text-[12px] text-ink-4">{activeMeta.subtitle}</p>
            </div>

            {loadError && (
              <div className="rounded-md border border-[#f7cfcf] bg-[#fdf2f2] px-3 py-2 text-[12px] text-[#9b1c1c]">
                Không tải được một phần dữ liệu quản trị: {loadError}
              </div>
            )}

            {section === 'dashboard' && (
              <AdminDashboardSection
                counts={counts}
                allStudies={allStudies}
                users={users}
                devices={devices}
                rooms={rooms}
                pendingConflicts={pendingConflicts}
                recentAudit={recentAudit}
                onNavigate={goSection}
              />
            )}
            {section === 'users' && (
              <AdminUsersSection users={users} departments={departments} onChanged={reload} />
            )}
            {section === 'catalogs' && (
              <AdminCatalogsSection
                key={catalogInitialTab}
                initialTab={catalogInitialTab}
                departments={departments}
                devices={devices}
                serviceItems={serviceItems}
                rooms={rooms}
                onChanged={reload}
              />
            )}
            {section === 'operations' && (
              <AdminOperationsSection
                key={opsInitialTab}
                initialTab={opsInitialTab}
                allStudies={allStudies}
                onChanged={reload}
              />
            )}
            {section === 'conflicts' && (
              <AdminConflictsSection onResolved={reload} />
            )}
            {section === 'audit' && (
              <AdminAuditSection users={users} />
            )}
            {section === 'settings' && (
              <AdminSettingsSection />
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
