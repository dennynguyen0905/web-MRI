import { Button, Modal } from '@/shared/ui/controls'
import { Download, FileText, Printer } from '@/shared/ui/Icon'

/**
 * Xem trước bản in danh sách ca chụp. Bấm "In danh sách" chỉ mở cửa sổ này, chưa in và chưa ghi audit; ở góc trên
 * chọn đầu ra: **Xuất Excel** (file .xlsx, audit EXPORT) hoặc **Xuất PDF** (mở hộp thoại in của trình duyệt, chọn
 * "Lưu thành PDF" hoặc máy in, audit PRINT).
 *
 * Bản xem trước là đúng HTML sẽ đưa vào hộp thoại in, đặt trong iframe `sandbox=""` (không chạy script).
 */
export function ListPreviewModal({ open, onClose, html, rowCount, scopeLabel, busy, onExcel, onPdf }: {
  open: boolean
  onClose: () => void
  /** HTML của bản in (`buildWorklistPrintHtml`). */
  html: string
  rowCount: number
  scopeLabel: string
  busy: boolean
  onExcel: () => void
  onPdf: () => void
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      width={1100}
      icon={<Printer size={14} className="text-brand-600" />}
      title={
        <span className="flex flex-wrap items-baseline gap-x-2">
          {/* Điện thoại: tiêu đề ngắn, để hai nút xuất file không đẩy chữ ra khỏi thanh tiêu đề. */}
          <span className="whitespace-nowrap sm:hidden">Xem trước</span>
          <span className="hidden sm:inline">Xem trước bản in danh sách</span>
          <span className="hidden text-[11px] font-normal text-ink-3 sm:inline">{scopeLabel} · {rowCount} ca chụp</span>
        </span>
      }
      bodyClass="p-0"
      actions={
        <div className="mr-1 flex items-center gap-1.5" role="group" aria-label="Chọn định dạng xuất file">
          <Button
            variant="outline" icon={<Download size={12} />} disabled={busy}
            title="Tải file Excel (.xlsx) cùng nội dung bản in"
            onClick={onExcel}
          >
            Xuất Excel
          </Button>
          <Button
            variant="primary" icon={<FileText size={12} />} disabled={busy}
            title="Mở hộp thoại in: chọn “Lưu thành PDF” để ra file PDF, hoặc chọn máy in"
            onClick={onPdf}
          >
            Xuất PDF
          </Button>
        </div>
      }
    >
      <iframe
        title="Bản xem trước danh sách ca chụp"
        sandbox=""
        srcDoc={html}
        className="block h-[68dvh] w-full border-0 bg-white"
      />
    </Modal>
  )
}
