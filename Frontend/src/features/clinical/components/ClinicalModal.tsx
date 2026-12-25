import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useAsync } from '@/shared/hooks/useAsync'
import { ApiError } from '@/shared/api/http'
import { dash, formatAge, formatDateTime, formatDob, genderLabel } from '@/shared/lib/format'
import type { WorklistRow } from '@/shared/lib/types'
import { Button, EmptyState, Tag, cx } from '@/shared/ui/controls'
import { Clock, Edit, Eye, FileText, Plus, Stethoscope, X } from '@/shared/ui/Icon'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { can, deniedReason } from '@/shared/lib/auth'
import { openStudyViewer } from '@/features/studies/api/viewerApi'
import { useToast } from '@/shared/ui/Toast'
import { fetchClinicalSnapshot, saveClinicalSnapshot, type SnapshotVersionDetail } from '../api/clinicalApi'
import {
  SOURCE_LABEL, editableOf, emptySnapshot,
  type ClinicalEdit, type ClinicalSnapshot, type EditableSection,
} from '../lib/snapshotEdit'
import { DrugsEditor, LabsEditor, OverviewEditor, SurgeryEditor } from './ClinicalEditors'
import { Card, DrugsView, LabsView, OverviewView, SOURCE_TONE, SurgeryView } from './ClinicalParts'
import { SnapshotHistory } from './SnapshotHistory'

/** 5 tab lâm sàng. Thứ tự và tên đúng bản thiết kế. */
export const CLINICAL_SECTIONS = [
  { key: 'overview', label: 'KẾT QUẢ TỔNG QUAN KHÁM' },
  { key: 'labs', label: 'KẾT QUẢ XÉT NGHIỆM' },
  { key: 'functional', label: 'KẾT QUẢ CHẨN ĐOÁN CHỨC NĂNG CHÍNH' },
  { key: 'drugs', label: 'ĐƠN THUỐC/VẬT TƯ TRONG PHIẾU KHÁM' },
  { key: 'surgery', label: 'DỮ LIỆU PHẪU THUẬT THỦ THUẬT' },
] as const

export type ClinicalSectionKey = (typeof CLINICAL_SECTIONS)[number]['key']

/** Tab nào sửa được và sửa phần nào của snapshot. Tab 3 (chẩn đoán chức năng) là dữ liệu RIS tự có nên không có ở đây. */
const EDITABLE_TAB: Partial<Record<number, EditableSection>> = { 0: 'overview', 1: 'labs', 3: 'drugs', 4: 'surgery' }

/**
 * Modal thông tin lâm sàng (IN-11, `01-scope.md` mục 3.3).
 * Tab 1, 2, 4, 5 đọc từ `clinical_snapshot` và **sửa được** với quyền `clinical.edit` (ADMIN, và CLINICIAN với chỉ
 * định do mình chỉ định — backend kiểm lại): mỗi lần lưu ghi một phiên bản mới, xem lại ở "Lịch sử phiên bản".
 * Tab 3 lấy từ dịch vụ/báo cáo của RIS, chỉ đọc.
 */
export function ClinicalModal({ open, onClose, row }: {
  open: boolean
  onClose: () => void
  row: WorklistRow | null
}) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const [tab, setTab] = useState(0)
  const [editing, setEditing] = useState(false)
  const [creating, setCreating] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const toast = useToast()
  const { user } = useAuth()
  const canViewImage = can(user, 'study.viewImage')
  const canEdit = can(user, 'clinical.edit')

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const orderId = row?.order.id ?? null
  const snapshot = useAsync(
    signal => fetchClinicalSnapshot(orderId!, signal),
    [orderId],
    { enabled: open && orderId != null },
  )

  // Mỗi lần mở lại hoặc đổi sang chỉ định khác thì bỏ trạng thái sửa/lịch sử của lần trước.
  useEffect(() => {
    setEditing(false)
    setCreating(false)
    setShowHistory(false)
    setSaveError(null)
  }, [orderId, open])

  /** Chỉ định chưa có dữ liệu lâm sàng mà người dùng chọn "Nhập" thì dùng bản trống (base_version = 0). */
  const view: ClinicalSnapshot | null =
    snapshot.data ?? (creating && orderId != null ? emptySnapshot(orderId) : null)
  const editableSection = EDITABLE_TAB[tab]

  const selectTab = (i: number) => {
    setTab(i)
    setEditing(false)
    setSaveError(null)
  }

  /** Gửi một phiên bản mới; 409 = có người sửa trước → tải lại bản mới nhất. */
  async function persist(patch: Partial<ClinicalEdit>, note: string, okMessage: string): Promise<boolean> {
    if (!view || orderId == null) return false
    setSaving(true)
    setSaveError(null)
    try {
      await saveClinicalSnapshot(orderId, view, patch, note)
      toast.success(okMessage)
      setEditing(false)
      setCreating(false)
      snapshot.reload()
      return true
    } catch (e) {
      if (e instanceof ApiError && e.code === 'CLINICAL_SNAPSHOT_VERSION_CONFLICT') {
        toast.error('Thông tin lâm sàng vừa được người khác sửa', ['Đã tải lại bản mới nhất. Hãy kiểm tra rồi sửa lại.'])
        setEditing(false)
        setCreating(false)
        snapshot.reload()
      } else {
        setSaveError(e instanceof ApiError || e instanceof Error ? e.message : 'Không lưu được thông tin lâm sàng.')
      }
      return false
    } finally {
      setSaving(false)
    }
  }

  const saveSection = (patch: Partial<ClinicalEdit>, note: string) =>
    void persist(patch, note, 'Đã lưu phiên bản mới của thông tin lâm sàng')

  const restoreVersion = (version: SnapshotVersionDetail) =>
    void persist(editableOf(version.content), `Khôi phục phiên bản ${version.versionNo}`,
      `Đã khôi phục phiên bản ${version.versionNo} thành phiên bản mới`)

  const editAction = (section: EditableSection | undefined): ReactNode => {
    if (!section || !view || editing) return null
    if (!canEdit) {
      return (
        <Button variant="outline" icon={<Edit size={12} />} disabled title={deniedReason('clinical.edit')}>Sửa</Button>
      )
    }
    return (
      <Button variant="outline" icon={<Edit size={12} />} onClick={() => { setSaveError(null); setEditing(true) }}>
        Sửa
      </Button>
    )
  }

  const emptyHint = (what: string) =>
    canEdit ? `Bấm "Sửa" để nhập ${what}.` : 'Dữ liệu này do HIS đẩy sang hoặc bác sĩ lâm sàng nhập trong RIS.'

  const editorProps = {
    saving,
    error: saveError,
    onCancel: () => { setEditing(false); setSaveError(null); if (!snapshot.data) setCreating(false) },
  }

  // ClinicalModal la modal DUY NHAT tu viet overlay rieng thay vi dung `Modal` cua
  // `shared/ui/controls.tsx`, nen ban sua a11y cho Modal chung khong cham toi day (loi A11Y-04).
  // Them tay dung nhung thu Modal chung da co: role/aria + bay focus. (Esc da co san o tren.)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const panel = panelRef.current
      if (!panel) return
      const focusable = panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (!e.shiftKey && active === last) { e.preventDefault(); first.focus() }
      else if (e.shiftKey && active === first) { e.preventDefault(); last.focus() }
      else if (!panel.contains(active)) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  if (!open || !row) return null

  return (
    <div className="fixed inset-0 z-50 bg-[rgba(16,24,40,.45)] p-0 sm:p-5" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="mx-auto flex h-full max-w-[1180px] flex-col overflow-hidden bg-white sm:rounded-lg shadow-[0_20px_60px_rgba(16,24,40,.3)] desktop:max-w-[1320px]"
      >
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-4">
          <Stethoscope size={14} className="text-brand-600" />
          <div id={titleId} className="flex-1 text-[13px] font-semibold text-ink">Thông tin lâm sàng</div>
          <button
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            title="Đóng hộp thoại"
            className="focus-ring rounded p-2 text-ink-4 transition-colors hover:bg-line-soft hover:text-ink lg:p-1"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-line p-2 lg:block lg:w-[228px] lg:overflow-y-auto lg:overflow-x-visible lg:border-b-0 lg:border-r lg:p-2.5 desktop:w-[260px] desktop:p-3">
            {CLINICAL_SECTIONS.map((s, i) => (
              <button
                key={s.key}
                onClick={() => selectTab(i)}
                className={cx(
                  'block shrink-0 whitespace-nowrap rounded-md px-3 py-2 text-left text-[12px] font-semibold leading-snug transition-colors lg:mb-1 lg:w-full lg:whitespace-normal lg:px-2.5 lg:text-[11px] desktop:text-[12px]',
                  i === tab
                    ? 'bg-brand-50 text-brand-700 lg:border-l-[3px] lg:border-brand-600'
                    : 'text-ink-3 hover:bg-line-soft',
                )}
              >
                {s.label}
              </button>
            ))}
          </nav>

          <div className="min-h-0 flex-1 overflow-y-auto bg-app p-3 sm:p-4 desktop:p-5">
            <PatientCard row={row} />

            {snapshot.loading && !view && (
              <div className="card p-6 text-center text-[12px] text-ink-4">Đang tải dữ liệu lâm sàng…</div>
            )}

            {snapshot.error && !creating && (
              <Card title={CLINICAL_SECTIONS[tab].label}>
                <EmptyState
                  title={snapshot.error.status === 404 ? 'Chỉ định này chưa có dữ liệu lâm sàng' : 'Không tải được dữ liệu lâm sàng'}
                  hint={snapshot.error.message}
                  icon={<FileText size={16} />}
                />
                {snapshot.error.status === 404 && canEdit && (
                  <div className="mt-3 flex justify-center">
                    <Button
                      icon={<Plus size={12} />}
                      onClick={() => { setSaveError(null); setCreating(true); setEditing(editableSection != null) }}
                    >
                      Nhập thông tin lâm sàng
                    </Button>
                  </div>
                )}
              </Card>
            )}

            {view && view.versionNo > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-2 text-[11.5px] text-ink-3">
                <Tag tone={SOURCE_TONE[view.source]}>{SOURCE_LABEL[view.source]}</Tag>
                <span>Phiên bản {view.versionNo}</span>
                <span className="text-ink-4">
                  {view.updatedAt
                    ? `· sửa ${formatDateTime(view.updatedAt)} bởi ${view.updatedBy ?? '—'}`
                    : '· chưa chỉnh sửa trong RIS'}
                </span>
                <span className="flex-1" />
                <Button variant="ghost" icon={<Clock size={12} />} onClick={() => { setShowHistory(h => !h); setEditing(false) }}>
                  {showHistory ? 'Ẩn lịch sử' : 'Lịch sử phiên bản'}
                </Button>
              </div>
            )}

            {view && view.versionNo === 0 && (
              <div className="mb-3 rounded-md border border-brand-100 bg-brand-50 px-3 py-2 text-[11.5px] text-brand-700">
                Chỉ định này chưa có dữ liệu lâm sàng. Bạn đang nhập mới — dữ liệu chỉ được lưu khi bấm "Lưu phiên bản mới".
              </div>
            )}

            {showHistory && view && view.versionNo > 0 && orderId != null && (
              <SnapshotHistory
                orderId={orderId}
                currentVersion={view.versionNo}
                canRestore={canEdit}
                restoring={saving}
                onRestore={restoreVersion}
                onClose={() => setShowHistory(false)}
              />
            )}

            {view && !showHistory && (
              <>
                {tab === 0 && (
                  <Card title="KẾT QUẢ TỔNG QUAN KHÁM" action={editAction('overview')}>
                    {editing && editableSection === 'overview'
                      ? <OverviewEditor snapshot={view} {...editorProps} onSave={(v, note) => saveSection({ overview: v }, note)} />
                      : <OverviewView overview={view.overview} hint={emptyHint('tổng quan khám')} />}
                  </Card>
                )}

                {tab === 1 && (
                  <Card title="DANH SÁCH XÉT NGHIỆM" action={editAction('labs')}>
                    {editing && editableSection === 'labs'
                      ? <LabsEditor snapshot={view} {...editorProps} onSave={(v, note) => saveSection({ labs: v }, note)} />
                      : <LabsView labs={view.labs} hint={emptyHint('xét nghiệm')} />}
                  </Card>
                )}

                {tab === 2 && (
                  <Card title="KẾT QUẢ CHẨN ĐOÁN CHỨC NĂNG CHÍNH">
                    <div className="overflow-hidden rounded-md border border-line-soft">
                      <table className="w-full border-collapse text-[11.5px]">
                        <thead>
                          <tr className="bg-[#e7eefb] text-left text-[11px] font-semibold text-[#1e3a6b]">
                            <th className="border-b border-brand-100 px-3 py-2">Tên dịch vụ</th>
                            <th className="border-b border-brand-100 px-3 py-2">Bộ phận</th>
                            <th className="border-b border-brand-100 px-3 py-2">Kết luận</th>
                            <th className="border-b border-brand-100 px-3 py-2 text-right">Xem ảnh</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-line-soft last:border-0 hover:bg-[#f8fafd]">
                            <td className="px-3 py-2.5 font-medium text-ink">
                              {row.service.name}
                              <div className="text-[10.5px] text-ink-4">{row.service.modality} · {row.service.code}</div>
                            </td>
                            <td className="px-3 py-2.5 text-ink-3">{row.service.bodyPart}</td>
                            <td className="px-3 py-2.5 text-ink-2">
                              {row.reportSummary?.conclusion || <span className="italic text-ink-4">Chưa có kết luận</span>}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              {(() => {
                                const hasUid = Boolean(row.study.studyInstanceUid)
                                if (!hasUid) {
                                  return (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      disabled
                                      icon={<Eye size={12} />}
                                      title="Ca chưa có ảnh trong PACS"
                                    >
                                      Xem ảnh
                                    </Button>
                                  )
                                }
                                if (!canViewImage) {
                                  return (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      disabled
                                      icon={<Eye size={12} />}
                                      title={deniedReason('study.viewImage')}
                                    >
                                      Xem ảnh
                                    </Button>
                                  )
                                }
                                return (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    icon={<Eye size={12} />}
                                    title="Xem ảnh trong OHIF"
                                    onClick={() => void openStudyViewer(row.study.id, toast)}
                                  >
                                    Xem ảnh
                                  </Button>
                                )
                              })()}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </Card>
                )}

                {tab === 3 && (
                  <Card title="DANH SÁCH ĐƠN THUỐC/VẬT TƯ TRONG PHIẾU KHÁM" action={editAction('drugs')}>
                    {editing && editableSection === 'drugs'
                      ? <DrugsEditor snapshot={view} {...editorProps} onSave={(v, note) => saveSection({ drugs: v }, note)} />
                      : <DrugsView drugs={view.drugs} hint={emptyHint('đơn thuốc/vật tư')} />}
                  </Card>
                )}

                {tab === 4 && (
                  <Card title="DỮ LIỆU PHẪU THUẬT THỦ THUẬT" action={editAction('surgery')}>
                    {editing && editableSection === 'surgery'
                      ? <SurgeryEditor snapshot={view} {...editorProps} onSave={(v, note) => saveSection({ surgery: v }, note)} />
                      : <SurgeryView surgery={view.surgery} hint={emptyHint('phẫu thuật thủ thuật')} />}
                  </Card>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- Khối dùng chung */

function PatientCard({ row }: { row: WorklistRow }) {
  const p = row.patient
  const items: [string, string][] = [
    ['Họ tên', p.fullName],
    ['Năm sinh', formatDob(p.dateOfBirth, p.dobPrecision)],
    ['Tuổi', formatAge(p)],
    ['Giới tính', genderLabel(p.gender)],
    ['Mã bệnh nhân', p.patientCode],
    ['Mã BHXH', dash(p.socialInsuranceNo)],
    ['Chẩn đoán', dash(row.order.clinicalDiagnosis)],
    ['Bác sĩ chỉ định', row.order.orderingDoctorName],
    ['Chỉ định', row.service.name],
    ['Thời gian chỉ định', formatDateTime(row.order.orderedAt)],
    ['Khoa chỉ định', row.department?.name ?? '—'],
    ['Mã LSVV', dash(row.order.visitCode)],
  ]
  return (
    <Card title="THÔNG TIN BỆNH NHÂN">
      <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-[11.5px] sm:grid-cols-2">
        {items.map(([k, v]) => (
          <div key={k} className="flex gap-2">
            <span className="w-[112px] shrink-0 text-ink-4">{k}</span>
            <span className="flex-1 text-ink-2">{v}</span>
          </div>
        ))}
      </div>
    </Card>
  )
}
