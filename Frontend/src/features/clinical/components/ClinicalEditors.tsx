import { type ReactNode, useRef, useState } from 'react'
import { Button, Input, Select, Textarea } from '@/shared/ui/controls'
import { Check, Plus, Trash, X } from '@/shared/ui/Icon'
import {
  DRUG_UNITS, LAB_STATUSES, LIMITS, OVERVIEW_SUGGESTIONS,
  checkChangeNote, normalizeDrugs, normalizeLabs, normalizeOverview, normalizeSurgery,
  type ClinicalSnapshot, type DrugRow, type Normalized, type SurgeryRow,
} from '../lib/snapshotEdit'

/**
 * Trình sửa từng tab của thông tin lâm sàng. Mỗi trình sửa giữ danh sách dòng trong state riêng, kiểm tra
 * bằng các hàm `normalize*` ở `lib/snapshotEdit` (cùng giới hạn với backend), rồi gọi `onSave(giá trị, ghi chú)`.
 * Việc gọi API và xử lý 409 nằm ở `ClinicalModal`; trình sửa chỉ lo nhập liệu.
 */

interface EditorProps<T> {
  saving: boolean
  /** Lỗi từ máy chủ (ví dụ 400) hiển thị dưới form. */
  error: string | null
  onSave: (value: T, note: string) => void
  onCancel: () => void
}

/** Sinh khóa React ổn định cho dòng đang sửa (dòng có thể thêm/xóa nên không dùng chỉ số mảng). */
function useRowIds() {
  const seq = useRef(0)
  return () => ++seq.current
}

function EditorShell({ children, saving, error, localError, onSubmit, onCancel, noteHint }: {
  children: ReactNode
  saving: boolean
  error: string | null
  localError: string | null
  onSubmit: (note: string) => void
  onCancel: () => void
  noteHint?: string
}) {
  const [note, setNote] = useState('')
  const [noteError, setNoteError] = useState<string | null>(null)
  const shown = localError ?? noteError ?? error
  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        const err = checkChangeNote(note)
        setNoteError(err)
        if (!err) onSubmit(note)
      }}
      className="space-y-3"
    >
      {children}
      <div className="flex items-center gap-2 border-t border-line-soft pt-3">
        <label className="w-[88px] shrink-0 text-[11.5px] text-ink-4 sm:w-[112px]" htmlFor="clinical-change-note">Ghi chú sửa</label>
        <Input
          id="clinical-change-note"
          value={note}
          maxLength={LIMITS.changeNote}
          onChange={e => setNote(e.target.value)}
          placeholder={noteHint ?? 'Lý do sửa (không bắt buộc)'}
          disabled={saving}
        />
      </div>
      {shown && (
        <div role="alert" className="rounded-md border border-[#f7cfcf] bg-[#fdf2f2] px-3 py-2 text-[11.5px] text-[#b42318]">
          {shown}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" icon={<X size={12} />} onClick={onCancel} disabled={saving}>Hủy</Button>
        <Button type="submit" icon={<Check size={12} />} disabled={saving}>
          {saving ? 'Đang lưu…' : 'Lưu phiên bản mới'}
        </Button>
      </div>
    </form>
  )
}

function RemoveButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="focus-ring rounded p-1 text-ink-4 transition-colors hover:bg-[#fdf2f2] hover:text-[#e02424] disabled:opacity-40"
    >
      <Trash size={13} />
    </button>
  )
}

function AddRowButton({ label, onClick, disabled }: { label: string; onClick: () => void; disabled: boolean }) {
  return (
    <Button type="button" variant="outline" icon={<Plus size={12} />} onClick={onClick} disabled={disabled}>
      {label}
    </Button>
  )
}

function run<T>(result: Normalized<T>, setLocalError: (e: string | null) => void, then: (v: T) => void) {
  if (!result.ok) {
    setLocalError(result.error)
    return
  }
  setLocalError(null)
  then(result.value)
}

/* ------------------------------------------------------------------ Tab 1: tổng quan khám */

export function OverviewEditor({ snapshot, saving, error, onSave, onCancel }: EditorProps<Record<string, string>> & {
  snapshot: ClinicalSnapshot
}) {
  const nextId = useRowIds()
  const [rows, setRows] = useState(() => {
    const entries = Object.entries(snapshot.overview)
    return (entries.length ? entries : [['', '']]).map(([key, value]) => ({ id: nextId(), key, value }))
  })
  const [localError, setLocalError] = useState<string | null>(null)
  const patch = (id: number, p: Partial<{ key: string; value: string }>) =>
    setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))

  return (
    <EditorShell
      saving={saving} error={error} localError={localError} onCancel={onCancel}
      onSubmit={note => run(normalizeOverview(rows), setLocalError, v => onSave(v, note))}
    >
      <datalist id="clinical-overview-keys">
        {OVERVIEW_SUGGESTIONS.map(k => <option key={k} value={k} />)}
      </datalist>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={r.id} className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
            <div className="w-full shrink-0 sm:w-[200px]">
              <Input
                list="clinical-overview-keys"
                aria-label={`Tên mục ${i + 1}`}
                value={r.key}
                maxLength={LIMITS.overviewKey}
                placeholder="Tên mục (ví dụ: Bệnh sử)"
                onChange={e => patch(r.id, { key: e.target.value })}
                disabled={saving}
              />
            </div>
            <Textarea
              aria-label={`Nội dung mục ${i + 1}`}
              rows={2}
              value={r.value}
              maxLength={LIMITS.overviewValue}
              onChange={e => patch(r.id, { value: e.target.value })}
              disabled={saving}
            />
            <RemoveButton
              label={`Xóa mục ${i + 1}`} disabled={saving}
              onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))}
            />
          </div>
        ))}
      </div>
      <AddRowButton
        label="Thêm mục" disabled={saving || rows.length >= LIMITS.overviewEntries}
        onClick={() => setRows(rs => [...rs, { id: nextId(), key: '', value: '' }])}
      />
    </EditorShell>
  )
}

/* ------------------------------------------------------------------ Tab 2: xét nghiệm */

export function LabsEditor({ snapshot, saving, error, onSave, onCancel }: EditorProps<{ ten: string; trang_thai: string }[]> & {
  snapshot: ClinicalSnapshot
}) {
  const nextId = useRowIds()
  const [rows, setRows] = useState(() => snapshot.labs.map(l => ({ id: nextId(), ten: l.ten, trang_thai: l.trang_thai })))
  const [localError, setLocalError] = useState<string | null>(null)
  const patch = (id: number, p: Partial<{ ten: string; trang_thai: string }>) =>
    setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))
  // Trạng thái có sẵn nhưng nằm ngoài danh sách chuẩn (dữ liệu cũ/HIS) vẫn phải chọn được.
  const statusOptions = (current: string) =>
    [...LAB_STATUSES, ...(current && !(LAB_STATUSES as readonly string[]).includes(current) ? [current] : [])]
      .map(s => ({ value: s, label: s }))

  return (
    <EditorShell
      saving={saving} error={error} localError={localError} onCancel={onCancel}
      onSubmit={note => run(normalizeLabs(rows), setLocalError, v => onSave(v, note))}
    >
      <div className="space-y-2">
        {rows.length === 0 && <div className="text-[11.5px] text-ink-4">Chưa có xét nghiệm nào. Bấm "Thêm xét nghiệm".</div>}
        {rows.map((r, i) => (
          <div key={r.id} className="flex items-center gap-2">
            <span className="w-6 shrink-0 text-right text-[11.5px] text-ink-4">{i + 1}</span>
            <Input
              aria-label={`Tên xét nghiệm ${i + 1}`}
              value={r.ten}
              maxLength={LIMITS.labName}
              placeholder="Tên và kết quả (ví dụ: Glucose máu lúc đói: 5,6 mmol/L)"
              onChange={e => patch(r.id, { ten: e.target.value })}
              disabled={saving}
            />
            <div className="w-full shrink-0 sm:w-[150px]">
              <Select
                aria-label={`Trạng thái xét nghiệm ${i + 1}`}
                value={r.trang_thai}
                options={statusOptions(r.trang_thai)}
                onChange={e => patch(r.id, { trang_thai: e.target.value })}
                disabled={saving}
              />
            </div>
            <RemoveButton
              label={`Xóa xét nghiệm ${i + 1}`} disabled={saving}
              onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))}
            />
          </div>
        ))}
      </div>
      <AddRowButton
        label="Thêm xét nghiệm" disabled={saving || rows.length >= LIMITS.labs}
        onClick={() => setRows(rs => [...rs, { id: nextId(), ten: '', trang_thai: LAB_STATUSES[0] }])}
      />
    </EditorShell>
  )
}

/* ------------------------------------------------------------------ Tab 4: đơn thuốc */

export function DrugsEditor({ snapshot, saving, error, onSave, onCancel }: EditorProps<DrugRow[]> & {
  snapshot: ClinicalSnapshot
}) {
  const nextId = useRowIds()
  const [rows, setRows] = useState(() => snapshot.drugs.map(d => ({
    id: nextId(), ten: d.ten, so_luong: String(d.so_luong), don_vi: d.don_vi,
  })))
  const [localError, setLocalError] = useState<string | null>(null)
  const patch = (id: number, p: Partial<{ ten: string; so_luong: string; don_vi: string }>) =>
    setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))

  return (
    <EditorShell
      saving={saving} error={error} localError={localError} onCancel={onCancel}
      onSubmit={note => run(normalizeDrugs(rows), setLocalError, v => onSave(v, note))}
    >
      <datalist id="clinical-drug-units">
        {DRUG_UNITS.map(u => <option key={u} value={u} />)}
      </datalist>
      <div className="space-y-2">
        {rows.length === 0 && <div className="text-[11.5px] text-ink-4">Chưa có thuốc/vật tư nào. Bấm "Thêm thuốc/vật tư".</div>}
        {rows.map((r, i) => (
          <div key={r.id} className="flex items-center gap-2">
            <Input
              aria-label={`Tên thuốc ${i + 1}`}
              value={r.ten}
              maxLength={LIMITS.drugName}
              placeholder="Tên thuốc/vật tư và hàm lượng"
              onChange={e => patch(r.id, { ten: e.target.value })}
              disabled={saving}
            />
            <div className="w-[96px] shrink-0">
              <Input
                aria-label={`Số lượng ${i + 1}`}
                type="number"
                min={1}
                max={LIMITS.drugQtyMax}
                value={r.so_luong}
                placeholder="Số lượng"
                onChange={e => patch(r.id, { so_luong: e.target.value })}
                disabled={saving}
              />
            </div>
            <div className="w-full shrink-0 sm:w-[110px]">
              <Input
                aria-label={`Đơn vị ${i + 1}`}
                list="clinical-drug-units"
                value={r.don_vi}
                maxLength={LIMITS.drugUnit}
                placeholder="Đơn vị"
                onChange={e => patch(r.id, { don_vi: e.target.value })}
                disabled={saving}
              />
            </div>
            <RemoveButton
              label={`Xóa dòng thuốc ${i + 1}`} disabled={saving}
              onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))}
            />
          </div>
        ))}
      </div>
      <AddRowButton
        label="Thêm thuốc/vật tư" disabled={saving || rows.length >= LIMITS.drugs}
        onClick={() => setRows(rs => [...rs, { id: nextId(), ten: '', so_luong: '1', don_vi: 'viên' }])}
      />
    </EditorShell>
  )
}

/* ------------------------------------------------------------------ Tab 5: phẫu thuật thủ thuật */

export function SurgeryEditor({ snapshot, saving, error, onSave, onCancel }: EditorProps<SurgeryRow[]> & {
  snapshot: ClinicalSnapshot
}) {
  const nextId = useRowIds()
  const [rows, setRows] = useState(() => snapshot.surgery.map(s => ({
    id: nextId(), ten: s.ten, ngay: s.ngay ?? '', ghi_chu: s.ghi_chu ?? '',
  })))
  const [localError, setLocalError] = useState<string | null>(null)
  const patch = (id: number, p: Partial<{ ten: string; ngay: string; ghi_chu: string }>) =>
    setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))

  return (
    <EditorShell
      saving={saving} error={error} localError={localError} onCancel={onCancel}
      onSubmit={note => run(normalizeSurgery(rows), setLocalError, v => onSave(v, note))}
    >
      <div className="space-y-2">
        {rows.length === 0 && <div className="text-[11.5px] text-ink-4">Chưa có dòng nào. Bấm "Thêm phẫu thuật/thủ thuật".</div>}
        {rows.map((r, i) => (
          <div key={r.id} className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
            <Input
              aria-label={`Tên phẫu thuật ${i + 1}`}
              value={r.ten}
              maxLength={LIMITS.surgeryName}
              placeholder="Tên phẫu thuật/thủ thuật"
              onChange={e => patch(r.id, { ten: e.target.value })}
              disabled={saving}
            />
            <div className="w-full shrink-0 sm:w-[150px]">
              <Input
                aria-label={`Ngày thực hiện ${i + 1}`}
                type="date"
                value={r.ngay}
                onChange={e => patch(r.id, { ngay: e.target.value })}
                disabled={saving}
              />
            </div>
            <Textarea
              aria-label={`Ghi chú ${i + 1}`}
              rows={1}
              value={r.ghi_chu}
              maxLength={LIMITS.surgeryNote}
              placeholder="Ghi chú"
              onChange={e => patch(r.id, { ghi_chu: e.target.value })}
              disabled={saving}
            />
            <RemoveButton
              label={`Xóa dòng ${i + 1}`} disabled={saving}
              onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))}
            />
          </div>
        ))}
      </div>
      <AddRowButton
        label="Thêm phẫu thuật/thủ thuật" disabled={saving || rows.length >= LIMITS.surgery}
        onClick={() => setRows(rs => [...rs, { id: nextId(), ten: '', ngay: '', ghi_chu: '' }])}
      />
    </EditorShell>
  )
}
