import type { ReactNode } from 'react'
import { EmptyState, cx } from '@/shared/ui/controls'
import { FileText } from '@/shared/ui/Icon'
import { GRID_CELL, GRID_HEAD, GRID_TABLE } from '../lib/gridTable'
import type { DrugRow, LabRow, SnapshotSource, SurgeryRow } from '../lib/snapshotEdit'

/** Màu nhãn nguồn dữ liệu (SEED/HIS/MANUAL). */
export const SOURCE_TONE: Record<SnapshotSource, 'gray' | 'blue' | 'green'> = { SEED: 'gray', HIS: 'blue', MANUAL: 'green' }

/* Khối dùng chung của modal thông tin lâm sàng và panel lịch sử phiên bản. */

export function Card({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="card mb-3 p-3.5">
      <div className="mb-2.5 flex items-center gap-2">
        <h3 className="flex-1 text-[12px] font-bold tracking-wide text-[#1e3a6b]">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

export function DataTable({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <table className={GRID_TABLE}>
      <thead>
        <tr>{headers.map(h => <th key={h} className={GRID_HEAD}>{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>{r.map((c, j) => <td key={j} className={GRID_CELL}>{c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  )
}

const empty = (title: string, hint?: string) => (
  <EmptyState title={title} hint={hint} icon={<FileText size={16} />} />
)

export function OverviewView({ overview, hint }: { overview: Record<string, string>; hint?: string }) {
  const entries = Object.entries(overview)
  if (entries.length === 0) return empty('Chưa có dữ liệu tổng quan khám', hint)
  return (
    <table className={GRID_TABLE}>
      <tbody>
        {entries.map(([k, v]) => (
          <tr key={k}>
            <th scope="row" className={cx(GRID_HEAD, 'w-2/5 font-semibold sm:w-[200px]')}>{k}</th>
            <td className={cx(GRID_CELL, 'whitespace-pre-wrap leading-relaxed')}>{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function LabsView({ labs, hint }: { labs: LabRow[]; hint?: string }) {
  if (labs.length === 0) return empty('Chưa có kết quả xét nghiệm', hint)
  return (
    <DataTable
      headers={['STT', 'Tên xét nghiệm', 'Trạng thái']}
      rows={labs.map(l => [String(l.stt), l.ten, l.trang_thai])}
    />
  )
}

export function DrugsView({ drugs, hint }: { drugs: DrugRow[]; hint?: string }) {
  if (drugs.length === 0) return empty('Chưa có đơn thuốc/vật tư', hint)
  return (
    <DataTable
      headers={['Tên thuốc/vật tư', 'Số lượng', 'Đơn vị']}
      rows={drugs.map(d => [d.ten, String(d.so_luong), d.don_vi])}
    />
  )
}

/** `yyyy-mm-dd` → `dd/mm/yyyy`; giá trị lạ giữ nguyên. */
function dmy(iso: string | null): string {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso ?? '—')
}

export function SurgeryView({ surgery, hint }: { surgery: SurgeryRow[]; hint?: string }) {
  if (surgery.length === 0) return empty('Chưa có dữ liệu phẫu thuật thủ thuật', hint)
  return (
    <DataTable
      headers={['Phẫu thuật / thủ thuật', 'Ngày thực hiện', 'Ghi chú']}
      rows={surgery.map(s => [s.ten, dmy(s.ngay), s.ghi_chu ?? '—'])}
    />
  )
}
