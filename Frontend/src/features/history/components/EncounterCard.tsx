import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { SOURCE_LABEL } from '@/features/clinical/lib/snapshotEdit'
import { DataTable, DrugsView, LabsView, OverviewView, SOURCE_TONE, SurgeryView } from '@/features/clinical/components/ClinicalParts'
import { can, deniedReason } from '@/shared/lib/auth'
import { dash, formatDateTime, parseApiDate } from '@/shared/lib/format'
import type { AppUser, TimelineClinical, TimelineEncounter, TimelineReport, TimelineStudy } from '@/shared/lib/types'
import { Button, Tag, cx } from '@/shared/ui/controls'
import { Check, ChevronDown, ChevronUp, Eye, Lock, Pin, Stethoscope, User } from '@/shared/ui/Icon'
import { StatusChip } from '@/shared/ui/StatusChip'
import {
  CLINICAL_RESTRICTED_MESSAGE, REPORT_STATUS_META, bedLabel, encounterAnchorId, readClinical, reportDetailSections,
  studyHasImage,
} from '../lib/timeline'

/**
 * Một lần khám (= một chỉ định) trên timeline: thông tin chỉ định, các ca chụp kèm kết luận báo cáo
 * (mở rộng để xem mô tả/chẩn đoán/khuyến nghị) và khối thông tin lâm sàng (thu gọn mặc định).
 */
export function EncounterCard({ encounter, current, user, onViewImage }: {
  encounter: TimelineEncounter
  /** Lần khám đang được xem ở worklist: viền nổi bật và tự cuộn tới. */
  current: boolean
  user: AppUser | null
  onViewImage: (studyId: number) => void
}) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (current) ref.current?.scrollIntoView?.({ block: 'center' })
  }, [current])

  const inpatient = encounter.patientClass === 'INPATIENT'
  const bed = bedLabel(encounter)
  const d = parseApiDate(encounter.orderedAt)
  const pad = (n: number) => String(n).padStart(2, '0')
  const dateText = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
  const timeText = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  const meta: { label: string; value: string; icon: ReactNode }[] = [
    { label: 'Bác sĩ chỉ định', value: dash(encounter.orderingDoctorName), icon: <User size={16} /> },
    { label: 'Khoa chỉ định', value: dash(encounter.orderingDepartmentName), icon: <Stethoscope size={16} /> },
  ]
  if (bed) meta.push({ label: 'Buồng / giường', value: bed, icon: <Pin size={16} /> })

  return (
    <article
      ref={ref}
      id={encounterAnchorId(encounter.orderId)}
      aria-current={current ? 'true' : undefined}
      aria-label={`Lần khám ${formatDateTime(encounter.orderedAt)}`}
      className={cx(
        'flex flex-col overflow-hidden rounded-2xl border border-line-soft bg-white shadow-sm sm:flex-row',
        current && 'border-brand-500 ring-2 ring-brand-100',
      )}
    >
      <div className="flex w-full shrink-0 flex-col gap-2 bg-gradient-to-b from-brand-50 to-white p-3 sm:w-[150px] sm:p-4">
        <h3 className="text-[15px] font-bold leading-tight tabular-nums text-ink">
          <span className="block">{dateText}</span>
          <span className="block text-[20px]">{timeText}</span>
        </h3>
        <EncounterDone studies={encounter.studies} />
      </div>

      <div className="min-w-0 flex-1 border-t border-line-soft p-3 sm:border-l sm:border-t-0 sm:p-4">
        <header className="mb-3 flex flex-wrap items-center gap-2">
          <Tag tone={inpatient ? 'amber' : 'blue'}>{inpatient ? 'NỘI TRÚ' : 'NGOẠI TRÚ'}</Tag>
          {current && <Tag tone="green">ĐANG XEM</Tag>}
          <span className="flex-1" />
          <span className="text-[11.5px] tabular-nums text-ink-4">
            {encounter.orderCode}{encounter.visitCode ? ` · LSVV ${encounter.visitCode}` : ''}
          </span>
        </header>

        <dl className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:divide-x sm:divide-line-soft">
          {meta.map(m => (
            <div key={m.label} className="flex items-start gap-2.5 sm:px-3 sm:first:pl-0">
              <span className="mt-0.5 text-brand-600">{m.icon}</span>
              <div className="min-w-0">
                <dt className="text-[11.5px] text-ink-4">{m.label}</dt>
                <dd className="break-words text-[13px] font-semibold text-ink">{m.value}</dd>
              </div>
            </div>
          ))}
        </dl>

        <section className="mb-3 border-l-[3px] border-brand-500 pl-2.5">
          <h4 className="text-[12.5px] font-semibold text-ink">Chẩn đoán lâm sàng</h4>
          <p className="text-[13px] text-ink-2">{dash(encounter.clinicalDiagnosis)}</p>
        </section>

        <div className="border-t border-line-soft pt-3">
          <Section title={`CA CHỤP (${encounter.studies.length})`}>
            {encounter.studies.length === 0 ? (
              <div className="text-[11.5px] italic text-ink-4">Lần khám này chưa có ca chụp.</div>
            ) : (
              <ul className="space-y-2">
                {encounter.studies.map(s => (
                  <StudyItem key={s.studyId} study={s} user={user} onViewImage={onViewImage} />
                ))}
              </ul>
            )}
          </Section>

          <ClinicalBlock encounter={encounter} />
        </div>
      </div>
    </article>
  )
}

/** Chip tổng quát cho cột ngày: "Đã thực hiện" khi mọi ca đã chụp xong, ngược lại "Chưa thực hiện". */
function EncounterDone({ studies }: { studies: TimelineStudy[] }) {
  const done = studies.length > 0 && studies.every(s => s.completedAt || s.status === 'APPROVED')
  return (
    <span
      className={cx(
        'inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold',
        done ? 'bg-brand-50 text-brand-700' : 'bg-[#f3f4f6] text-ink-3',
      )}
    >
      <Check size={12} /> {done ? 'Đã thực hiện' : 'Chưa thực hiện'}
    </span>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-3 last:mb-0">
      <h4 className="mb-2 flex items-center gap-1.5 text-[12px] font-bold tracking-wide text-ink">{title}</h4>
      {children}
    </section>
  )
}

/* ---------------------------------------------------------------- Ca chụp + báo cáo */

function StudyItem({ study, user, onViewImage }: {
  study: TimelineStudy
  user: AppUser | null
  onViewImage: (studyId: number) => void
}) {
  const hasImage = studyHasImage(study.status, study.hasImage)
  const canView = can(user, 'study.viewImage')
  const viewDenied = !hasImage
    ? (study.status === 'SCHEDULED' || study.status === 'CANCELLED' ? 'Ca chưa có ảnh trong PACS' : 'Ca đã chụp nhưng PACS chưa có ảnh (dữ liệu mẫu)')
    : !canView ? deniedReason('study.viewImage') : undefined

  return (
    <li className="overflow-hidden rounded-xl border border-line-soft bg-[#f8fafc]">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 text-[11.5px]">
        <span className="font-semibold text-ink">{study.serviceName}</span>
        <Tag tone="gray">{study.modality}</Tag>
        <StatusChip status={study.status} />
        <span className="text-ink-4 tabular-nums">Accession {study.accessionNumber}</span>
        <span className="flex-1" />
        <span className="tabular-nums text-ink-4">
          {study.completedAt
            ? `Chụp xong ${formatDateTime(study.completedAt)}`
            : study.scheduledAt ? `Hẹn ${formatDateTime(study.scheduledAt)}` : ''}
        </span>
        <Button
          variant="outline"
          icon={<Eye size={12} />}
          disabled={Boolean(viewDenied)}
          title={viewDenied ?? 'Xem ảnh trong OHIF'}
          onClick={() => onViewImage(study.studyId)}
        >
          Xem ảnh
        </Button>
      </div>
      <div className="border-t border-line-soft bg-white px-3 py-2">
        <ReportSummary report={study.report} cancelled={study.status === 'CANCELLED'} />
      </div>
    </li>
  )
}

function ReportSummary({ report, cancelled }: { report: TimelineReport | null; cancelled: boolean }) {
  const [open, setOpen] = useState(false)
  const detailId = useId()

  if (!report) {
    return <div className="text-[11.5px] italic text-ink-4">{cancelled ? 'Ca đã hủy, không có báo cáo.' : 'Chưa có báo cáo.'}</div>
  }
  const meta = REPORT_STATUS_META[report.status]
  const details = reportDetailSections(report)
  const conclusion = report.conclusion?.trim()

  return (
    <div className="text-[11.5px]">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <Tag tone={meta.tone}>{meta.label}</Tag>
        <span className="text-ink-3">Báo cáo phiên bản {report.version}</span>
        <span className="text-ink-4">
          {report.approvedAt ? `· duyệt ${formatDateTime(report.approvedAt)}` : `· tạo ${formatDateTime(report.createdAt)}`}
        </span>
      </div>
      <div className="flex gap-2 leading-relaxed">
        <span className="w-[72px] shrink-0 text-ink-4">Kết luận</span>
        {conclusion
          ? <span className="min-w-0 flex-1 whitespace-pre-wrap font-medium text-ink">{conclusion}</span>
          : <span className="italic text-ink-4">Chưa có kết luận</span>}
      </div>
      {details.length > 0 && (
        <>
          <div className="mt-1.5">
            <Button
              variant="ghost"
              icon={open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              aria-expanded={open}
              aria-controls={detailId}
              onClick={() => setOpen(o => !o)}
            >
              {open ? 'Thu gọn báo cáo' : 'Xem chi tiết báo cáo'}
            </Button>
          </div>
          {open && (
            <dl id={detailId} className="mt-2 space-y-1.5 rounded-md border border-line-soft bg-white px-3 py-2">
              {details.map(d => (
                <div key={d.label} className="flex gap-2 leading-relaxed">
                  <dt className="w-[72px] shrink-0 text-ink-4">{d.label}</dt>
                  <dd className="min-w-0 flex-1 whitespace-pre-wrap text-ink-2">{d.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- Thông tin lâm sàng */

function ClinicalBlock({ encounter }: { encounter: TimelineEncounter }) {
  if (encounter.clinicalRestricted) {
    return (
      <Section title="THÔNG TIN LÂM SÀNG">
        <div
          role="note"
          className="flex items-center gap-2 rounded-lg border border-[#f6e0b5] bg-[#fef6e0] px-3 py-2.5 text-[12px] text-[#92400e]"
        >
          <Lock size={13} className="shrink-0" />
          <span>{CLINICAL_RESTRICTED_MESSAGE}</span>
        </div>
      </Section>
    )
  }
  if (!encounter.clinical) {
    return (
      <Section title="THÔNG TIN LÂM SÀNG">
        <div className="text-[11.5px] italic text-ink-4">Chỉ định này chưa có dữ liệu lâm sàng.</div>
      </Section>
    )
  }
  return <ClinicalDetails clinical={encounter.clinical} />
}

function ClinicalDetails({ clinical }: { clinical: TimelineClinical }) {
  const [open, setOpen] = useState(false)
  const detailId = useId()
  const data = readClinical(clinical)

  const counts = [
    `Tổng quan ${Object.keys(data.overview).length} mục`,
    `Xét nghiệm ${data.labs.length}`,
    `Thuốc/vật tư ${data.drugs.length}`,
    `Phẫu thuật ${data.surgery.length}`,
  ].join(' · ')

  return (
    <Section title="THÔNG TIN LÂM SÀNG">
      <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-ink-3">
        <Tag tone={SOURCE_TONE[clinical.source]}>{SOURCE_LABEL[clinical.source]}</Tag>
        <span>Phiên bản {clinical.versionNo}</span>
        <span className="text-ink-4">
          {clinical.updatedAt
            ? `· cập nhật ${formatDateTime(clinical.updatedAt)} bởi ${clinical.updatedBy ?? '—'}`
            : '· chưa chỉnh sửa trong RIS'}
        </span>
        <span className="flex-1" />
        {!data.empty && (
          <Button
            variant="ghost"
            icon={open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            aria-expanded={open}
            aria-controls={detailId}
            onClick={() => setOpen(o => !o)}
          >
            {open ? 'Thu gọn' : 'Xem thông tin lâm sàng'}
          </Button>
        )}
      </div>

      {data.empty && <div className="mt-1.5 text-[11.5px] italic text-ink-4">Chưa có nội dung lâm sàng.</div>}
      {!data.empty && !open && <div className="mt-1 text-[11px] text-ink-4">{counts}</div>}

      {!data.empty && open && (
        <div id={detailId} className="mt-2 space-y-3 rounded-md border border-line-soft bg-white px-3 py-3">
          {Object.keys(data.overview).length > 0 && (
            <SubSection title="Tổng quan khám"><OverviewView overview={data.overview} /></SubSection>
          )}
          {data.labs.length > 0 && <SubSection title="Xét nghiệm"><LabsView labs={data.labs} /></SubSection>}
          {data.functional.length > 0 && (
            <SubSection title="Chẩn đoán chức năng">
              <DataTable
                headers={['Dịch vụ', 'Kết quả']}
                rows={data.functional.map(f => [f.ten_dich_vu, f.ket_qua])}
              />
            </SubSection>
          )}
          {data.drugs.length > 0 && <SubSection title="Đơn thuốc / vật tư"><DrugsView drugs={data.drugs} /></SubSection>}
          {data.surgery.length > 0 && <SubSection title="Phẫu thuật / thủ thuật"><SurgeryView surgery={data.surgery} /></SubSection>}
        </div>
      )}
    </Section>
  )
}

function SubSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold text-ink-3">{title}</div>
      {children}
    </div>
  )
}
