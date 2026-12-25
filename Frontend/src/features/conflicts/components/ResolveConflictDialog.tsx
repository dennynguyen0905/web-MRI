import { useEffect, useId, useState } from 'react'
import { fetchPatient } from '@/features/studies/api/studiesApi'
import { ApiError } from '@/shared/api/http'
import { useAsync } from '@/shared/hooks/useAsync'
import { formatDateTime, formatDob, genderLabel } from '@/shared/lib/format'
import type { ConflictResolution, IdentityConflict } from '@/shared/lib/types'
import { Button, Input, Modal, Radio, Select, Tag, Textarea, cx } from '@/shared/ui/controls'
import { Warning } from '@/shared/ui/Icon'
import { resolveConflict } from '../api/conflictsApi'
import { messageForConflictError } from '../lib/conflictErrors'
import {
  APPLICABLE_FIELDS, RESOLUTION_META, SOURCE_LABELS, conflictFieldLabel, conflictValueLabel,
} from '../lib/conflictFields'

type Choice = Exclude<ConflictResolution, 'PENDING'>

/** Sửa tay giới tính: chỉ Nam / Nữ (quyết định của nhóm, 2026-12-23; backend cũng chỉ nhận M/F). */
const GENDER_OPTIONS = [
  { value: 'M', label: 'Nam' },
  { value: 'F', label: 'Nữ' },
]

/**
 * Xử lý một dòng lệch dữ liệu: `KEEP_RIS` / `TAKE_HIS` / `MANUAL_EDIT`
 * (`doc/04-his-ris-reconciliation.md` mục 2).
 *
 * Frontend **không** tự sửa `patient`: cả ba lựa chọn đều đi qua
 * `POST /identity-conflicts/{id}/resolution`, backend mới là nơi áp giá trị, chặn trùng định danh
 * và ghi `audit_log` kèm `before_value`/`after_value`. Những điều kiện khóa nút dưới đây chỉ nói
 * trước điều backend sẽ từ chối, để người dùng không phải bấm mới biết.
 */
export function ResolveConflictDialog({ open, conflict, canResolve, onClose, onResolved }: {
  open: boolean
  conflict: IdentityConflict | null
  canResolve: boolean
  onClose: () => void
  onResolved: (updated: IdentityConflict) => void
}) {
  const choiceIdPrefix = useId()
  const [choice, setChoice] = useState<Choice>('KEEP_RIS')
  const [manualValue, setManualValue] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const patientId = conflict?.patientId ?? null
  const patient = useAsync(
    signal => fetchPatient(patientId!, signal),
    [patientId, open],
    { enabled: open && patientId != null },
  )

  useEffect(() => {
    if (!open || !conflict) return
    // Mặc định "giữ dữ liệu RIS": lựa chọn duy nhất không đổi dữ liệu bệnh nhân, nên nếu người
    // dùng bấm Xác nhận theo phản xạ thì cũng không ghi đè gì (doc/04 mục 2: không bên nào tự thắng).
    setChoice('KEEP_RIS')
    setManualValue(conflict.hisValue ?? conflict.risValue ?? '')
    setNote('')
    setError(null)
    setBusy(false)
  }, [open, conflict])

  if (!open || !conflict) return null

  const done = conflict.resolution !== 'PENDING'
  const fieldLabel = conflictFieldLabel(conflict.fieldName)
  const fieldSupported = APPLICABLE_FIELDS.includes(conflict.fieldName)
  const linked = conflict.patientId != null
  const hasHisValue = conflict.hisValue != null && conflict.hisValue.trim() !== ''

  /** Lý do backend sẽ từ chối một lựa chọn; `null` = chọn được. */
  const blockedReason = (c: Choice): string | null => {
    if (c === 'KEEP_RIS') return null
    if (!linked) return 'Dòng lệch này chưa gắn với bệnh nhân nào — chỉ chọn được "Giữ dữ liệu RIS".'
    if (!fieldSupported) return `Backend chưa áp tự động được trường "${conflict.fieldName}".`
    if (c === 'TAKE_HIS' && !hasHisValue) return 'Bên HIS không có giá trị cho trường này.'
    return null
  }

  const choiceBlocked = blockedReason(choice)
  const manualMissing = choice === 'MANUAL_EDIT' && manualValue.trim() === ''

  const submit = async () => {
    if (done || !canResolve || choiceBlocked || manualMissing) return
    setBusy(true)
    setError(null)
    try {
      const updated = await resolveConflict(conflict.id, {
        resolution: choice,
        manual_value: choice === 'MANUAL_EDIT' ? manualValue.trim() : null,
        note: note.trim() || null,
      })
      onResolved(updated)
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? messageForConflictError(err) : 'Không gọi được máy chủ, thử lại.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Lệch dữ liệu #${conflict.id} — ${fieldLabel}`}
      width={580}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{done ? 'Đóng' : 'Hủy'}</Button>
          {!done && (
            <Button
              disabled={busy || !canResolve || choiceBlocked != null || manualMissing}
              title={
                !canResolve ? 'Cần vai trò: Admin, KTV'
                  : choiceBlocked ?? (manualMissing ? 'Nhập giá trị muốn lưu' : undefined)
              }
              onClick={() => void submit()}
            >
              {busy ? 'Đang gửi…' : 'Xác nhận'}
            </Button>
          )}
        </>
      }
    >
      {/* Hai giá trị đang lệch */}
      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <ValueCard label="Trong RIS" value={conflictValueLabel(conflict.fieldName, conflict.risValue)} />
        <ValueCard
          label="Bên HIS"
          value={conflictValueLabel(conflict.fieldName, conflict.hisValue)}
          highlight
        />
      </div>

      <dl className="mb-3 grid grid-cols-[108px_1fr] gap-y-1 text-[11.5px]">
        <Meta label="Nguồn">{SOURCE_LABELS[conflict.source]}</Meta>
        <Meta label="Phát hiện lúc">{formatDateTime(conflict.detectedAt)}</Meta>
        <Meta label="Bệnh nhân">
          {!linked ? 'Chưa khớp được bệnh nhân nào'
            : patient.loading ? 'Đang tải hồ sơ…'
              : patient.error ? `Không đọc được hồ sơ #${conflict.patientId} (${patient.error.message})`
                : patient.data
                  ? `${patient.data.patientCode} · ${patient.data.fullName} · ${genderLabel(patient.data.gender)} · ${formatDob(patient.data.dateOfBirth, patient.data.dobPrecision)}`
                  : `#${conflict.patientId}`}
        </Meta>
        {conflict.orderId != null && <Meta label="Chỉ định">{`#${conflict.orderId}`}</Meta>}
      </dl>

      {done ? (
        <div className="rounded-md border border-line bg-line-soft px-2.5 py-2 text-[11.5px] text-ink-2">
          <div className="mb-1 flex items-center gap-1.5">
            <Tag tone={RESOLUTION_META[conflict.resolution].tone}>
              {RESOLUTION_META[conflict.resolution].label}
            </Tag>
          </div>
          Đã xử lý
          {conflict.resolvedBy && ` bởi ${conflict.resolvedBy.fullName}`}
          {conflict.resolvedAt && ` lúc ${formatDateTime(conflict.resolvedAt)}`}.
          Một dòng lệch chỉ xử lý được một lần (backend trả 409 nếu gửi lại).
        </div>
      ) : (
        <>
          <div className="mb-1.5 section-label">Chọn cách xử lý</div>
          <div className="mb-3 space-y-1.5">
            {(['KEEP_RIS', 'TAKE_HIS', 'MANUAL_EDIT'] as Choice[]).map(c => {
              const reason = blockedReason(c)
              return (
                <label
                  key={c}
                  htmlFor={`${choiceIdPrefix}-${c}`}
                  title={reason ?? undefined}
                  className={cx(
                    'flex items-start gap-2.5 rounded-md border px-2.5 py-2 transition-colors',
                    reason ? 'cursor-not-allowed border-line bg-line-soft opacity-60'
                      : choice === c ? 'cursor-pointer border-brand-200 bg-brand-50'
                        : 'cursor-pointer border-line bg-white hover:bg-line-soft',
                  )}
                >
                  <span className="pt-0.5">
                    <Radio
                      id={`${choiceIdPrefix}-${c}`}
                      checked={choice === c}
                      disabled={!!reason}
                      onChange={() => { if (!reason) setChoice(c) }}
                    />
                  </span>
                  <span className="min-w-0 leading-snug">
                    <span className="block text-[12px] font-medium text-ink">{RESOLUTION_META[c].label}</span>
                    <span className="mt-0.5 block text-[11px] text-ink-4">
                      {reason ?? CHOICE_HINT[c](fieldLabel)}
                    </span>
                  </span>
                </label>
              )
            })}
          </div>

          {choice === 'MANUAL_EDIT' && (
            <div className="mb-3">
              <div className="mb-1 text-[11.5px] text-ink-3">{`Giá trị muốn lưu cho "${fieldLabel}"`}</div>
              {conflict.fieldName === 'gender' ? (
                <Select
                  value={manualValue}
                  onChange={e => setManualValue(e.target.value)}
                  options={GENDER_OPTIONS}
                  placeholder="Chọn giới tính"
                />
              ) : (
                <Input
                  value={manualValue}
                  onChange={e => setManualValue(e.target.value)}
                  placeholder={conflict.fieldName === 'date_of_birth' ? 'YYYY hoặc YYYY-MM hoặc YYYY-MM-DD' : undefined}
                />
              )}
              {conflict.fieldName === 'date_of_birth' && (
                <div className="mt-1 text-[10.5px] text-ink-4">
                  Chỉ ghi phần chắc chắn: `1958` lưu độ chính xác theo năm, `1958-03` theo tháng,
                  `1958-03-15` theo ngày (`doc/02-erd.md` mục 4.1).
                </div>
              )}
            </div>
          )}

          <div className="mb-1 text-[11.5px] text-ink-3">Ghi chú (không bắt buộc)</div>
          <Textarea
            rows={2}
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="Vì sao chọn cách xử lý này — đi kèm audit log"
          />

          {!canResolve && (
            <div className="mt-3 flex items-start gap-1.5 rounded-md border border-[#f6e0b5] bg-[#fdf9ef] px-2.5 py-2 text-[11.5px] text-[#92400e]">
              <Warning size={13} className="mt-px shrink-0" />
              Bạn chỉ xem được: xử lý lệch dữ liệu cần vai trò Admin hoặc KTV
              (`doc/06-rbac-matrix.md`). Backend vẫn chặn lại kể cả khi nút này mở.
            </div>
          )}
        </>
      )}

      {error && (
        <div className="mt-3 flex items-start gap-1.5 rounded-md border border-[#f7cfcf] bg-[#fdf2f2] px-2.5 py-2 text-[11.5px] text-[#c81e1e]">
          <Warning size={13} className="mt-px shrink-0" />
          {error}
        </div>
      )}
    </Modal>
  )
}

const CHOICE_HINT: Record<Choice, (field: string) => string> = {
  KEEP_RIS: () => 'Không đổi dữ liệu bệnh nhân, chỉ đánh dấu đã rà soát.',
  TAKE_HIS: field => `Ghi giá trị bên HIS vào ${field.toLowerCase()} của hồ sơ trong RIS.`,
  MANUAL_EDIT: () => 'Tự nhập giá trị đúng — dùng khi cả hai bên đều sai.',
}

function ValueCard({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={cx(
      'rounded-md border px-2.5 py-2',
      highlight ? 'border-[#f6e0b5] bg-[#fdf9ef]' : 'border-line bg-white',
    )}>
      <div className="section-label mb-0.5">{label}</div>
      <div className={cx('text-[13px] font-medium break-words', highlight ? 'text-[#92400e]' : 'text-ink')}>
        {value}
      </div>
    </div>
  )
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-ink-4">{label}</dt>
      <dd className="text-ink-2">{children}</dd>
    </>
  )
}
