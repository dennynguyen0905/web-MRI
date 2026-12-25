import { useEffect, useState } from 'react'
import { fetchCurrentReport } from '@/features/reports/api/reportApi'
import { isMockMode } from '@/shared/api/client'
import { useAsync } from '@/shared/hooks/useAsync'
import type { AppUser, WorklistRow } from '@/shared/lib/types'
import { Button, Checkbox, Modal, cx } from '@/shared/ui/controls'
import { Download, Printer, Warning } from '@/shared/ui/Icon'
import { useToast } from '@/shared/ui/Toast'
import { PRINT_SECTIONS, type PrintSection } from '../api/printApi'
import {
  type PrintJob, type PrintResult, REPORT_NOT_APPROVED, ReportNotApprovedError, downloadFromServer, printInBrowser,
} from '../lib/printFlow'

/**
 * In phiếu kết quả của một bệnh nhân (Task 5).
 *
 * **Kết quả chẩn đoán hình ảnh** là dữ liệu thật của RIS và chỉ in được khi báo cáo hiện hành đã duyệt; bốn phần
 * còn lại đọc từ `clinical_snapshot` (`01-scope.md` mục 3.3). Mỗi phần được chọn in ra **một tờ/một file riêng**.
 *
 * Trạng thái báo cáo tải lúc mở hộp thoại chỉ để khóa lựa chọn cho đúng; lúc bấm in, `lib/printFlow` lấy lại dữ liệu
 * từ máy chủ và máy chủ tự kiểm lần nữa.
 */
export function PrintModal({ open, onClose, row, user }: {
  open: boolean
  onClose: () => void
  row: WorklistRow | null
  user: AppUser
}) {
  const [selected, setSelected] = useState<Set<PrintSection>>(new Set(['FUNCTIONAL']))
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const [error, setError] = useState<string | null>(null)

  const studyId = row?.study.id ?? null

  const report = useAsync(
    signal => fetchCurrentReport(studyId!, signal),
    [studyId],
    { enabled: open && studyId != null },
  )

  useEffect(() => {
    if (open) setError(null)
  }, [open, studyId])

  if (!open || !row) return null

  const reportReady = !report.loading && report.error == null
  const approved = reportReady && report.data?.status === 'APPROVED'
  const lockReason = approved ? undefined
    : report.loading ? 'Đang kiểm tra trạng thái báo cáo…'
      : report.error != null ? 'Không kiểm tra được trạng thái báo cáo'
        : REPORT_NOT_APPROVED

  const allSelected = PRINT_SECTIONS.every(s => selected.has(s.key))
  const isLocked = (key: PrintSection) => key === 'FUNCTIONAL' && !approved
  const isChecked = (key: PrintSection) => selected.has(key) && !isLocked(key)
  const sections = PRINT_SECTIONS.filter(s => isChecked(s.key)).map(s => s.key)
  // "Chọn tất cả" khi báo cáo chưa duyệt: vẫn gửi đủ năm phần để lần in báo rõ tờ nào bị bỏ lại.
  const requested = allSelected ? PRINT_SECTIONS.map(s => s.key) : sections

  const toggle = (key: PrintSection) =>
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const toggleAll = () => setSelected(new Set(allSelected ? [] : PRINT_SECTIONS.map(s => s.key)))

  const run = async (action: (job: PrintJob) => Promise<PrintResult>, done: string, failed: string) => {
    setBusy(true)
    setError(null)
    try {
      const { printed, reportSkipped } = await action({
        patientId: row.patient.id,
        studyId: row.study.id,
        sections: requested,
        printedBy: user.fullName,
      })
      toast.success(done, [`${printed.length} phiếu — ${row.patient.fullName}`])
      if (reportSkipped) {
        setError(`Tờ Kết quả chẩn đoán hình ảnh chưa in được: báo cáo chưa được duyệt. Các phần còn lại vẫn in bình thường.`)
        report.reload()
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : failed
      setError(message)
      toast.error(failed, [message])
      // Báo cáo vừa bị mở lại sau khi hộp thoại hiện: tải lại để khóa đúng lựa chọn.
      if (err instanceof ReportNotApprovedError) report.reload()
    } finally {
      setBusy(false)
    }
  }

  const handleBrowserPrint = () => run(printInBrowser, 'Đã mở hộp thoại in', 'Không in được phiếu')
  const handleServerPdf = () => run(downloadFromServer, 'Đã tải phiếu PDF', 'Không tải được phiếu PDF')

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="In phiếu kết quả"
      icon={<Printer size={14} className="text-brand-600" />}
      width={520}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Đóng</Button>
          <Button
            variant="outline"
            icon={<Download size={12} />}
            disabled={busy || report.loading || sections.length === 0 || isMockMode}
            title={isMockMode ? 'Cần backend thật (VITE_API_MODE=live) để dựng PDF phía máy chủ' : undefined}
            onClick={handleServerPdf}
          >
            Tải PDF từ máy chủ
          </Button>
          <Button
            icon={<Printer size={12} />}
            disabled={busy || report.loading || sections.length === 0}
            onClick={handleBrowserPrint}
          >
            In / Lưu PDF
          </Button>
        </>
      }
    >
      <div className="mb-3 rounded-md bg-line-soft px-3 py-2 text-[11.5px]">
        <span className="font-semibold text-ink">{row.patient.fullName}</span>
        <span className="text-ink-3"> · {row.patient.patientCode} · Mã phiếu {row.order.orderCode}</span>
      </div>

      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span className="section-label">Chọn nội dung cần in — mỗi mục là một tờ riêng</span>
        <Checkbox checked={allSelected} onChange={toggleAll} label="Chọn tất cả" />
      </div>

      <div className="space-y-1">
        {PRINT_SECTIONS.map(s => (
          <label
            key={s.key}
            title={isLocked(s.key) ? lockReason : undefined}
            className={cx(
              'flex items-start gap-2.5 rounded-md border px-2.5 py-2 transition-colors',
              isLocked(s.key) ? 'cursor-not-allowed border-line bg-line-soft opacity-70' : 'cursor-pointer',
              !isLocked(s.key) && (isChecked(s.key) ? 'border-brand-200 bg-brand-50' : 'border-line bg-white hover:bg-line-soft'),
            )}
          >
            <span className="pt-0.5">
              <Checkbox checked={isChecked(s.key)} disabled={isLocked(s.key)} onChange={() => toggle(s.key)} />
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-[12px] font-medium text-ink">{s.label}</span>
              {s.note && (
                <span className={cx('mt-0.5 block text-[10.5px]', s.hasRealData ? 'text-ink-4' : 'text-[#b45309]')}>
                  {isLocked(s.key) ? lockReason : s.note}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>

      {error && (
        <div className="mt-3 flex items-start gap-1.5 rounded-md border border-[#f7cfcf] bg-[#fdf2f2] px-2.5 py-2 text-[11.5px] text-[#c81e1e]">
          <Warning size={13} className="mt-px shrink-0" />
          {error}
        </div>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-ink-4">
        Mỗi lần in đều ghi <code className="rounded bg-line-soft px-1 font-mono text-[10.5px]">audit_log</code> action
        {' '}<code className="rounded bg-line-soft px-1 font-mono text-[10.5px]">PRINT</code> kèm mã bệnh nhân (IN-15).
      </p>
    </Modal>
  )
}
