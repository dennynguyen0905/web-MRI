import type { AiMeasurements } from '@/types/aiAnalysis'

/**
 * Bảng kích thước vùng u — chuyển từ NeuroView ("bảng kích thước" trong OHIF đã vá), giữ đúng 5
 * dòng và đúng màu của DICOM SEG (`inference-server/app/seg_writer.py`, REGIONS) để bác sĩ nhìn
 * màu trên ảnh là biết dòng nào.
 *
 * Nằm TRONG khối "gợi ý" (phải bấm mở, mục 5.2.5.b/7) vì là nội dung do AI sinh ra. Nhãn "ước
 * lượng" luôn hiện: đây là số đo của model trên lưới 1 mm, chưa được kiểm chứng lâm sàng.
 */
export const SEG_COLORS = {
  ncr: '#3c82ff', // Hoại tử / không bắt thuốc
  ed: '#3cc85a', //  Phù quanh u
  et: '#ff463c', //  Bắt thuốc
} as const

const ROWS: { key: keyof AiMeasurements; label: string; color?: string; sub?: boolean }[] = [
  { key: 'wt_ml', label: 'Toàn bộ vùng nghi u + phù (WT)' },
  { key: 'tc_ml', label: 'Lõi u (TC)' },
  { key: 'et_ml', label: 'Bắt thuốc (ET)', color: SEG_COLORS.et, sub: true },
  { key: 'ncr_ml', label: 'Hoại tử / không bắt thuốc', color: SEG_COLORS.ncr, sub: true },
  { key: 'ed_ml', label: 'Phù quanh u', color: SEG_COLORS.ed, sub: true },
]

export function formatMl(ml: number): string {
  return `${ml.toFixed(1).replace('.', ',')} mL`
}

export function MeasurementsSection({ measurements }: { measurements: AiMeasurements }) {
  return (
    <div className="measure">
      <div className="body-text strong">Thể tích do AI ước lượng</div>
      <table className="measure-table">
        <tbody>
          {ROWS.map(r => (
            <tr key={r.key} className={r.sub ? 'sub' : undefined}>
              <td>
                {r.color && <span className="legend-dot" style={{ background: r.color }} />}
                {r.label}
              </td>
              <td className="num">{formatMl(measurements[r.key] as number)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="meta-line">Số đo của model, chưa được bác sĩ xác nhận — cần đối chiếu ranh giới trên ảnh.</div>
    </div>
  )
}
