import { ApiError } from '@/shared/api/http'
import {
  type PrintSection, downloadPrintDocument, fetchPrintSource, logPrintEvent, saveBlob,
} from '../api/printApi'
import { preparePrint } from './printSheet'
import { buildSheet } from './sheet'

export const REPORT_NOT_APPROVED = 'Báo cáo chưa được duyệt, chưa thể in'

/** Trong các phần được chọn không còn phần nào in được vì báo cáo chưa duyệt. */
export class ReportNotApprovedError extends Error {
  constructor() {
    super(REPORT_NOT_APPROVED)
    this.name = 'ReportNotApprovedError'
  }
}

export interface PrintJob {
  patientId: number
  studyId: number
  sections: PrintSection[]
  /** Họ tên người đang bấm in. */
  printedBy: string
}

export interface PrintResult {
  printed: PrintSection[]
  /** Có yêu cầu phần chẩn đoán hình ảnh nhưng phải bỏ lại vì báo cáo chưa duyệt. */
  reportSkipped: boolean
}

const isNotApproved = (err: unknown) => err instanceof ApiError && err.code === 'PRINT_REPORT_NOT_APPROVED'

/**
 * In bằng hộp thoại của trình duyệt. Mọi dữ liệu lấy lại từ máy chủ ngay lúc bấm in, không dùng bản đang hiển thị:
 * báo cáo có thể vừa bị mở lại. Báo cáo chưa duyệt thì chỉ in các phần còn lại.
 *
 * Thứ tự bắt buộc: dựng phiếu xong → máy chủ ghi nhận lần in (và tự kiểm lại điều kiện) → mới mở hộp thoại.
 */
export async function printInBrowser(job: PrintJob): Promise<PrintResult> {
  const source = await fetchPrintSource(job.studyId, job.sections, job.printedBy)
  const approved = source.report?.status === 'APPROVED'
  const printed = job.sections.filter(s => s !== 'FUNCTIONAL' || approved)
  if (printed.length === 0) throw new ReportNotApprovedError()

  const prepared = await preparePrint(printed.map(section => buildSheet(section, source)))
  try {
    await logPrintEvent(job.patientId, job.studyId, printed)
  } catch (err) {
    prepared.dispose()
    throw isNotApproved(err) ? new ReportNotApprovedError() : err
  }
  prepared.print()
  return { printed, reportSkipped: printed.length < job.sections.length }
}

/** Tải từng phần dạng PDF do máy chủ dựng. Máy chủ tự kiểm báo cáo đã duyệt chưa và ghi nhận từng lần tải. */
export async function downloadFromServer(job: PrintJob): Promise<PrintResult> {
  const printed: PrintSection[] = []
  for (const section of job.sections) {
    try {
      const { blob, filename } = await downloadPrintDocument(job.patientId, job.studyId, section)
      saveBlob(blob, filename)
      printed.push(section)
    } catch (err) {
      if (!isNotApproved(err)) throw err
    }
  }
  if (printed.length === 0) throw new ReportNotApprovedError()
  return { printed, reportSkipped: printed.length < job.sections.length }
}
