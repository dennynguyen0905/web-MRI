import { useState } from 'react'
import { useAsync } from '@/shared/hooks/useAsync'
import { formatDateTime } from '@/shared/lib/format'
import { Button, Tag } from '@/shared/ui/controls'
import { Clock, X } from '@/shared/ui/Icon'
import { fetchSnapshotVersion, fetchSnapshotVersions, type SnapshotVersionDetail } from '../api/clinicalApi'
import { SOURCE_LABEL } from '../lib/snapshotEdit'
import { Card, DrugsView, LabsView, OverviewView, SOURCE_TONE, SurgeryView } from './ClinicalParts'

/**
 * Lịch sử phiên bản của thông tin lâm sàng: danh sách (mới nhất trước), xem nội dung một phiên bản, và khôi phục
 * một phiên bản cũ (ghi thành phiên bản MỚI — lịch sử không bao giờ bị xóa hay sửa).
 */
export function SnapshotHistory({ orderId, currentVersion, canRestore, restoring, onRestore, onClose }: {
  orderId: number
  /** Đổi giá trị này (ví dụ sau khi sửa) để tải lại danh sách. */
  currentVersion: number
  canRestore: boolean
  restoring: boolean
  onRestore: (version: SnapshotVersionDetail) => void
  onClose: () => void
}) {
  const [selected, setSelected] = useState<number | null>(null)
  const [confirming, setConfirming] = useState(false)
  const list = useAsync(signal => fetchSnapshotVersions(orderId, signal), [orderId, currentVersion])
  const detail = useAsync(
    signal => fetchSnapshotVersion(orderId, selected!, signal),
    [orderId, selected],
    { enabled: selected != null },
  )

  return (
    <Card
      title="LỊCH SỬ PHIÊN BẢN"
      action={(
        <Button variant="ghost" icon={<X size={12} />} onClick={onClose}>Đóng lịch sử</Button>
      )}
    >
      {list.loading && <div className="text-[11.5px] text-ink-4">Đang tải lịch sử…</div>}
      {list.error && <div role="alert" className="text-[11.5px] text-[#b42318]">{list.error.message}</div>}
      {list.data && (
        <ul className="divide-y divide-line-soft rounded-md border border-line-soft">
          {list.data.map(v => (
            <li key={v.versionNo} className={selected === v.versionNo ? 'bg-brand-50/50' : undefined}>
              <div className="flex items-center gap-2 px-3 py-2 text-[11.5px]">
                <Clock size={12} className="shrink-0 text-ink-4" />
                <span className="font-semibold text-ink">Phiên bản {v.versionNo}</span>
                {v.current && <Tag tone="blue">HIỆN HÀNH</Tag>}
                <Tag tone={SOURCE_TONE[v.source]}>{SOURCE_LABEL[v.source]}</Tag>
                <span className="text-ink-4">
                  {formatDateTime(v.editedAt)}{v.editedBy ? ` · ${v.editedBy}` : ''}
                </span>
                {v.changeNote && <span className="min-w-0 flex-1 truncate text-ink-3" title={v.changeNote}>— {v.changeNote}</span>}
                {!v.changeNote && <span className="flex-1" />}
                <Button
                  variant="outline"
                  onClick={() => { setSelected(selected === v.versionNo ? null : v.versionNo); setConfirming(false) }}
                >
                  {selected === v.versionNo ? 'Ẩn' : 'Xem'}
                </Button>
              </div>

              {selected === v.versionNo && (
                <div className="border-t border-line-soft bg-app px-3 py-3">
                  {detail.loading && <div className="text-[11.5px] text-ink-4">Đang tải phiên bản…</div>}
                  {detail.error && <div role="alert" className="text-[11.5px] text-[#b42318]">{detail.error.message}</div>}
                  {detail.data && (
                    <>
                      <Card title="TỔNG QUAN KHÁM"><OverviewView overview={detail.data.content.overview} /></Card>
                      <Card title="XÉT NGHIỆM"><LabsView labs={detail.data.content.labs} /></Card>
                      <Card title="ĐƠN THUỐC/VẬT TƯ"><DrugsView drugs={detail.data.content.drugs} /></Card>
                      <Card title="PHẪU THUẬT THỦ THUẬT"><SurgeryView surgery={detail.data.content.surgery} /></Card>
                      {canRestore && !v.current && (
                        <div className="flex items-center justify-end gap-2">
                          {!confirming && (
                            <Button variant="outline" onClick={() => setConfirming(true)} disabled={restoring}>
                              Khôi phục phiên bản này
                            </Button>
                          )}
                          {confirming && (
                            <>
                              <span className="text-[11.5px] text-ink-3">
                                Ghi nội dung này thành một phiên bản mới (các phiên bản hiện có vẫn giữ nguyên)?
                              </span>
                              <Button variant="ghost" onClick={() => setConfirming(false)} disabled={restoring}>Hủy</Button>
                              <Button onClick={() => onRestore(detail.data!)} disabled={restoring}>
                                {restoring ? 'Đang khôi phục…' : 'Xác nhận khôi phục'}
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
