import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { SOURCE_LABEL } from '@/features/clinical/lib/snapshotEdit'
import { DataTable, DrugsView, LabsView, OverviewView, SOURCE_TONE, SurgeryView } from '@/features/clinical/components/ClinicalParts'
import { can, deniedReason } from '@/shared/lib/auth'
import { dash, formatDateTime } from '@/shared/lib/format'
import type { AppUser, TimelineClinical, TimelineEncounter, TimelineReport, TimelineStudy } from '@/shared/lib/types'
import { Button, Tag, cx } from '@/shared/ui/controls'
import { ChevronDown, ChevronUp, Eye, Lock } from '@/shared/ui/Icon'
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
  const meta: [string, string][] = [
    ['Bác sĩ chỉ định', dash(encounter.orderingDoctorName)],
    ['Khoa chỉ định', dash(encounter.orderingDepartmentName)],
    ['Chẩn đoán lâm sàng', dash(encounter.clinicalDiagnosis)],
  ]
  if (bed) meta.push(['Buồng / giường', bed])

  return (
    <article
      ref={ref}
      id={encounterAnchorId(encounter.orderId)}
      aria-current={current ? 'true' : undefined}
      aria-label={`Lần khám ${formatDateTime(encounter.orderedAt)}`}
      className={cx('card p-3.5', current && 'border-brand-500 ring-2 ring-brand-100')}
    >
      <header className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="text-[12.5px] font-bold tabular-nums text-ink">{formatDateTime(encounter.orderedAt)}</h3>
        <Tag tone={inpatient ? 'amber' : 'blue'}>{inpatient ? 'NỘI TRÚ' : 'NGOẠI TRÚ'}</Tag>
        {current && <Tag tone="green">ĐANG XEM</Tag>}
        <span className="flex-1" />
        <span className="text-[11px] tabular-nums text-ink-4">
          {encounter.orderCode}{encounter.visitCode ? ` · LSVV ${encounter.visitCode}` : ''}
        </span>
      </header>

      <dl className="mb-3 grid grid-cols-1 gap-x-4 gap-y-1 text-[11.5px] md:grid-cols-2">
        {meta.map(([k, v]) => (
          <div key={k} className="flex gap-2">
            <dt className="w-[116px] shrink-0 text-ink-4">{k}</dt>
            <dd className="min-w-0 flex-1 break-words text-ink-2">{v}</dd>
          </div>
        ))}
      </dl>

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
    </article>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-3 last:mb-0">
      <h4 className="mb-1.5 text-[11px] font-bold tracking-wide text-[#1e3a6b]">{title}</h4>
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
  const hasImage = studyHasImage(study.status)
  const canView = can(user, 'study.viewImage')
  const viewDenied = !hasImage ? 'Ca chưa có ảnh trong PACS' : !canView ? deniedReason('study.viewImage') : undefined

  return (
    <li className="overflow-hidden rounded-md border border-line-soft">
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
      <div className="border-t border-line-soft bg-[#fafbfd] px-3 py-2">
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
          className="flex items-center gap-2 rounded-md border border-[#f6e0b5] bg-[#fdf9ef] px-3 py-2 text-[11.5px] text-[#92400e]"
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
