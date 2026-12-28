import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ClinicalModal } from '@/features/clinical/components/ClinicalModal'
import { PatientTimelineModal } from '@/features/history/components/PatientTimelineModal'
import { saveBlob } from '@/features/printing/api/printApi'
import { PrintModal } from '@/features/printing/components/PrintModal'
import { printHtml } from '@/features/printing/lib/printSheet'
import { ReportModal } from '@/features/reports/components/ReportModal'
import { fetchCurrentReport } from '@/features/reports/api/reportApi'
import { AddStudyModal } from '@/features/studies/components/AddStudyModal'
import { IngestStudyImageModal } from '@/features/studies/components/IngestStudyImageModal'
import { UpdateFromHisModal } from '@/features/studies/components/UpdateFromHisModal'
import { UpdateStudyModal } from '@/features/studies/components/UpdateStudyModal'
import { UploadImagesModal } from '@/features/studies/components/UploadImagesModal'
import { openStudyViewer } from '@/features/studies/api/viewerApi'
import { useAuth, useCurrentUser } from '@/features/auth/hooks/useAuth'
import { useAsync } from '@/shared/hooks/useAsync'
import { StudyTransitionDialog } from '@/features/studies/components/StudyTransitionDialog'
import { type Permission, can, deniedReason } from '@/shared/lib/auth'
import { useSystemConfig } from '@/shared/lib/systemConfig'
import { compactNumber } from '@/shared/lib/format'
import { WORKLIST_TABS, tabCount, tabOfStatus, tabStatuses } from '@/shared/lib/status'
import { TRANSITIONS, type Transition } from '@/shared/lib/stateMachine'
import type { RoleCode, StudyStatus, TimeField, WorklistRow, WorklistTab } from '@/shared/lib/types'
import { useToast } from '@/shared/ui/Toast'
import { Button, Select, cx } from '@/shared/ui/controls'
import { Download, Printer, SlidersH, Warning } from '@/shared/ui/Icon'
import { Pagination } from '../components/Pagination'
import { PatientPanel } from '../components/PatientPanel'
import { RelatedOrders } from '../components/RelatedOrders'
import { StudyFilterBar } from '../components/StudyFilterBar'
import { TopBar, type TopBarState } from '../components/TopBar'
import {
  WorklistTable, useOptionalColumns, type ColumnFilters, type ColumnKey,
} from '../components/WorklistTable'
import { logListExportEvent } from '../api/exportApi'
import { DOCX_MIME, buildWorklistDocx, worklistDocxFileName } from '../lib/listDocx'
import { fetchAllWorklistRows, fetchStudy, fetchWorklist, type WorklistFilters } from '../api/worklistApi'
import { useReferenceData, useStatusCounts, useWorklist } from '../hooks/useWorklist'
import { buildWorklistPrintHtml } from '../lib/listPrintSheet'
import {
  DEFAULT_STUDY_FILTERS, activeFilterCount, imagingDepartmentName, modalitiesOf, type StudyFilters,
} from '../lib/studyFilters'

/**
 * Tab "Chờ chụp / Chờ đọc" trộn ca chưa chụp (KTV) với ca chờ đọc / đang đọc (BS CĐHA) nên phải có cột
 * Trạng thái; giữ Mã BN, Ngày sinh, Tuổi, Giới tính để KTV đối chiếu bệnh nhân trước khi chụp.
 */
const ACTION_COLUMNS: ColumnKey[] = [
  'index', 'status', 'patientCode', 'fullName', 'dob', 'age', 'gender', 'service', 'orderingDoctor',
  'bodyPart', 'conclusion', 'groupCode', 'groupName', 'recordCode', 'specimenCode', 'archiveCode',
]

/** Các tab còn lại: ca đã chụp, xem theo mốc thời gian chụp / đọc / kết thúc. */
const DONE_COLUMNS: ColumnKey[] = [
  'index', 'status', 'patientInfo', 'service', 'scannedAt', 'startedAt', 'completedAt',
  'orderingDoctor', 'conclusion', 'bodyPart', 'groupCode', 'groupName', 'recordCode',
  'specimenCode', 'archiveCode',
]

const DEFAULT_TOPBAR: TopBarState = {
  patientCode: '',
  patientName: '',
  visitCode: '',
  dateFrom: '',
  dateTo: '',
  timeField: 'SCHEDULED',
}

const EMPTY_COLUMN_FILTERS: ColumnFilters = {
  patientCode: '', fullName: '', orderCode: '', visitCode: '',
}

const EXPORT_ALL_FILTERS: WorklistFilters = {
  timeField: 'SCHEDULED',
  dateFrom: '',
  dateTo: '',
  statuses: [],
  departmentIds: [],
  deviceIds: [],
  modalities: [],
  serviceItemIds: [],
  bodyParts: [],
  patientClass: '',
  patientCode: '',
  fullName: '',
  visitCode: '',
  orderCode: '',
  page: 1,
  pageSize: 5000,
  sort: '',
}

/**
 * Tab mặc định theo vai trò, đặt ngay khi khởi tạo state (không nhảy tab sau lần vẽ đầu). Thứ tự ưu tiên:
 * - RADIOLOGIST → "Chờ chụp / Chờ đọc" (ca chưa đọc / đang đọc); chốt đọc xong ca tự sang "Đang duyệt".
 * - APPROVER → "Đang duyệt" (ca đọc xong / đang duyệt); duyệt xong ca tự sang "Duyệt xong".
 * - TECHNICIAN, CLINICIAN → "Chờ chụp / Chờ đọc".
 * - Chỉ có ADMIN → "Tất cả".
 */
function defaultTabForRoles(roles: RoleCode[]): WorklistTab {
  if (roles.includes('RADIOLOGIST')) return 'ACTION'
  if (roles.includes('APPROVER')) return 'REVIEW'
  if (roles.includes('TECHNICIAN') || roles.includes('CLINICIAN')) return 'ACTION'
  if (roles.includes('ADMIN')) return 'ALL'
  return 'ACTION'
}

export function WorklistPage() {
  const user = useCurrentUser()
  const { signOut, forbiddenMessage, reportForbidden, clearForbidden } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const { config: systemConfig } = useSystemConfig()

  const [tab, setTab] = useState<WorklistTab>(() => defaultTabForRoles(user.roles))
  const [topbar, setTopbar] = useState<TopBarState>(DEFAULT_TOPBAR)
  const [filters, setFilters] = useState<StudyFilters>(DEFAULT_STUDY_FILTERS)
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>(EMPTY_COLUMN_FILTERS)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  // Màn hình nhỏ (< lg): hàng lọc ẩn, bật/tắt bằng nút "Bộ lọc" trên thanh công cụ bảng.
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(() => systemConfig.defaultPageSize)
  const [sort, setSort] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    setPageSize(systemConfig.defaultPageSize)
  }, [systemConfig.defaultPageSize])

  useEffect(() => {
    if (systemConfig.autoRefreshSeconds <= 0) return
    const id = window.setInterval(() => {
      setRefreshKey(k => k + 1)
    }, systemConfig.autoRefreshSeconds * 1000)
    return () => window.clearInterval(id)
  }, [systemConfig.autoRefreshSeconds])

  const { visible: optionalCols } = useOptionalColumns()
  const [modal, setModal] = useState<
    null | 'ADD' | 'ADD_FOR_PATIENT' | 'UPDATE' | 'HIS' | 'CLINICAL' | 'HISTORY' | 'REPORT' | 'PRINT' | 'UPLOAD' | 'INGEST'
  >(null)
  const [pendingTransition, setPendingTransition] = useState<Transition | null>(null)
  const [busyExport, setBusyExport] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const reference = useReferenceData()
  const counts = useStatusCounts(refreshKey)

  /* ------------------------------------------------- Bộ lọc gửi lên API */

  const worklistFilters = useMemo<WorklistFilters>(() => ({
    timeField: topbar.timeField,
    dateFrom: topbar.dateFrom,
    dateTo: topbar.dateTo,
    // Mỗi tab là một danh sách trạng thái; tab "Tất cả" không gửi `status`. Không gửi `tab`.
    statuses: tabStatuses(tab),
    departmentIds: [],
    deviceIds: filters.deviceId ? [Number(filters.deviceId)] : [],
    modalities: modalitiesOf(filters.machineType),
    serviceItemIds: filters.serviceItemId ? [Number(filters.serviceItemId)] : [],
    bodyParts: filters.bodyPart ? [filters.bodyPart] : [],
    patientClass: filters.patientClass,
    patientCode: columnFilters.patientCode || topbar.patientCode,
    fullName: columnFilters.fullName || topbar.patientName,
    visitCode: columnFilters.visitCode || topbar.visitCode,
    orderCode: columnFilters.orderCode,
    page,
    pageSize,
    sort,
  }), [tab, topbar, filters, columnFilters, page, pageSize, sort])

  const worklist = useWorklist(worklistFilters, refreshKey)

  const rows = worklist.data?.items ?? []
  const total = worklist.data?.total ?? 0

  const rowInCurrentPage = useMemo(
    () => rows.find(r => r.study.id === selectedId) ?? null,
    [rows, selectedId],
  )

  // Ca đang chọn không nằm trên trang đang xem (vd vừa đổi trạng thái và tự sang tab mới nhưng ở trang sau,
  // hoặc chọn từ bảng "ca khác của cùng bệnh nhân"): tải chi tiết qua `GET /studies/{id}` để PatientPanel vẫn đúng.
  const selectedFallback = useAsync<WorklistRow>(
    signal => fetchStudy(selectedId!, signal),
    [selectedId],
    { enabled: selectedId != null && rowInCurrentPage == null, reloadKey: refreshKey },
  )

  const loadedSelected = useMemo(
    () => rowInCurrentPage ?? (selectedFallback.data?.study.id === selectedId ? selectedFallback.data : null),
    [rowInCurrentPage, selectedFallback.data, selectedId],
  )

  // Đổi bộ lọc thì danh sách về rỗng trong lúc tải. Giữ hàng đã tải của CHÍNH ca đang chọn tới khi có dữ
  // liệu mới, nếu không hộp thoại đang mở (Báo cáo…) bị đóng rồi mở lại và mất phần đang nhập — kể cả khi
  // `keepRowVisible` tự chuyển tab sau khi chuyển trạng thái.
  const [lastSelected, setLastSelected] = useState<WorklistRow | null>(null)
  if (loadedSelected && loadedSelected !== lastSelected) setLastSelected(loadedSelected)
  const keepLast = (worklist.loading || selectedFallback.loading) && lastSelected?.study.id === selectedId
  const selected = loadedSelected ?? (keepLast ? lastSelected : null)

  /* --------------------------------- Các ca khác của cùng bệnh nhân (IN-08) */

  const relatedCode = selected?.patient.patientCode ?? null
  const related = useAsync<WorklistRow[]>(
    async signal => {
      const page = await fetchWorklist({
        ...worklistFilters,
        statuses: [],
        deviceIds: [],
        modalities: [],
        serviceItemIds: [],
        bodyParts: [],
        patientClass: '',
        dateFrom: '',
        dateTo: '',
        patientCode: relatedCode!,
        fullName: '',
        visitCode: '',
        orderCode: '',
        page: 1,
        pageSize: 50,
        sort: '',
      }, signal)
      return page.items
    },
    [relatedCode],
    { enabled: relatedCode != null, reloadKey: refreshKey },
  )

  /* ------------------------------ Báo cáo hiện hành của ca đang chọn (panel) */

  const selectedStudyId = selected?.study.id ?? null
  const selectedReport = useAsync(
    signal => fetchCurrentReport(selectedStudyId!, signal),
    [selectedStudyId],
    { enabled: selectedStudyId != null, reloadKey: refreshKey },
  )

  /* ---------------------------------------------------------- Thao tác */

  const patchTopbar = (next: Partial<TopBarState>) => { setTopbar(s => ({ ...s, ...next })); setPage(1) }
  const patchFilters = (next: Partial<StudyFilters>) => { setFilters(s => ({ ...s, ...next })); setPage(1) }

  const onSort = (field: string) => {
    setSort(current => {
      const [f, dir] = current.split(',')
      if (f !== field) return `${field},asc`
      return dir === 'asc' ? `${field},desc` : ''
    })
    setPage(1)
  }

  const refresh = useCallback(() => setRefreshKey(k => k + 1), [])

  const selectTab = (next: WorklistTab) => {
    setTab(next)
    setPage(1)
  }

  /**
   * Sau khi ca đổi trạng thái (chuyển trạng thái, lưu báo cáo, nạp ảnh), giữ ca đang thao tác trong tầm mắt:
   * - đang ở "Tất cả" hoặc tab hiện tại vẫn chứa trạng thái mới → không làm gì;
   * - ca vừa bị hủy (T10) → bỏ chọn, **không** nhảy sang tab "Đã hủy";
   * - còn lại → sang tab chứa trạng thái mới (về trang 1) và giữ dòng đang chọn, ca không "biến mất".
   */
  const keepRowVisible = (nextStatus?: StudyStatus) => {
    if (!nextStatus) return
    if (tab === 'ALL' || tabStatuses(tab).includes(nextStatus)) return
    if (nextStatus === 'CANCELLED') {
      setSelectedId(null)
      return
    }
    selectTab(tabOfStatus(nextStatus))
  }

  const resetAll = () => {
    setTopbar(DEFAULT_TOPBAR)
    setFilters(DEFAULT_STUDY_FILTERS)
    setColumnFilters(EMPTY_COLUMN_FILTERS)
    setSort('')
    setPage(1)
  }

  const openGated = (
    want: 'report.print' | 'clinical.view' | 'patient.history' | 'study.markReceived',
    target: typeof modal,
  ) => {
    if (!can(user, want)) {
      reportForbidden(`Không đủ quyền. ${deniedReason(want)}.`)
      return
    }
    clearForbidden()
    setModal(target)
  }

  /**
   * Mở hộp thoại xác nhận cho một bước chuyển trạng thái. Kiểm quyền ở đây để **không gọi API**
   * khi vai trò không đủ (tiêu chí Task 7); backend vẫn kiểm lại và trả 403.
   */
  const openTransition = (code: string, want: Permission) => {
    if (!can(user, want)) {
      reportForbidden(`Không đủ quyền. ${deniedReason(want)}.`)
      return
    }
    const transition = TRANSITIONS.find(t => t.code === code)
    if (!transition) return
    clearForbidden()
    if (code === 'T4' && want === 'study.release') {
      setPendingTransition({ ...transition, label: 'Giải phóng khóa đọc' })
    } else {
      setPendingTransition(transition)
    }
  }

  /**
   * "Tải danh sách": file Word (.docx) dựng ngay trong trình duyệt từ MỌI dòng khớp bộ lọc hiện tại (hoặc
   * toàn bộ), cùng cột với bản in. Ghi audit_log action EXPORT qua `POST /patients/export-events`.
   */
  const handleExportList = async (all = false) => {
    if (!can(user, 'list.print')) {
      reportForbidden(`Không đủ quyền. ${deniedReason('list.print')}.`)
      return
    }
    clearForbidden()
    setActionError(null)
    setBusyExport(true)
    try {
      const targetRows = await fetchAllWorklistRows(all ? EXPORT_ALL_FILTERS : worklistFilters)
      const uniquePatientIds = Array.from(new Set(targetRows.map(r => r.patient.id)))
      await logListExportEvent({
        target: 'STUDIES',
        mode: 'EXPORT',
        rowCount: targetRows.length,
        patientId: uniquePatientIds.length === 1 ? uniquePatientIds[0] : null,
      })
      const scope = all ? 'EVERYTHING' : tab
      const now = new Date()
      const filename = worklistDocxFileName(scope, now)
      const bytes = buildWorklistDocx({ rows: targetRows, tab: scope, exportedBy: user.fullName, now })
      saveBlob(new Blob([bytes], { type: DOCX_MIME }), filename)
      toast.success('Đã tải danh sách ca chụp', [filename, `${targetRows.length} ca chụp`])
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không tải được danh sách.'
      setActionError(msg)
      toast.error('Không tải được danh sách', [msg])
    } finally {
      setBusyExport(false)
    }
  }

  const handlePrintList = async (all = false) => {
    if (!can(user, 'list.print')) {
      reportForbidden(`Không đủ quyền. ${deniedReason('list.print')}.`)
      return
    }
    clearForbidden()
    setActionError(null)
    setBusyExport(true)
    try {
      // "In toàn bộ" gom đủ mọi trang (backend cắt mỗi trang 200 dòng).
      const targetRows = all ? await fetchAllWorklistRows(EXPORT_ALL_FILTERS) : rows
      const uniquePatientIds = Array.from(new Set(targetRows.map(r => r.patient.id)))
      const singlePatientId = uniquePatientIds.length === 1 ? uniquePatientIds[0] : null
      await logListExportEvent({
        target: 'STUDIES',
        mode: 'PRINT',
        rowCount: targetRows.length,
        patientId: singlePatientId,
      })
      printHtml(buildWorklistPrintHtml({
        rows: targetRows,
        tab: all ? 'EVERYTHING' : tab,
        printedBy: user.fullName,
      }))
      toast.success('Đã mở hộp thoại in danh sách', [`${targetRows.length} ca chụp`])
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không in được danh sách.'
      setActionError(msg)
      toast.error('Không in được danh sách', [msg])
    } finally {
      setBusyExport(false)
    }
  }

  const apiError = worklist.error ?? counts.error ?? reference.error
  const filterCount = activeFilterCount(filters)

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <TopBar
        departmentName={imagingDepartmentName(reference.data?.departments ?? [], reference.data?.devices ?? [])}
        state={topbar}
        onChange={patchTopbar}
        onReset={resetAll}
        onReload={refresh}
        onAddPatient={() => setModal('ADD')}
        onOpenConflicts={() => navigate('/conflicts')}
        onExportAll={() => void handleExportList(true)}
        onPrintAll={() => void handlePrintList(true)}
        user={user}
        onLogout={async () => {
          await signOut()
          toast.info('Đã đăng xuất')
        }}
      />

      {(apiError || forbiddenMessage || actionError) && (
        <div
          className={cx(
            'flex shrink-0 items-center gap-2 border-b px-3 py-1.5 text-[11.5px]',
            forbiddenMessage || apiError?.isForbidden
              ? 'border-[#f6e0b5] bg-[#fdf9ef] text-[#92400e]'
              : 'border-[#f7cfcf] bg-[#fdf2f2] text-[#c81e1e]',
          )}
        >
          <Warning size={13} className="shrink-0" />
          <span className="flex-1">{forbiddenMessage ?? actionError ?? apiError?.message}</span>
          {(forbiddenMessage || actionError) && (
            <button onClick={() => { clearForbidden(); setActionError(null) }} className="font-medium underline">Ẩn</button>
          )}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-app p-2 desktop:p-3">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-white">
            <div className="flex min-h-[38px] shrink-0 flex-wrap items-center gap-1.5 border-b border-line px-2 py-1.5">
              <Button
                variant="outline"
                icon={<SlidersH size={13} />}
                className="lg:hidden"
                onClick={() => setFiltersOpen(o => !o)}
                aria-expanded={filtersOpen}
                aria-label="Bộ lọc máy chụp và ca chụp"
              >
                Bộ lọc{filterCount > 0 && ` (${filterCount})`}
              </Button>

              <WorklistTabs
                tab={tab}
                countOf={t => tabCount(t, counts.data)}
                onSelect={selectTab}
              />

              <div className="flex w-full flex-wrap items-center gap-1.5 lg:ml-auto lg:w-auto">
                <div className="w-full sm:w-[150px]">
                  <Select
                    value={topbar.timeField}
                    onChange={e => patchTopbar({ timeField: e.target.value as TimeField })}
                    options={[
                      { value: 'SCHEDULED', label: 'Thời gian thực hiện' },
                      { value: 'ORDERED', label: 'Thời gian chỉ định' },
                      { value: 'COMPLETED', label: 'Thời gian kết thúc' },
                    ]}
                  />
                </div>
                <Button
                  variant="ghost" icon={<Printer size={12} />}
                  disabled={!can(user, 'list.print') || busyExport}
                  title={can(user, 'list.print') ? undefined : deniedReason('list.print')}
                  onClick={() => void handlePrintList(false)}
                >
                  In danh sách
                </Button>
                <Button
                  variant="ghost" icon={<Download size={12} />}
                  disabled={!can(user, 'list.print') || busyExport}
                  title={can(user, 'list.print') ? 'Tải file Word (.docx) gồm mọi ca khớp bộ lọc hiện tại' : deniedReason('list.print')}
                  onClick={() => void handleExportList(false)}
                >
                  Tải danh sách
                </Button>
              </div>
            </div>

            <StudyFilterBar
              filters={filters}
              onChange={patchFilters}
              devices={reference.data?.devices ?? []}
              serviceItems={reference.data?.serviceItems ?? []}
              mobileOpen={filtersOpen}
            />

            <WorklistTable
              rows={rows}
              loading={worklist.loading}
              columns={tab === 'ACTION' ? ACTION_COLUMNS : DONE_COLUMNS}
              compactWidths={tab === 'ACTION'}
              selectedId={selectedId}
              onSelect={r => setSelectedId(r.study.id)}
              onOpen={r => {
                setSelectedId(r.study.id)
                if (systemConfig.doubleClickAction === 'VIEWER' && r.study.studyInstanceUid && can(user, 'study.viewImage')) {
                  void openStudyViewer(r.study.id, toast)
                } else {
                  openGated('clinical.view', 'CLINICAL')
                }
              }}
              visibleOptional={optionalCols}
              sort={sort}
              onSort={onSort}
            />

            <Pagination
              page={page}
              pageSize={pageSize}
              total={total}
              onPage={setPage}
              onPageSize={n => { setPageSize(n); setPage(1) }}
            />

            <RelatedOrders
              rows={selected ? related.data ?? [] : []}
              selectedId={selectedId}
              onSelect={r => setSelectedId(r.study.id)}
              loading={related.loading}
            />
          </div>
        </main>

        {/* Task 6: panel chỉ dựng khi đã chọn một ca; chưa chọn thì bảng chiếm hết chiều ngang. */}
        {selected && (
          <PatientPanel
            row={selected}
            user={user}
            report={selectedReport.data ?? null}
            onClose={() => setSelectedId(null)}
            onUpdate={() => setModal('UPDATE')}
            onUpdateFromHis={() => setModal('HIS')}
            onAddOrder={() => setModal('ADD_FOR_PATIENT')}
            onClinical={() => openGated('clinical.view', 'CLINICAL')}
            onHistory={() => openGated('patient.history', 'HISTORY')}
            onIngestImage={() => openGated('study.markReceived', 'INGEST')}
            onViewImage={() => void openStudyViewer(selected.study.id, toast)}
            onReport={() => setModal('REPORT')}
            onPrint={() => openGated('report.print', 'PRINT')}
            onUploadImages={() => {
              // Cùng vai trò với T2 (chỉ KTV) — xem ghi chú trong PatientPanel.
              if (!can(user, 'study.markReceived')) {
                reportForbidden(`Không đủ quyền. ${deniedReason('study.markReceived')}.`)
                return
              }
              clearForbidden()
              setModal('UPLOAD')
            }}
            onMarkReceived={() => openTransition('T2', 'study.markReceived')}
            onCancelStudy={() => openTransition('T10', 'study.cancel')}
            onStartReading={() => openTransition('T3', 'report.write')}
            onAbandonReading={() => openTransition(
              'T4',
              can(user, 'report.write') ? 'report.write' : 'study.release',
            )}
            onFinishReading={() => openTransition('T5', 'report.write')}
            onStartApproving={() => openTransition('T6', 'report.approve')}
            onApproveStudy={() => openTransition('T7', 'report.approve')}
            onReturnForRevision={() => openTransition('T8', 'report.approve')}
            onReopenStudy={() => openTransition('T9', 'study.reopen')}
          />
        )}
      </div>

      <AddStudyModal
        open={modal === 'ADD' || modal === 'ADD_FOR_PATIENT'}
        onClose={() => setModal(null)}
        user={user}
        // Mở từ panel bên phải thì đã biết bệnh nhân -> hiện thẳng hồ sơ, không bắt gõ lại.
        patient={modal === 'ADD_FOR_PATIENT' ? (selected?.patient ?? null) : null}
        // Thêm chỉ định vào ca đang chọn thì dùng lại đúng mã LSVV của ca đó.
        visitCode={modal === 'ADD_FOR_PATIENT' ? (selected?.order.visitCode ?? null) : null}
        onCreated={refresh}
      />
      <UpdateStudyModal
        open={modal === 'UPDATE'}
        onClose={() => setModal(null)}
        row={selected}
        user={user}
        onSaved={refresh}
      />
      <UploadImagesModal
        open={modal === 'UPLOAD'}
        onClose={() => setModal(null)}
        row={selected}
        user={user}
        // Tải ảnh xong, `study_instance_uid` đã có nên nút "Xem ảnh chụp" và T2 phải mở ra ngay.
        onUploaded={refresh}
      />
      <UpdateFromHisModal open={modal === 'HIS'} onClose={() => setModal(null)} row={selected} user={user} />
      <ClinicalModal open={modal === 'CLINICAL'} onClose={() => setModal(null)} row={selected} />
      <PatientTimelineModal
        open={modal === 'HISTORY'}
        onClose={() => setModal(null)}
        patientId={selected?.patient.id ?? null}
        // Đánh dấu lần khám của ca đang chọn trên timeline.
        currentOrderId={selected?.order.id ?? null}
      />
      <ReportModal
        open={modal === 'REPORT'}
        onClose={() => setModal(null)}
        row={selected}
        user={user}
        onChanged={nextStatus => {
          keepRowVisible(nextStatus)
          refresh()
        }}
      />
      <PrintModal open={modal === 'PRINT'} onClose={() => setModal(null)} row={selected} user={user} />
      <IngestStudyImageModal
        open={modal === 'INGEST'}
        onClose={() => setModal(null)}
        row={selected}
        user={user}
        onIngested={nextStatus => {
          // Nạp ảnh xong ca thường thành UNREAD — vẫn ở tab "Chờ chụp / Chờ đọc"; trạng thái khác thì tự sang tab đúng.
          keepRowVisible(nextStatus)
          refresh()
        }}
      />
      <StudyTransitionDialog
        open={pendingTransition != null}
        onClose={() => setPendingTransition(null)}
        row={selected}
        transition={pendingTransition}
        onDone={result => {
          const code = pendingTransition?.code
          const nextStatus = result.study.status
          // T2 (SCHEDULED → UNREAD) vẫn nằm trong tab "Chờ chụp / Chờ đọc" nên giữ nguyên ca đang chọn; T10 (hủy)
          // thì bỏ chọn; các bước đọc / duyệt đưa ca sang tab chứa trạng thái mới (`keepRowVisible`).
          keepRowVisible(nextStatus)
          refresh()
          // Khi mở ca để đọc (T3) hoặc mở ca để duyệt (T6), tự động mở cửa sổ Báo cáo kết quả.
          if (code === 'T3' || code === 'T6') {
            setModal('REPORT')
          }
        }}
      />
    </div>
  )
}

/**
 * Thanh 5 tab trạng thái (WAI-ARIA tabs): ←/→ sang tab trước / sau (vòng tròn), Home / End về tab đầu / cuối.
 * Tên truy cập của mỗi tab có dạng `<nhãn> (<số ca>)` — E2E dựa vào dạng này.
 */
function WorklistTabs({ tab, countOf, onSelect }: {
  tab: WorklistTab
  countOf: (tab: WorklistTab) => number
  onSelect: (tab: WorklistTab) => void
}) {
  const refs = useRef<Partial<Record<WorklistTab, HTMLButtonElement | null>>>({})

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = WORKLIST_TABS.findIndex(t => t.key === tab)
    const n = WORKLIST_TABS.length
    const target = e.key === 'ArrowRight' ? (i + 1) % n
      : e.key === 'ArrowLeft' ? (i - 1 + n) % n
        : e.key === 'Home' ? 0
          : e.key === 'End' ? n - 1
            : -1
    if (target < 0) return
    e.preventDefault()
    const next = WORKLIST_TABS[target].key
    onSelect(next)
    refs.current[next]?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label="Chế độ xem worklist"
      onKeyDown={onKeyDown}
      className="order-last flex w-full items-center gap-1 overflow-x-auto whitespace-nowrap pb-0.5 lg:order-none lg:w-auto lg:overflow-visible lg:pb-0"
    >
      {WORKLIST_TABS.map(t => (
        <TabButton
          key={t.key}
          ref={el => { refs.current[t.key] = el }}
          active={tab === t.key}
          muted={t.muted}
          onClick={() => onSelect(t.key)}
        >
          {`${t.label} (${compactNumber(countOf(t.key))})`}
        </TabButton>
      ))}
    </div>
  )
}

function TabButton({ active, muted = false, onClick, children, ref }: {
  active: boolean
  muted?: boolean
  onClick: () => void
  children: React.ReactNode
  ref?: React.Ref<HTMLButtonElement>
}) {
  return (
    <>
      {/* "Đã hủy" tách khỏi bốn tab chính bằng vạch ngăn để khó bấm nhầm. */}
      {muted && <span aria-hidden className="mx-1.5 inline-block h-4 w-px shrink-0 bg-line" />}
      <button
        ref={ref}
        type="button"
        role="tab"
        // Trước đây tab đang chọn chỉ khác nhau ở màu nền, nên trình đọc màn hình và người mù màu
        // không biết tab nào đang mở (lỗi A11Y-03).
        aria-selected={active}
        // Roving tabindex: phím Tab chỉ dừng ở tab đang chọn, sang tab khác bằng phím mũi tên.
        tabIndex={active ? 0 : -1}
        data-variant={muted ? 'muted' : 'default'}
        onClick={onClick}
        className={cx(
          'focus-ring shrink-0 rounded-md transition-colors',
          muted
            // Giảm độ nổi bật: chữ nhỏ, xám nhạt, không đỏ; đang chọn thì nền xám trung tính, không dùng màu brand.
            ? cx('h-8 px-2.5 text-[11px] font-medium lg:h-6', active ? 'bg-line-soft text-ink-2' : 'text-ink-4 hover:bg-line-soft hover:text-ink-3')
            : cx('h-9 px-3.5 text-[12px] font-semibold lg:h-7', active ? 'bg-brand-600 text-white' : 'text-ink-3 hover:bg-line-soft hover:text-ink'),
        )}
      >
        {children}
      </button>
    </>
  )
}
