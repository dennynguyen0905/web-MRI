import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '@/shared/api/http'
import { formatDateTime } from '@/shared/lib/format'
import type { ConflictResolution, IdentityConflictItem, Page } from '@/shared/lib/types'
import { useToast } from '@/shared/ui/Toast'
import { Button, EmptyState, Input, Modal, Radio, Select, Tag, Textarea, cx } from '@/shared/ui/controls'
import { Check, Refresh, Sync } from '@/shared/ui/Icon'
import { fetchIdentityConflicts, resolveIdentityConflict } from '../api/adminApi'

interface Props {
  onResolved: () => void
}

const FIELD_LABEL: Record<string, string> = {
  full_name: 'Họ và tên',
  date_of_birth: 'Ngày / năm sinh',
  gender: 'Giới tính',
  social_insurance_no: 'Số BHXH / BHYT',
  phone: 'Số điện thoại',
  address: 'Địa chỉ',
  patient_code: 'Mã bệnh nhân',
}

const RESOLUTION_META: Record<ConflictResolution, { label: string; tone: 'red' | 'blue' | 'green' | 'amber' }> = {
  PENDING: { label: 'Chờ xử lý', tone: 'red' },
  KEEP_RIS: { label: 'Giữ dữ liệu RIS', tone: 'blue' },
  TAKE_HIS: { label: 'Cập nhật theo HIS', tone: 'green' },
  MANUAL_EDIT: { label: 'Sửa thủ công', tone: 'amber' },
}

export function AdminConflictsSection({ onResolved }: Props) {
  const toast = useToast()
  const [resolutionFilter, setResolutionFilter] = useState<string>('PENDING')
  const [sourceFilter, setSourceFilter] = useState<string>('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Page<IdentityConflictItem> | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<IdentityConflictItem | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetchIdentityConflicts({
        resolution: (resolutionFilter || '') as ConflictResolution | '',
        source: (sourceFilter || '') as 'HIS' | 'MANUAL' | '',
        page,
        pageSize: 20,
      })
      setData(res)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [resolutionFilter, sourceFilter, page])

  useEffect(() => {
    void load()
  }, [load])

  const items = data?.items ?? []

  return (
    <div className="space-y-3">
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-[#fafbfc] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-48">
              <Select
                value={resolutionFilter}
                onChange={e => { setResolutionFilter(e.target.value); setPage(1) }}
                options={[
                  { value: 'PENDING', label: 'Đang chờ xử lý (PENDING)' },
                  { value: '', label: 'Tất cả trạng thái' },
                  { value: 'KEEP_RIS', label: 'Đã chọn giữ RIS' },
                  { value: 'TAKE_HIS', label: 'Đã cập nhật theo HIS' },
                  { value: 'MANUAL_EDIT', label: 'Đã sửa thủ công' },
                ]}
              />
            </div>
            <div className="w-40">
              <Select
                value={sourceFilter}
                onChange={e => { setSourceFilter(e.target.value); setPage(1) }}
                placeholder="Tất cả nguồn"
                options={[
                  { value: 'HIS', label: 'Nguồn HIS' },
                  { value: 'MANUAL', label: 'Nhập tay (MANUAL)' },
                ]}
              />
            </div>
          </div>

          <Button variant="ghost" icon={<Refresh size={12} />} onClick={() => void load()} disabled={loading}>
            Làm mới
          </Button>
        </div>

        {error && (
          <div className="m-3 rounded-md border border-[#f7cfcf] bg-[#fdf2f2] px-3 py-2 text-[12px] text-[#9b1c1c]">
            {error}
          </div>
        )}

        {items.length === 0 && !loading ? (
          <EmptyState
            icon={<Check size={16} />}
            title="Không có bản ghi xung đột nào trong bộ lọc này"
            hint="Các trường lệch thông tin định danh giữa HIS và RIS sẽ tự động xuất hiện tại đây để Quản trị viên đối chiếu."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-line bg-[#f8fafc] text-[11px] font-semibold uppercase text-ink-3">
                  <th className="px-3 py-2">ID / BN</th>
                  <th className="px-3 py-2">Trường bị lệch</th>
                  <th className="px-3 py-2">Giá trị trên RIS</th>
                  <th className="px-3 py-2">Giá trị từ HIS</th>
                  <th className="px-3 py-2">Phát hiện lúc</th>
                  <th className="px-3 py-2">Trạng thái</th>
                  <th className="px-3 py-2 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map(c => {
                  const meta = RESOLUTION_META[c.resolution]
                  return (
                    <tr key={c.id} className="hover:bg-line-soft/50">
                      <td className="px-3 py-2.5">
                        <div className="font-mono font-semibold text-ink">#{c.id}</div>
                        <div className="text-[11px] text-ink-4">
                          BN ID: {c.patientId ?? '—'} · Chỉ định: {c.orderId ?? '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-ink">{FIELD_LABEL[c.fieldName] ?? c.fieldName}</div>
                        <div className="font-mono text-[10.5px] text-ink-4">{c.fieldName} · {c.source}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-block rounded border border-brand-100 bg-brand-50 px-2 py-0.5 font-mono text-[11.5px] text-brand-700">
                          {c.risValue ?? '(trống)'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="inline-block rounded border border-[#f6e0b5] bg-[#fdf9ef] px-2 py-0.5 font-mono text-[11.5px] text-[#92400e]">
                          {c.hisValue ?? '(trống)'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-ink-3">{formatDateTime(c.detectedAt)}</td>
                      <td className="px-3 py-2.5">
                        <Tag tone={meta.tone}>{meta.label}</Tag>
                        {c.resolvedBy && (
                          <div className="mt-0.5 text-[10.5px] text-ink-4">
                            {c.resolvedBy.fullName} · {formatDateTime(c.resolvedAt)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {c.resolution === 'PENDING' ? (
                          <Button icon={<Sync size={12} />} onClick={() => setSelected(c)}>
                            Đối chiếu & Xử lý
                          </Button>
                        ) : (
                          <span className="text-[11px] text-ink-4">Đã chốt</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selected && (
        <ResolveConflictModal
          conflict={selected}
          onClose={() => setSelected(null)}
          onDone={() => {
            setSelected(null)
            toast.success(`Đã xử lý xung đột #${selected.id}`)
            void load()
            onResolved()
          }}
        />
      )}
    </div>
  )
}

function ResolveConflictModal({
  conflict,
  onClose,
  onDone,
}: {
  conflict: IdentityConflictItem
  onClose: () => void
  onDone: () => void
}) {
  const toast = useToast()
  const [resolution, setResolution] = useState<'KEEP_RIS' | 'TAKE_HIS' | 'MANUAL_EDIT'>('TAKE_HIS')
  const [manualValue, setManualValue] = useState(conflict.hisValue ?? conflict.risValue ?? '')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (resolution === 'MANUAL_EDIT' && !manualValue.trim()) {
      toast.error('Thiếu giá trị sửa thủ công', ['Nhập giá trị chuẩn xác sau khi đối chiếu giấy tờ/thẻ BHYT.'])
      return
    }
    setBusy(true)
    try {
      await resolveIdentityConflict(conflict.id, {
        resolution,
        manualValue: resolution === 'MANUAL_EDIT' ? manualValue.trim() : null,
        note: note.trim() || null,
      })
      onDone()
    } catch (err) {
      toast.error('Không xử lý được xung đột', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Đối chiếu lệch định danh #${conflict.id} — ${FIELD_LABEL[conflict.fieldName] ?? conflict.fieldName}`}
      icon={<Sync size={15} className="text-brand-600" />}
      width={540}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Hủy</Button>
          <Button onClick={() => void submit()} disabled={busy}>
            {busy ? 'Đang áp dụng…' : 'Xác nhận quyết định'}
          </Button>
        </>
      )}
    >
      <div className="space-y-3.5 text-[12px]">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-md border border-brand-200 bg-brand-50/70 p-3">
            <div className="text-[10.5px] font-semibold uppercase text-brand-700">Giá trị hiện tại trên RIS</div>
            <div className="mt-1 font-mono text-[13px] font-bold text-ink">{conflict.risValue ?? '(trống)'}</div>
          </div>
          <div className="rounded-md border border-[#f6e0b5] bg-[#fdf9ef] p-3">
            <div className="text-[10.5px] font-semibold uppercase text-[#92400e]">Giá trị mới gửi từ HIS</div>
            <div className="mt-1 font-mono text-[13px] font-bold text-ink">{conflict.hisValue ?? '(trống)'}</div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="font-medium text-ink-3">Chọn phương án xử lý:</div>
          <div className={cx('rounded-md border p-2.5', resolution === 'TAKE_HIS' ? 'border-brand-300 bg-brand-50/40' : 'border-line')}>
            <Radio
              checked={resolution === 'TAKE_HIS'}
              onChange={() => setResolution('TAKE_HIS')}
              label={<span><strong>Cập nhật theo HIS (TAKE_HIS)</strong> — Ghi đè giá trị trên hồ sơ bệnh nhân RIS bằng dữ liệu HIS</span>}
            />
          </div>
          <div className={cx('rounded-md border p-2.5', resolution === 'KEEP_RIS' ? 'border-brand-300 bg-brand-50/40' : 'border-line')}>
            <Radio
              checked={resolution === 'KEEP_RIS'}
              onChange={() => setResolution('KEEP_RIS')}
              label={<span><strong>Giữ nguyên dữ liệu RIS (KEEP_RIS)</strong> — Giữ hồ sơ hiện tại và đóng cảnh báo lệch</span>}
            />
          </div>
          <div className={cx('rounded-md border p-2.5', resolution === 'MANUAL_EDIT' ? 'border-brand-300 bg-brand-50/40' : 'border-line')}>
            <Radio
              checked={resolution === 'MANUAL_EDIT'}
              onChange={() => setResolution('MANUAL_EDIT')}
              label={<span><strong>Nhập giá trị chuẩn thủ công (MANUAL_EDIT)</strong> — Cập nhật theo CCCD / thẻ BHYT thực tế</span>}
            />
            {resolution === 'MANUAL_EDIT' && (
              <div className="mt-2 pl-5">
                <Input
                  value={manualValue}
                  placeholder={conflict.fieldName === 'date_of_birth' ? 'YYYY, YYYY-MM hoặc YYYY-MM-DD' : 'Nhập giá trị chính xác…'}
                  onChange={e => setManualValue(e.target.value)}
                />
              </div>
            )}
          </div>
        </div>

        <label className="block">
          <div className="mb-1 text-ink-3">Ghi chú kiểm chứng (tùy chọn)</div>
          <Textarea
            rows={2}
            value={note}
            placeholder="vd: Đã xác nhận với bộ phận tiếp nhận theo thẻ BHYT bản gốc…"
            onChange={e => setNote(e.target.value)}
          />
        </label>
      </div>
    </Modal>
  )
}
