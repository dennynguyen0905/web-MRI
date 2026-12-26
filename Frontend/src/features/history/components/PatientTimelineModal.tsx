import { type ReactNode, useEffect, useMemo, useRef } from 'react'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { openStudyViewer } from '@/features/studies/api/viewerApi'
import type { ApiError } from '@/shared/api/http'
import { dash, formatAge, formatDob, genderLabel } from '@/shared/lib/format'
import type { Patient, PatientTimeline } from '@/shared/lib/types'
import { Button, EmptyState, Modal } from '@/shared/ui/controls'
import { Calendar, Clock, FileText, Folder, Phone, Pin, Refresh, User, Warning } from '@/shared/ui/Icon'
import { useToast } from '@/shared/ui/Toast'
import { usePatientTimeline } from '../hooks/usePatientTimeline'
import { groupByMonth, timelineStats } from '../lib/timeline'
import { EncounterCard } from './EncounterCard'

/**
 * Màn "Lịch sử khám" của một bệnh nhân (IN-27): timeline dọc, mỗi lần khám (chỉ định) là một thẻ gồm thông tin
 * chỉ định, ca chụp kèm kết luận báo cáo và thông tin lâm sàng. Chỉ đọc. Nguồn: `GET /patients/{id}/timeline`.
 *
 * Quyền mở modal (`patient.history`) do nơi gọi kiểm trước; nút "Xem ảnh" tự kiểm `study.viewImage`.
 * Dữ liệu lâm sàng của chỉ định không phải của mình (CLINICIAN, D34) được backend giấu, modal chỉ báo "không có quyền".
 */
export function PatientTimelineModal({ open, onClose, patientId, currentOrderId = null }: {
  open: boolean
  onClose: () => void
  patientId: number | null
  /** Chỉ định đang xem ở worklist → đánh dấu "ĐANG XEM" và cuộn tới. */
  currentOrderId?: number | null
}) {
  const timeline = usePatientTimeline(patientId, open)

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Lịch sử khám"
      icon={<Clock size={14} className="text-brand-600" />}
      width={980}
      bodyClass="bg-app p-3 desktop:p-4"
      footer={(
        <>
          <Button variant="ghost" icon={<Refresh size={12} />} onClick={timeline.reload} disabled={timeline.loading}>
            Tải lại
          </Button>
          <Button variant="outline" onClick={onClose}>Đóng</Button>
        </>
      )}
    >
      <TimelineBody
        loading={timeline.loading}
        error={timeline.error}
        data={timeline.data}
        currentOrderId={currentOrderId}
        onRetry={timeline.reload}
      />
    </Modal>
  )
}

function TimelineBody({ loading, error, data, currentOrderId, onRetry }: {
  loading: boolean
  error: ApiError | null
  data: PatientTimeline | null
  currentOrderId: number | null
  onRetry: () => void
}) {
  const { user } = useAuth()
  const toast = useToast()
  const rootRef = useRef<HTMLDivElement>(null)

  // Đưa focus vào hộp thoại ngay khi mở để bàn phím và trình đọc màn hình bắt đầu từ bên trong
  // hộp thoại (Modal chung không tự focus).
  useEffect(() => { rootRef.current?.focus() }, [])

  const groups = useMemo(() => groupByMonth(data?.encounters ?? []), [data])
  const stats = useMemo(() => timelineStats(data?.encounters ?? []), [data])

  return (
    <div ref={rootRef} tabIndex={-1} className="outline-none" aria-busy={loading}>
      {loading && !data && (
        <div role="status" className="card p-6 text-center text-[12px] text-ink-4">Đang tải lịch sử khám…</div>
      )}

      {error && (
        <div role="alert" className="card flex flex-col items-center gap-2 p-6 text-center">
          <Warning size={18} className="text-[#c81e1e]" />
          <div className="text-[12.5px] font-semibold text-ink-2">
            {error.status === 404 ? 'Không tìm thấy bệnh nhân' : 'Không tải được lịch sử khám'}
          </div>
          <div className="max-w-[420px] text-[11.5px] text-ink-4">{error.message}</div>
          <Button variant="outline" icon={<Refresh size={12} />} onClick={onRetry}>Thử lại</Button>
        </div>
      )}

      {data && (
        <>
          <PatientHeader patient={data.patient} encounters={stats.encounters} studies={stats.studies} />

          {data.encounters.length === 0 ? (
            <div className="card flex">
              <EmptyState
                title="Bệnh nhân chưa có lần khám nào"
                hint="Khi có chỉ định chụp đầu tiên, lần khám sẽ hiện ở đây."
                icon={<FileText size={16} />}
              />
            </div>
          ) : (
            <div>
              {groups.map(g => (
                <section key={g.key} aria-label={g.label} className="mb-4 last:mb-0">
                  <h2 className="mb-3 flex items-center gap-2 text-[13px] font-bold uppercase tracking-wide text-ink-3"><span aria-hidden="true" className="h-4 w-1 rounded-full bg-brand-500" />{g.label}</h2>
                  <ol className="space-y-4">
                    {g.encounters.map(e => (
                      <li key={e.orderId} className="relative">
                        <EncounterCard
                          encounter={e}
                          current={e.orderId === currentOrderId}
                          user={user}
                          onViewImage={studyId => void openStudyViewer(studyId, toast)}
                        />
                      </li>
                    ))}
                  </ol>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function PatientHeader({ patient, encounters, studies }: { patient: Patient; encounters: number; studies: number }) {
  const left: [string, string, ReactNode][] = [
    ['Mã bệnh nhân', patient.patientCode, <Folder key="i" size={15} />],
    ['Tuổi', formatAge(patient), <Calendar key="i" size={15} />],
    ['Mã BHXH', dash(patient.socialInsuranceNo), <FileText key="i" size={15} />],
    ['Địa chỉ', dash(patient.address), <Pin key="i" size={15} />],
  ]
  const right: [string, string, ReactNode][] = [
    ['Năm sinh', formatDob(patient.dateOfBirth, patient.dobPrecision), <Calendar key="i" size={15} />],
    ['Giới tính', genderLabel(patient.gender), <User key="i" size={15} />],
    ['Điện thoại', dash(patient.phone), <Phone key="i" size={15} />],
  ]
  const col = (rows: [string, string, ReactNode][]) => (
    <dl className="space-y-2">
      {rows.map(([k, v, icon]) => (
        <div key={k} className="flex items-start gap-2.5">
          <span className="mt-0.5 text-ink-4">{icon}</span>
          <dt className="w-[100px] shrink-0 text-[12.5px] text-ink-4">{k}</dt>
          <dd className="min-w-0 flex-1 break-words text-[14px] font-semibold text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  )
  return (
    <section className="mb-5 rounded-2xl border border-line-soft bg-gradient-to-br from-white to-brand-50 p-5 shadow-sm" aria-label="Thông tin bệnh nhân">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-[20px] font-bold text-ink">{patient.fullName}</h2>
        <span className="flex-1" />
        <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-[12px] font-semibold text-brand-700 ring-1 ring-brand-100">
          <Clock size={13} />
          {encounters} lần khám · {studies} ca chụp
        </span>
      </div>
      <div className="grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2 md:divide-x md:divide-line-soft">
        {col(left)}
        <div className="md:pl-8">{col(right)}</div>
      </div>
    </section>
  )
}
