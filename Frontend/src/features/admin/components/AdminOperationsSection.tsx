import { useMemo, useState } from 'react'
import { transitionStudy } from '@/features/studies/api/studiesApi'
import { ApiError } from '@/shared/api/http'
import { formatDateTime } from '@/shared/lib/format'
import { useSystemConfig } from '@/shared/lib/systemConfig'
import type { StudyStatus, WorklistRow } from '@/shared/lib/types'
import { StatusChip } from '@/shared/ui/StatusChip'
import { useToast } from '@/shared/ui/Toast'
import { Button, EmptyState, Input, Modal, Tag, Textarea, cx } from '@/shared/ui/controls'
import { Check, Lock, Refresh, Warning } from '@/shared/ui/Icon'

export type OperationsSubTab = 'locks' | 'reopen' | 'scheduled'

interface Props {
  initialTab?: OperationsSubTab
  allStudies: WorklistRow[]
  onChanged: () => void
}

interface PendingAction {
  row: WorklistRow
  toStatus: StudyStatus
  code: 'T2' | 'T4' | 'T9' | 'T10'
  title: string
  description: string
  requireReason: boolean
}

export function AdminOperationsSection({ initialTab = 'locks', allStudies, onChanged }: Props) {
  const { config } = useSystemConfig()
  const toast = useToast()
  const [tab, setTab] = useState<OperationsSubTab>(initialTab)
  const [search, setSearch] = useState('')
  const [action, setAction] = useState<PendingAction | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  const matchSearch = (r: WorklistRow) => {
    const q = search.trim().toLowerCase()
    if (!q) return true
    return r.study.accessionNumber.toLowerCase().includes(q)
      || r.patient.patientCode.toLowerCase().includes(q)
      || r.patient.fullName.toLowerCase().includes(q)
      || r.service.name.toLowerCase().includes(q)
  }

  const readingRows = useMemo(
    () => allStudies.filter(r => r.study.status === 'READING' && matchSearch(r)),
    [allStudies, search],
  )
  const approvingRows = useMemo(
    () => allStudies.filter(r => r.study.status === 'APPROVING' && matchSearch(r)),
    [allStudies, search],
  )
  const approvedRows = useMemo(
    () => allStudies.filter(r => r.study.status === 'APPROVED' && matchSearch(r)),
    [allStudies, search],
  )
  const scheduledRows = useMemo(
    () => allStudies.filter(r => r.study.status === 'SCHEDULED' && matchSearch(r)),
    [allStudies, search],
  )

  const openAction = (next: PendingAction) => {
    setReason('')
    setAction(next)
  }

  const executeAction = async () => {
    if (!action) return
    if (action.requireReason && !reason.trim()) {
      toast.error('Bắt buộc nhập lý do', ['Mọi thao tác ngoại lệ quản trị (T4, T9, T10) phải ghi rõ lý do để lưu audit_log.'])
      return
    }
    setBusy(true)
    try {
      await transitionStudy(action.row.study.id, action.toStatus, reason.trim() || null)
      toast.success(`Đã thực hiện ${action.code} cho ca ${action.row.study.accessionNumber}`)
      setAction(null)
      onChanged()
    } catch (err) {
      toast.error(`Thao tác ${action.code} thất bại`, [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap rounded-md border border-line bg-white p-0.5">
          <button
            type="button"
            onClick={() => setTab('locks')}
            className={cx(
              'rounded px-3 py-1 text-[12px] font-medium transition-colors',
              tab === 'locks' ? 'bg-brand-600 text-white' : 'text-ink-3 hover:text-ink',
            )}
          >
            Khóa mềm đang giữ ({readingRows.length + approvingRows.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('reopen')}
            className={cx(
              'rounded px-3 py-1 text-[12px] font-medium transition-colors',
              tab === 'reopen' ? 'bg-brand-600 text-white' : 'text-ink-3 hover:text-ink',
            )}
          >
            Mở lại ca đã duyệt · T9 ({approvedRows.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('scheduled')}
            className={cx(
              'rounded px-3 py-1 text-[12px] font-medium transition-colors',
              tab === 'scheduled' ? 'bg-brand-600 text-white' : 'text-ink-3 hover:text-ink',
            )}
          >
            Ca chờ chụp / Hủy ca · T10 ({scheduledRows.length})
          </button>
        </div>

        <div className="w-72">
          <Input
            withSearchIcon
            placeholder="Tìm mã hồ sơ, mã BN, họ tên…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
      </div>

      {tab === 'locks' && (
        <div className="space-y-3">
          {/* READING locks — Admin can release T4 */}
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line bg-[#fafbfc] px-3.5 py-2.5">
              <div>
                <div className="text-[12.5px] font-semibold text-ink">Ca đang giữ khóa đọc (READING — US-ADMIN-06)</div>
                <div className="text-[11px] text-ink-4">
                  Giải phóng khóa mềm (T4: READING → UNREAD) khi bác sĩ CĐHA nghỉ đột xuất hoặc treo phiên quá {config.softLockWarnMinutes} phút.
                </div>
              </div>
              <Tag tone={readingRows.length > 0 ? 'amber' : 'green'}>{readingRows.length} ca</Tag>
            </div>

            {readingRows.length === 0 ? (
              <EmptyState icon={<Check size={16} />} title="Không có ca READING nào đang giữ khóa" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-line bg-[#f8fafc] text-[11px] font-semibold uppercase text-ink-3">
                      <th className="px-3 py-2">Mã hồ sơ</th>
                      <th className="px-3 py-2">Bệnh nhân</th>
                      <th className="px-3 py-2">Dịch vụ / Modality</th>
                      <th className="px-3 py-2">Người giữ khóa đọc</th>
                      <th className="px-3 py-2">Hoàn thành chụp</th>
                      <th className="px-3 py-2 text-right">Can thiệp Admin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {readingRows.map(r => (
                      <tr key={r.study.id} className="hover:bg-line-soft/50">
                        <td className="px-3 py-2 font-mono font-semibold text-ink">{r.study.accessionNumber}</td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-ink">{r.patient.fullName}</div>
                          <div className="font-mono text-[10.5px] text-ink-4">{r.patient.patientCode}</div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="text-ink-2">{r.service.name}</div>
                          <Tag tone="blue">{r.service.modality}</Tag>
                        </td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1 font-medium text-[#b45309]">
                            <Lock size={12} /> {r.study.readingUser?.fullName ?? 'Không rõ'}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-ink-3">
                          {formatDateTime(r.study.completedAt ?? r.study.scheduledAt)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            variant="danger"
                            onClick={() => openAction({
                              row: r,
                              toStatus: 'UNREAD',
                              code: 'T4',
                              title: `Giải phóng khóa đọc ca ${r.study.accessionNumber}`,
                              description: `Trả ca của bệnh nhân ${r.patient.fullName} từ READING (đang giữ bởi ${r.study.readingUser?.fullName ?? 'BS'}) về hàng đợi UNREAD để bác sĩ khác tiếp nhận.`,
                              requireReason: true,
                            })}
                          >
                            Giải phóng khóa (T4)
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* APPROVING locks — Monitor only per D15 */}
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line bg-[#fafbfc] px-3.5 py-2.5">
              <div>
                <div className="text-[12.5px] font-semibold text-ink">Giám sát ca đang chờ ký duyệt (APPROVING)</div>
                <div className="text-[11px] text-ink-4">
                  Theo quy tắc phân tách nhiệm vụ D15, ADMIN chỉ giám sát SLA — quyết định duyệt (T7) hoặc trả lại (T8) thuộc về bác sĩ duyệt đang giữ ca.
                </div>
              </div>
              <Tag tone="blue">{approvingRows.length} ca</Tag>
            </div>

            {approvingRows.length === 0 ? (
              <EmptyState icon={<Check size={16} />} title="Không có ca nào đang ở trạng thái APPROVING" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-line bg-[#f8fafc] text-[11px] font-semibold uppercase text-ink-3">
                      <th className="px-3 py-2">Mã hồ sơ</th>
                      <th className="px-3 py-2">Bệnh nhân</th>
                      <th className="px-3 py-2">BS đọc</th>
                      <th className="px-3 py-2">BS đang giữ khóa duyệt</th>
                      <th className="px-3 py-2">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {approvingRows.map(r => (
                      <tr key={r.study.id} className="hover:bg-line-soft/50">
                        <td className="px-3 py-2 font-mono font-semibold text-ink">{r.study.accessionNumber}</td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-ink">{r.patient.fullName}</div>
                          <div className="font-mono text-[10.5px] text-ink-4">{r.patient.patientCode}</div>
                        </td>
                        <td className="px-3 py-2 text-ink-2">{r.study.readingUser?.fullName ?? '—'}</td>
                        <td className="px-3 py-2 font-medium text-brand-700">{r.study.approvingUser?.fullName ?? '—'}</td>
                        <td className="px-3 py-2"><StatusChip status={r.study.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'reopen' && (
        <div className="card overflow-hidden">
          <div className="border-b border-line bg-[#fafbfc] px-3.5 py-2.5">
            <div className="text-[12.5px] font-semibold text-ink">Mở lại ca đã duyệt để đính chính (T9 — US-ADMIN-01)</div>
            <div className="text-[11px] text-ink-4">
              Chuyển APPROVED → READING, tự động tạo báo cáo phiên bản mới (version + 1) và bảo toàn nguyên vẹn bản đã duyệt cũ.
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-line bg-[#f8fafc] text-[11px] font-semibold uppercase text-ink-3">
                  <th className="px-3 py-2">Mã hồ sơ</th>
                  <th className="px-3 py-2">Bệnh nhân</th>
                  <th className="px-3 py-2">Dịch vụ</th>
                  <th className="px-3 py-2">Kết luận hiện hành</th>
                  <th className="px-3 py-2">BS đọc / duyệt</th>
                  <th className="px-3 py-2 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {approvedRows.map(r => (
                  <tr key={r.study.id} className="hover:bg-line-soft/50">
                    <td className="px-3 py-2 font-mono font-semibold text-ink">{r.study.accessionNumber}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-ink">{r.patient.fullName}</div>
                      <div className="font-mono text-[10.5px] text-ink-4">{r.patient.patientCode}</div>
                    </td>
                    <td className="px-3 py-2 text-ink-2">{r.service.name}</td>
                    <td className="max-w-[260px] truncate px-3 py-2 text-ink-3" title={r.reportSummary?.conclusion ?? ''}>
                      {r.reportSummary?.conclusion ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-ink-3">
                      <div>Đọc: {r.study.readingUser?.fullName ?? '—'}</div>
                      <div>Duyệt: {r.study.approvingUser?.fullName ?? '—'}</div>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Button
                        variant="outline"
                        icon={<Refresh size={12} />}
                        onClick={() => openAction({
                          row: r,
                          toStatus: 'READING',
                          code: 'T9',
                          title: `Mở lại ca đã duyệt ${r.study.accessionNumber}`,
                          description: `Chuyển ca đã duyệt của ${r.patient.fullName} về READING để đính chính. Phiên bản báo cáo mới sẽ được sinh tự động.`,
                          requireReason: true,
                        })}
                      >
                        Mở lại ca (T9)
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'scheduled' && (
        <div className="card overflow-hidden">
          <div className="border-b border-line bg-[#fafbfc] px-3.5 py-2.5">
            <div className="text-[12.5px] font-semibold text-ink">Ca chờ chụp tồn đọng (SCHEDULED — Hủy ca T10 / Nhận ảnh T2)</div>
            <div className="text-[11px] text-ink-4">
              Chỉ được hủy (T10) đối với ca chưa phát sinh ảnh DICOM (study_instance_uid rỗng). Ca đã gắn ảnh chỉ có thể xác nhận nhận ảnh (T2).
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-line bg-[#f8fafc] text-[11px] font-semibold uppercase text-ink-3">
                  <th className="px-3 py-2">Mã hồ sơ</th>
                  <th className="px-3 py-2">Bệnh nhân</th>
                  <th className="px-3 py-2">Dịch vụ / Máy</th>
                  <th className="px-3 py-2">Lên lịch lúc</th>
                  <th className="px-3 py-2">Ảnh DICOM</th>
                  <th className="px-3 py-2 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {scheduledRows.map(r => {
                  const hasImage = Boolean(r.study.studyInstanceUid)
                  return (
                    <tr key={r.study.id} className="hover:bg-line-soft/50">
                      <td className="px-3 py-2 font-mono font-semibold text-ink">{r.study.accessionNumber}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-ink">{r.patient.fullName}</div>
                        <div className="font-mono text-[10.5px] text-ink-4">{r.patient.patientCode}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-ink-2">{r.service.name}</div>
                        <div className="text-[10.5px] text-ink-4">{r.device?.name ?? 'Chưa phân máy'}</div>
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-ink-3">{formatDateTime(r.study.scheduledAt)}</td>
                      <td className="px-3 py-2">
                        <Tag tone={hasImage ? 'green' : 'gray'}>{hasImage ? 'Đã có UID ảnh' : 'Chưa có ảnh'}</Tag>
                      </td>
                      <td className="px-3 py-2 text-right">
                        {hasImage ? (
                          <Button
                            variant="outline"
                            onClick={() => openAction({
                              row: r,
                              toStatus: 'UNREAD',
                              code: 'T2',
                              title: `Xác nhận PACS đã nhận đủ ảnh (${r.study.accessionNumber})`,
                              description: 'Chuyển ca sang hàng đợi UNREAD cho bác sĩ CĐHA tiếp nhận đọc.',
                              requireReason: false,
                            })}
                          >
                            Xác nhận nhận ảnh (T2)
                          </Button>
                        ) : (
                          <Button
                            variant="danger"
                            onClick={() => openAction({
                              row: r,
                              toStatus: 'CANCELLED',
                              code: 'T10',
                              title: `Hủy ca chờ chụp ${r.study.accessionNumber}`,
                              description: `Hủy vĩnh viễn ca chưa chụp của bệnh nhân ${r.patient.fullName}. Trạng thái CANCELLED không thể đảo ngược.`,
                              requireReason: true,
                            })}
                          >
                            Hủy ca (T10)
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {action && (
        <Modal
          open
          onClose={() => setAction(null)}
          title={action.title}
          icon={<Warning size={15} className="text-[#b45309]" />}
          width={480}
          footer={(
            <>
              <Button variant="ghost" onClick={() => setAction(null)}>Hủy</Button>
              <Button variant={action.code === 'T2' ? 'primary' : 'danger'} onClick={() => void executeAction()} disabled={busy}>
                {busy ? 'Đang xử lý…' : `Xác nhận ${action.code}`}
              </Button>
            </>
          )}
        >
          <div className="space-y-3 text-[12px]">
            <p className="leading-relaxed text-ink-2">{action.description}</p>
            <label className="block">
              <div className="mb-1 text-ink-3">
                Lý do thực hiện {action.requireReason ? '*' : '(tùy chọn)'}
              </div>
              <Textarea
                rows={3}
                autoFocus
                placeholder="Ghi rõ nguyên nhân nghiệp vụ để lưu vào lịch sử trạng thái và audit_log…"
                value={reason}
                onChange={e => setReason(e.target.value)}
              />
            </label>
          </div>
        </Modal>
      )}
    </div>
  )
}
