import { isNeuroViewBlockedByHttps } from '@/features/studies/api/neuroviewApi'
import { type Permission, can, deniedReason } from '@/shared/lib/auth'
import { dash, formatAge, formatDateTime, formatDob, genderLabel } from '@/shared/lib/format'
import { holderBlockReason } from '@/shared/lib/transitionHolder'
import type { AppUser, Report, WorklistRow } from '@/shared/lib/types'
import { Button } from '@/shared/ui/controls'
import {
  Check, ChevronRight, Clock, Edit, Eye, FileText, Folder, Lock, Printer, Refresh, Stethoscope, Sync, Trash, Upload, X,
  User, Warning,
} from '@/shared/ui/Icon'

interface Props {
  row: WorklistRow
  user: AppUser
  report: Report | null
  onClose: () => void
  onUpdate: () => void
  onUpdateFromHis: () => void
  onAddOrder: () => void
  onClinical: () => void
  /** Mở "Lịch sử khám" (timeline các lần khám của bệnh nhân, IN-27). */
  onHistory: () => void
  onIngestImage: () => void
  onViewImage: () => void
  onReport: () => void
  onPrint: () => void
  /** Mở hộp thoại tải ảnh DICOM lên PACS (đường phụ khi máy chụp không gửi thẳng được). */
  onUploadImages: () => void
  /** T2 — xác nhận PACS đã nhận đủ ảnh. */
  onMarkReceived: () => void
  /** T10 — hủy ca chưa có ảnh. */
  onCancelStudy: () => void
  /** T3 — mở ca để đọc (UNREAD -> READING). */
  onStartReading: () => void
  /** T4 — bỏ dở hoặc giải phóng khóa đọc (READING -> UNREAD). */
  onAbandonReading: () => void
  /** T5 — chốt đọc / lưu báo cáo chính thức (READING -> READ). */
  onFinishReading: () => void
  /** T6 — mở ca để duyệt (READ -> APPROVING). */
  onStartApproving: () => void
  /** T7 — duyệt kết quả (APPROVING -> APPROVED). */
  onApproveStudy: () => void
  /** T8 — trả lại để sửa (APPROVING -> READING). */
  onReturnForRevision: () => void
  /** T9 — mở lại ca đã duyệt (APPROVED -> READING). */
  onReopenStudy: () => void
}

/**
 * Panel chi tiết bên phải (IN-08, story US-BSCDHA-05).
 * Hiển thị đầy đủ các nút luồng đọc (T3/T4/T5), duyệt (T6/T7/T8/T9), nhận ảnh (T2) và hủy ca (T10)
 * theo trạng thái hiện hành của ca chụp và phân quyền RBAC.
 */
export function PatientPanel({
  row, user, report, onClose, onUpdate, onUpdateFromHis, onAddOrder, onClinical, onHistory, onIngestImage, onViewImage,
  onReport,
  onPrint, onUploadImages, onMarkReceived, onCancelStudy, onStartReading, onAbandonReading, onFinishReading,
  onStartApproving, onApproveStudy, onReturnForRevision, onReopenStudy,
}: Props) {
  // Kỹ thuật và kết luận lấy từ báo cáo hiện hành — nguồn duy nhất (`doc/02-erd.md` mục 10).
  const technique = report?.technique ?? row.reportSummary?.technique ?? null
  const conclusion = report?.conclusion ?? row.reportSummary?.conclusion ?? null

  const hasImage = Boolean(row.study.studyInstanceUid)
  const canViewImage = can(user, 'study.viewImage')
  const viewImageDenied = !hasImage ? 'Chưa có ảnh chụp' : !canViewImage ? deniedReason('study.viewImage') : undefined

  const status = row.study.status
  const isScheduled = status === 'SCHEDULED'

  // T2 chỉ hợp lệ khi PACS đã có ảnh (SM-12).
  const markReceivedDenied = !can(user, 'study.markReceived')
    ? deniedReason('study.markReceived')
    : !hasImage
      ? 'Ca chưa có StudyInstanceUID — chưa có ảnh trong PACS để đánh dấu'
      : undefined

  // T10 ngược lại: chỉ hủy được ca CHƯA có ảnh (RBAC-12).
  const cancelDenied = !can(user, 'study.cancel')
    ? deniedReason('study.cancel')
    : hasImage
      ? 'Ca đã có ảnh trong PACS nên không hủy được'
      : undefined

  /*
   * Tải ảnh lên PACS: cùng vai trò với `study_instance_uid` (KTV/Admin, `doc/06-rbac-matrix.md`
   * mục 5) nên dùng lại `study.markReceived` thay vì thêm quyền mới — ma trận quyền của Frontend
   * bị `auth.test.ts` khóa vào `doc/06b` mục 1, thêm quyền mới phải sửa cả tài liệu (chưa chốt).
   * Ca đã hủy thì PACS không nhận thêm ảnh; ca đã duyệt xong thì bổ sung ảnh phải mở lại ca (T9).
   */
  const canUpload = can(user, 'study.markReceived')
  /*
   * "Nạp ảnh chụp" duyệt thư mục trên chính máy chạy NeuroView, không phải máy người dùng. Mở RIS từ xa thì
   * trình duyệt không gọi tới đó được, nên chỉ còn "Tải ảnh lên" (chọn file từ máy người dùng).
   */
  const canIngestLocal = !isNeuroViewBlockedByHttps()
  const uploadDenied = !canUpload
    ? deniedReason('study.markReceived')
    : status === 'CANCELLED'
      ? 'Ca chụp đã hủy nên không nhận thêm ảnh'
      : status === 'APPROVED'
        ? 'Ca đã duyệt xong — mở lại ca (T9) trước khi bổ sung ảnh'
        : undefined

  const reportReadyForT5 = Boolean(technique?.trim() && conclusion?.trim())

  /*
   * KHOA MEM: ai dang giu ca. Luat o `shared/lib/transitionHolder.ts` — dung chung voi
   * `ReportModal`, de hai man hinh khong lech nhau. Backend van la noi chot.
   */
  const holderCtx = { user, study: row.study, reportAuthor: report?.createdBy ?? null }
  const readingHolder = row.study.readingUser
  const approvingHolder = row.study.approvingUser
  const isReadingHolder = readingHolder?.id === user.id
  const isApprovingHolder = approvingHolder?.id === user.id

  const abandonReadingDenied = holderBlockReason('T4', holderCtx)
  const finishReadingDenied = holderBlockReason('T5', holderCtx)
    ?? (reportReadyForT5 ? undefined : 'Cần nhập Kỹ thuật và Kết luận trong mục Báo cáo trước khi chốt đọc')
  const startApprovingDenied = holderBlockReason('T6', holderCtx)
  const approveDenied = holderBlockReason('T7', holderCtx)
  const returnForRevisionDenied = holderBlockReason('T8', holderCtx)

  return (
    <aside className="fixed inset-0 z-40 flex w-full flex-col overflow-hidden bg-white lg:static lg:z-auto lg:w-[260px] lg:shrink-0 lg:border-l lg:border-line desktop:w-[300px]">
      <div className="flex h-11 shrink-0 items-center gap-1.5 border-b border-line bg-[#e7eefb] px-2 text-[12.5px] font-semibold text-[#1e3a6b] lg:h-[30px] lg:text-[11.5px]">
        <User size={12} />
        <span className="flex-1">Thông tin bệnh nhân</span>
        <button
          onClick={onClose}
          title="Đóng panel, trả lại chiều ngang cho danh sách"
          aria-label="Đóng panel thông tin bệnh nhân"
          className="focus-ring rounded p-2 text-[#1e3a6b] transition-colors hover:bg-brand-100 lg:p-0.5"
        >
          <ChevronRight size={13} className="max-lg:hidden" />
          <X size={16} className="lg:hidden" />
        </button>
      </div>

      <div className="flex shrink-0 flex-wrap gap-1 border-b border-line p-2">
        <Gated user={user} need="patient.update" icon={<FileText size={12} />} onClick={onUpdate}>Cập nhật</Gated>
        <Gated user={user} need="order.sync" icon={<Sync size={12} />} onClick={onUpdateFromHis}>Cập nhật từ HIS</Gated>
        <Gated user={user} need="patient.create" icon={<FileText size={12} />} onClick={onAddOrder}>Thêm chỉ định</Gated>
        <Gated user={user} need="clinical.view" icon={<Stethoscope size={12} />} onClick={onClinical}>Lâm sàng</Gated>
        <Gated user={user} need="patient.history" icon={<Clock size={12} />} onClick={onHistory}>Lịch sử khám</Gated>

        {/*
          Nút tải ảnh đứng ngay trước "Đánh dấu đã có ảnh"/"Xem ảnh chụp" vì đó là thứ tự thao tác
          thật: có ảnh trong PACS trước, rồi mới chuyển trạng thái hoặc mở viewer.
        */}
        {canUpload && (
          <Button
            variant={hasImage ? 'outline' : 'primary'}
            icon={<Upload size={12} />}
            disabled={Boolean(uploadDenied)}
            title={uploadDenied ?? (hasImage
              ? 'Tải thêm ảnh/chuỗi vào study đã có trong PACS'
              : 'Đưa file DICOM của ca này vào PACS')}
            onClick={onUploadImages}
          >
            {hasImage ? 'Tải thêm ảnh' : 'Tải ảnh lên'}
          </Button>
        )}

        {isScheduled ? (
          <>
            {can(user, 'study.markReceived') && (
              <>
                {canIngestLocal && (
                  <Button
                    variant="primary"
                    icon={<Folder size={12} />}
                    onClick={onIngestImage}
                  >
                    Nạp ảnh chụp
                  </Button>
                )}
                <Button
                  variant={hasImage ? 'primary' : 'outline'}
                  icon={<Check size={12} />}
                  disabled={Boolean(markReceivedDenied)}
                  title={markReceivedDenied}
                  onClick={onMarkReceived}
                >
                  Đánh dấu đã có ảnh
                </Button>
              </>
            )}
            {can(user, 'study.cancel') && (
              <Button
                variant="danger"
                icon={<Trash size={12} />}
                disabled={Boolean(cancelDenied)}
                title={cancelDenied}
                onClick={onCancelStudy}
              >
                Hủy ca
              </Button>
            )}
          </>
        ) : (
          <>
            <Button
              variant="primary"
              icon={<Eye size={12} />}
              disabled={Boolean(viewImageDenied)}
              title={viewImageDenied}
              onClick={onViewImage}
            >
              Xem ảnh chụp
            </Button>
            {status === 'UNREAD' && can(user, 'study.markReceived') && canIngestLocal && (
              <Button
                variant="outline"
                icon={<Folder size={12} />}
                onClick={onIngestImage}
              >
                Nạp lại ảnh
              </Button>
            )}
            <Button variant="outline" icon={<Edit size={12} />} onClick={onReport}>Báo cáo</Button>

            {/* Luồng đọc: UNREAD -> READING (T3) */}
            {status === 'UNREAD' && can(user, 'report.write') && (
              <Button
                variant="primary"
                icon={<Edit size={12} />}
                onClick={onStartReading}
              >
                Mở ca để đọc
              </Button>
            )}

            {/* Luồng đọc: READING -> READ (T5) & READING -> UNREAD (T4 bỏ dở / giải phóng khóa) */}
            {status === 'READING' && can(user, 'report.write') && (
              <>
                <Button
                  variant="primary"
                  icon={<Check size={12} />}
                  disabled={Boolean(finishReadingDenied)}
                  title={finishReadingDenied}
                  onClick={onFinishReading}
                >
                  Chốt đọc
                </Button>
                <Button
                  variant="danger"
                  icon={<Warning size={12} />}
                  disabled={Boolean(abandonReadingDenied)}
                  title={abandonReadingDenied}
                  onClick={onAbandonReading}
                >
                  Bỏ dở
                </Button>
              </>
            )}

            {status === 'READING' && !can(user, 'report.write') && can(user, 'study.release') && (
              <Button
                variant="danger"
                icon={<Lock size={12} />}
                onClick={onAbandonReading}
              >
                Giải phóng khóa
              </Button>
            )}

            {/* Luồng duyệt: READ -> APPROVING (T6) */}
            {status === 'READ' && can(user, 'report.approve') && (
              <Button
                variant="primary"
                icon={<Check size={12} />}
                disabled={Boolean(startApprovingDenied)}
                title={startApprovingDenied}
                onClick={onStartApproving}
              >
                Mở ca để duyệt
              </Button>
            )}

            {/* Luồng duyệt: APPROVING -> APPROVED (T7) & APPROVING -> READING (T8) */}
            {status === 'APPROVING' && can(user, 'report.approve') && (
              <>
                <Button
                  variant="primary"
                  icon={<Check size={12} />}
                  disabled={Boolean(approveDenied)}
                  title={approveDenied}
                  onClick={onApproveStudy}
                >
                  Duyệt
                </Button>
                <Button
                  variant="danger"
                  icon={<Warning size={12} />}
                  disabled={Boolean(returnForRevisionDenied)}
                  title={returnForRevisionDenied}
                  onClick={onReturnForRevision}
                >
                  Trả lại để sửa
                </Button>
              </>
            )}

            {/* Mở lại ca đã duyệt: APPROVED -> READING (T9) */}
            {status === 'APPROVED' && can(user, 'study.reopen') && (
              <Button
                variant="danger"
                icon={<Refresh size={12} />}
                onClick={onReopenStudy}
              >
                Mở lại ca
              </Button>
            )}
          </>
        )}

        <Gated user={user} need="report.print" icon={<Printer size={12} />} onClick={onPrint}>In</Gated>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5 desktop:px-4 desktop:py-3">
        <Group>
          <Field label="Họ tên" value={row.patient.fullName} strong />
          <Field label="Năm sinh" value={formatDob(row.patient.dateOfBirth, row.patient.dobPrecision)} />
          <Field
            label="Tuổi"
            value={formatAge(row.patient)}
            hint={row.patient.ageApproximate ? 'Xấp xỉ vì ngày sinh chỉ có năm hoặc tháng' : undefined}
          />
          <Field label="Giới tính" value={genderLabel(row.patient.gender)} />
          <Field label="Mã bệnh nhân" value={row.patient.patientCode} />
          <Field label="Mã BHXH" value={dash(row.patient.socialInsuranceNo)} />
          <Field label="Địa chỉ" value={dash(row.patient.address)} multiline />
        </Group>

        <Group>
          <Field label="Mã phiếu" value={row.order.orderCode} />
          <Field label="Thời gian chỉ định" value={formatDateTime(row.order.orderedAt)} />
          <Field label="Bác sĩ chỉ định" value={row.order.orderingDoctorName} />
          <Field label="Khoa chỉ định" value={row.department?.name ?? '—'} />
          <Field label="Chỉ định" value={row.service.name} multiline />
          <Field label="Máy chụp" value={row.device?.name ?? '—'} />
          <Field
            label="Trạng thái ảnh"
            value={hasImage ? 'Đã nạp ảnh vào hồ sơ' : 'Chưa nạp ảnh chụp'}
            strong={hasImage}
            hint={row.study.studyInstanceUid ?? undefined}
          />
        </Group>

        {/*
          Ai dang giu ca. Khong co dong nay thi nut "Duyệt"/"Chốt đọc" bi khoa ma nguoi dung
          khong hieu vi sao — phai ro chuot vao nut moi doc duoc ly do.
        */}
        {(status === 'READING' || status === 'APPROVING') && (
          <Group>
            {status === 'READING' && (
              <Field
                label="Đang đọc"
                value={readingHolder?.fullName ?? '—'}
                hint={isReadingHolder ? undefined : 'Chỉ người đang giữ ca mới chốt đọc hoặc bỏ dở được'}
                strong={isReadingHolder}
              />
            )}
            {status === 'APPROVING' && (
              <>
                <Field label="Đã đọc" value={readingHolder?.fullName ?? '—'} />
                <Field
                  label="Đang duyệt"
                  value={approvingHolder?.fullName ?? '—'}
                  hint={isApprovingHolder ? undefined : 'Chỉ người đã mở duyệt mới duyệt hoặc trả lại được'}
                  strong={isApprovingHolder}
                />
              </>
            )}
          </Group>
        )}

        <Group>
          <Field label="Kỹ thuật" value={dash(technique)} multiline />
          <Field label="Mô tả" value={dash(report?.findings)} multiline />
          <Field label="Chẩn đoán" value={dash(report?.diagnosis ?? row.order.clinicalDiagnosis)} multiline />
          <Field label="Kết luận" value={dash(conclusion)} multiline />
          <Field label="Khuyến nghị" value={dash(report?.recommendation)} multiline />
        </Group>

        <div className="mt-4 text-right text-[11px] italic text-ink-4">
          {row.study.readingUser?.fullName ?? 'Người thực hiện'}
        </div>
      </div>
    </aside>
  )
}

/** Nút bị khóa khi vai trò không có quyền, tooltip nói rõ cần vai trò nào (IN-14). */
function Gated({ user, need, icon, onClick, children }: {
  user: AppUser
  need: Permission
  icon: React.ReactNode
  onClick: () => void
  children: React.ReactNode
}) {
  const allowed = can(user, need)
  return (
    <Button
      variant="outline"
      icon={icon}
      disabled={!allowed}
      title={allowed ? undefined : deniedReason(need)}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

function Group({ children }: { children: React.ReactNode }) {
  return <div className="mb-3 space-y-[5px] border-b border-line-soft pb-3 last:border-0">{children}</div>
}

function Field({ label, value, strong, multiline, hint }: {
  label: string
  value: string
  strong?: boolean
  multiline?: boolean
  hint?: string
}) {
  return (
    // `data-field` de bo kiem thu doc duoc gia tri theo nhan, khong phai do theo thu tu DOM.
    <div data-field={label} className="flex gap-2 text-[11.5px] leading-snug desktop:text-[12px]">
      <span className="w-[92px] shrink-0 text-ink-4 desktop:w-[104px]">{label}</span>
      <span className={multiline ? 'flex-1 break-words' : 'flex-1 truncate'} title={hint ?? value}>
        <span className={strong ? 'font-semibold text-ink' : 'text-ink-2'}>{value}</span>
      </span>
    </div>
  )
}
