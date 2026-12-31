import { useMemo, useState } from 'react'
import { useBeds, useReferenceData, useRooms } from '@/features/worklist/hooks/useWorklist'
import { ApiError } from '@/shared/api/http'
import { can, deniedReason } from '@/shared/lib/auth'
import { genderLabel, todayInput } from '@/shared/lib/format'
import { bedOptions, findRoom, roomOptions, withCurrent } from '@/shared/lib/roomBed'
import type { AppUser, Gender, WorklistRow } from '@/shared/lib/types'
import { Button, Input, Modal, Select } from '@/shared/ui/controls'
import { useConfirmClose } from '@/shared/ui/ConfirmDialog'
import { useToast } from '@/shared/ui/Toast'
import { Download, Warning } from '@/shared/ui/Icon'
import { updateImagingOrder, updatePatient, updateStudy } from '../api/studiesApi'
import { type UpdateStudyFormState, buildUpdatePayloads } from '../lib/updatePayloads'
import { messageFor } from './AddStudyModal'

/** Nhóm dữ liệu quyết định trường được gửi tới endpoint nào khi lưu. */
type Target = 'patient' | 'order' | 'study'

interface FieldDef {
  key: keyof FormState
  label: string
  target: Target
  /** Trường định danh bệnh nhân — `CLINICIAN` chỉ xem (`doc/06-rbac-matrix.md` mục 5, D24). */
  identityField?: boolean
  /** Chỉ TECHNICIAN sửa được (ví dụ `study_instance_uid`). */
  techOnly?: boolean
  type?: 'text' | 'date' | 'select'
  options?: { value: string; label: string }[]
  /** Hiển thị giá trị cho bảng so sánh (mặc định là chính chuỗi trong form). */
  display?: (value: string) => string
}

const IDENTITY_LOCK_TOOLTIP = 'Chỉ KTV hoặc Admin được sửa trường này'
const STUDY_FIELD_TOOLTIP =
  'Lưu qua PATCH /studies/{id} — đã có trong openapi.yaml, backend đang làm (KAN-34)'

/**
 * "Cập nhật ca chụp" (IN-04) — so sánh thông tin hiện tại ↔ thông tin cập nhật.
 *
 * Lưu thật (Task 7): trường của bệnh nhân đi `PATCH /patients/{id}`, trường của chỉ định đi
 * `PATCH /imaging-orders/{id}`. Trường của **ca chụp** (máy chụp, StudyInstanceUID) xem trước
 * được thay đổi trên giao diện (Task 11) rồi lưu qua `PATCH /studies/{id}`; backend bản cũ chưa
 * cài endpoint này (KAN-34) trả 404/405 thì màn hình báo "đã lưu một phần".
 */
export function UpdateStudyModal({ open, onClose, row, user, onSaved }: {
  open: boolean
  onClose: () => void
  row: WorklistRow | null
  user: AppUser
  onSaved: () => void
}) {
  const reference = useReferenceData()
  // Ổn định danh tính mảng: `?? []` tạo mảng mới mỗi render làm `fields`/`changed` tính lại liên tục.
  const devices = useMemo(() => reference.data?.devices ?? [], [reference.data])

  // Chỉ TECHNICIAN sửa trường định danh (D24); CLINICIAN bị khóa, chỉ xem. ADMIN không mở được modal này.
  const lockIdentityFields = !user.roles.some(r => r === 'TECHNICIAN')
  const allowed = can(user, 'patient.update')

  const initial = useMemo(() => (row ? formOf(row) : emptyForm()), [row])
  const [form, setForm] = useState<FormState>(initial)

  // Buồng/giường chọn trong danh mục của khoa chỉ định (`doc/17`); chỉ nội trú, chỉ vai trò `bed.assign`.
  // Khoa của chỉ định không đổi được ở màn này nên lấy thẳng từ `row`.
  const canPickBed = can(user, 'bed.assign')
  const isInpatient = form.patientClass === 'INPATIENT'
  const pickEnabled = open && canPickBed && isInpatient
  const reloadKey = open ? 1 : 0
  const rooms = useRooms(row?.order.orderingDepartmentId ?? null, pickEnabled, reloadKey)
  const selectedRoom = findRoom(rooms.data ?? [], form.room)
  const beds = useBeds(selectedRoom?.id ?? null, pickEnabled, reloadKey)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  /*
   * Chỉ nạp lại form khi mở modal hoặc đổi sang ca khác — **không** phụ thuộc `initial`.
   * `initial` được tính lại mỗi lần `row` đổi, kể cả ngay sau khi lưu xong (worklist tải lại);
   * nếu để nó trong deps thì thông báo "chưa lưu được máy chụp" vừa hiện đã bị xóa.
   * Giữ nguyên form sau khi lưu còn cho bảng so sánh tự rút lại đúng phần chưa lưu được.
   */
  const studyId = row?.study.id
  // Đồng bộ ngay trong lúc render (mẫu "điều chỉnh state khi prop đổi") chứ không dùng effect: với effect,
  // lần render đầu sau khi mở còn mang form của lần trước nên `changed` tính ra "đã sửa" và phím Esc bấm
  // đúng lúc đó sẽ hiện hộp "Thoát mà không lưu?" dù người dùng chưa đổi gì.
  const syncKey = open ? (studyId ?? null) : null
  const [syncedKey, setSyncedKey] = useState<number | null>(null)
  if (syncKey !== syncedKey) {
    setSyncedKey(syncKey)
    if (syncKey !== null) {
      setForm(row ? formOf(row) : emptyForm())
      setError(null)
      setNotice(null)
      setBusy(false)
    }
  }

  const fields = useMemo<FieldDef[]>(() => [
    { key: 'patientCode', label: 'Mã bệnh nhân', target: 'patient', identityField: true },
    { key: 'fullName', label: 'Họ tên', target: 'patient', identityField: true },
    { key: 'dateOfBirth', label: 'Ngày sinh', target: 'patient', identityField: true, type: 'date' },
    {
      key: 'gender', label: 'Giới tính', target: 'patient', identityField: true, type: 'select',
      // Chỉ Nam / Nữ (quyết định của nhóm, 2026-12-23); hồ sơ cũ mang giá trị khác vẫn hiện đúng nhãn.
      options: [{ value: 'M', label: 'Nam' }, { value: 'F', label: 'Nữ' }],
      display: v => genderLabel(v as Gender),
    },
    { key: 'socialInsuranceNo', label: 'Mã BHXH', target: 'patient', identityField: true },
    { key: 'phone', label: 'Điện thoại', target: 'patient' },
    { key: 'address', label: 'Địa chỉ', target: 'patient' },
    { key: 'visitCode', label: 'Mã LSVV', target: 'order' },
    { key: 'orderingDoctorName', label: 'Bác sĩ chỉ định', target: 'order' },
    {
      key: 'patientClass', label: 'Loại bệnh nhân', target: 'order', type: 'select',
      options: [{ value: 'OUTPATIENT', label: 'Ngoại trú' }, { value: 'INPATIENT', label: 'Nội trú' }],
      display: v => (v === 'INPATIENT' ? 'Nội trú' : 'Ngoại trú'),
    },
    // Hai ô này là ô chọn từ danh mục; danh sách lựa chọn dựng lúc hiển thị (`optionsOf`) vì phụ thuộc
    // khoa, buồng đang chọn và dữ liệu tải bất đồng bộ.
    { key: 'room', label: 'Buồng', target: 'order', type: 'select' },
    { key: 'bed', label: 'Giường', target: 'order', type: 'select' },
    { key: 'clinicalDiagnosis', label: 'Chẩn đoán ban đầu', target: 'order' },
    {
      // Task 11: ô đổi máy chụp, nguồn dữ liệu từ GET /devices.
      key: 'deviceId', label: 'Máy chụp', target: 'study', type: 'select',
      options: devices.map(d => ({ value: String(d.id), label: `${d.name} (${d.modality})` })),
      display: v => (v ? devices.find(d => String(d.id) === v)?.name ?? `Máy #${v}` : '—'),
    },
    // Chỉ TECHNICIAN được đặt UID (backend StudyServiceImpl.update trả 403 cho vai trò khác).
    { key: 'studyInstanceUid', label: 'StudyInstanceUID', target: 'study', techOnly: true },
  ], [devices])

  // Task 11: chỉ những trường thực sự đổi mới vào bảng so sánh.
  const changed = useMemo(
    () => fields.filter(f => form[f.key] !== initial[f.key]),
    [fields, form, initial],
  )

  const toast = useToast()
  // Đang có trường đã đổi mà bấm thoát (X, Esc, bấm ra ngoài, "Hủy") thì hỏi lại trước khi bỏ.
  const guard = useConfirmClose(open, changed.length > 0, onClose, {
    title: 'Thoát mà không lưu?',
    message: `Bạn đã sửa ${changed.length} trường nhưng chưa bấm Lưu. Thoát bây giờ thì các thay đổi này sẽ mất.`,
  })

  if (!open || !row) return null

  const isLocation = (f: FieldDef) => f.key === 'room' || f.key === 'bed'

  // Bác sĩ chỉ đổi được bác sĩ chỉ định trên chỉ định của mình (D34). So tên ở đây chỉ để khóa ô cho đúng;
  // backend kiểm lại theo tài khoản.
  const lockDoctor = user.roles.includes('CLINICIAN') && initial.orderingDoctorName !== user.fullName

  const isLocked = (f: FieldDef) =>
    (f.key === 'orderingDoctorName' && lockDoctor)
    || ((f.identityField || f.techOnly) && lockIdentityFields) || f.key === 'patientCode' || !allowed
    || (isLocation(f) && (!canPickBed || !isInpatient || (f.key === 'bed' && !selectedRoom)))

  /** Lựa chọn của ô select: buồng/giường lấy từ danh mục, ô khác dùng `options` khai báo sẵn. */
  const optionsOf = (f: FieldDef) => {
    if (f.key === 'room') return withCurrent(roomOptions(rooms.data ?? [], initial.room), form.room)
    if (f.key === 'bed') return withCurrent(bedOptions(beds.data ?? [], initial.bed), form.bed)
    return f.options ?? []
  }

  const placeholderOf = (f: FieldDef) => {
    if (f.key === 'deviceId') return 'Chưa gán máy'
    if (f.key === 'room') return rooms.loading ? 'Đang tải…' : 'Chọn buồng'
    if (f.key === 'bed') return !form.room ? 'Chọn buồng trước' : beds.loading ? 'Đang tải…' : 'Chọn giường'
    return undefined
  }

  const lockReason = (f: FieldDef) => {
    if (!allowed) return deniedReason('patient.update')
    if (isLocation(f) && !canPickBed) return deniedReason('bed.assign')
    if (isLocation(f) && !isInpatient) return 'Chỉ bệnh nhân nội trú mới có buồng/giường'
    if (f.key === 'orderingDoctorName' && lockDoctor) {
      return 'Chỉ bác sĩ đang đứng tên hoặc kỹ thuật viên được đổi bác sĩ chỉ định'
    }
    if (f.key === 'patientCode') return 'Mã bệnh nhân là khóa đối chiếu, không đổi được sau khi tạo'
    if ((f.identityField || f.techOnly) && lockIdentityFields) return IDENTITY_LOCK_TOOLTIP
    return undefined
  }

  const show = (f: FieldDef, value: string) => {
    const text = f.display ? f.display(value) : value
    return text.trim() === '' ? '—' : text
  }

  const save = async () => {
    // Đổi buồng thì giường cũ không còn thuộc buồng mới: bắt buộc chọn lại giường (backend cũng chặn, 422).
    if (isInpatient && form.room !== initial.room && !form.bed) {
      setError('Đã đổi buồng nên phải chọn giường trong buồng mới.')
      toast.warning('Chưa lưu được', ['Đã đổi buồng nên phải chọn giường trong buồng mới.'])
      return
    }
    // Không cho xóa trắng họ tên và mã BHXH khi sửa (backend chỉ chặn BHXH rỗng, không chặn họ tên rỗng).
    const blank = [
      form.socialInsuranceNo !== initial.socialInsuranceNo && !form.socialInsuranceNo.trim() && 'Mã BHXH không được để trống.',
      form.fullName !== initial.fullName && !form.fullName.trim() && 'Họ tên không được để trống.',
    ].filter((m): m is string => Boolean(m))
    if (blank.length > 0) {
      setError(blank.join(' '))
      toast.warning('Chưa lưu được', blank)
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      // Chỉ gửi trường đã đổi — xem Javadoc `buildUpdatePayloads` (gửi cả form làm CLINICIAN bị 403).
      const payloads = buildUpdatePayloads(initial, form)
      const studyChanges = changed.filter(f => f.target === 'study')

      if (payloads.patient) await updatePatient(row.patient.id, payloads.patient)
      if (payloads.order) await updateImagingOrder(row.order.id, payloads.order)

      if (payloads.study) {
        try {
          await updateStudy(row.study.id, payloads.study)
        } catch (err) {
          // Backend bản cũ chưa cài `PATCH /studies/{id}` (KAN-34) sẽ trả 404/405.
          // Nói rõ phần nào chưa lưu được thay vì im lặng bỏ qua.
          if (err instanceof ApiError && (err.status === 404 || err.status === 405)) {
            onSaved()
            const partial = `Chưa lưu được ${studyChanges.map(f => f.label).join(', ')} `
              + '— backend chưa cài PATCH /studies/{id} (KAN-34).'
            setNotice(`Đã lưu thông tin bệnh nhân và chỉ định. ${partial}`)
            toast.warning('Đã lưu một phần', [partial])
            return
          }
          throw err
        }
      }

      onSaved()
      toast.success('Đã cập nhật thông tin', [
        `${row.patient.patientCode} — ${row.patient.fullName}`,
        `Đã đổi: ${changed.map(f => f.label).join(', ')}`,
      ])
      onClose()
    } catch (err) {
      const message = err instanceof ApiError ? messageFor(err) : 'Không gọi được máy chủ, thử lại.'
      setError(message)
      toast.error('Không lưu được thay đổi', [message])
      if (err instanceof ApiError && err.status === 409) {
        // Giường vừa bị người khác xếp: lấy lại danh sách để ô chọn hiện đúng.
        rooms.reload()
        beds.reload()
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
    <Modal
      open={open}
      onClose={guard.requestClose}
      title="Cập nhật ca chụp"
      width={720}
      footer={
        <>
          <span className="mr-auto text-[11px] text-ink-4">
            {changed.length === 0 ? 'Chưa có thay đổi nào' : `${changed.length} trường đã đổi`}
          </span>
          <Button variant="ghost" onClick={guard.requestClose} disabled={busy}>Hủy</Button>
          <Button
            icon={<Download size={12} />}
            disabled={busy || !allowed || changed.length === 0}
            title={allowed ? undefined : deniedReason('patient.update')}
            onClick={() => void save()}
          >
            {busy ? 'Đang lưu…' : 'Lưu'}
          </Button>
        </>
      }
    >
      {!allowed && (
        <div className="mb-3 flex items-start gap-1.5 rounded-md border border-[#f6e0b5] bg-[#fdf9ef] px-2.5 py-2 text-[11.5px] text-[#92400e]">
          <Warning size={13} className="mt-px shrink-0" />
          Bạn chỉ xem được màn này. {deniedReason('patient.update')}.
        </div>
      )}

      <table className="w-full border-collapse overflow-hidden rounded-md border border-line text-[12px]">
        <thead>
          <tr className="bg-[#e7eefb] text-left text-[11.5px] font-semibold text-[#1e3a6b]">
            <th className="w-[150px] border-b border-brand-100 px-2.5 py-2">Trường thông tin</th>
            <th className="w-[210px] border-b border-brand-100 px-2.5 py-2">Thông tin hiện tại</th>
            <th className="border-b border-brand-100 px-2.5 py-2">Thông tin cập nhật</th>
          </tr>
        </thead>
        <tbody>
          {fields.map(f => {
            const isChanged = form[f.key] !== initial[f.key]
            const locked = isLocked(f)
            return (
              <tr key={f.key} className={isChanged ? 'bg-[#fdf9ef]' : 'bg-white'}>
                <td className="border-b border-line-soft px-2.5 py-2 text-ink-3">
                  {f.label}
                  {f.target === 'study' && <span className="ml-1 text-[10px] text-ink-4">(ca chụp)</span>}
                </td>
                <td className="border-b border-line-soft px-2.5 py-2 text-ink-2">{show(f, initial[f.key])}</td>
                <td className="border-b border-line-soft px-2.5 py-1.5">
                  {f.type === 'select' ? (
                    <Select
                      value={form[f.key]}
                      disabled={locked}
                      title={lockReason(f) ?? (f.target === 'study' ? STUDY_FIELD_TOOLTIP : undefined)}
                      onChange={e => setForm(s => ({
                        ...s,
                        [f.key]: e.target.value,
                        // Đổi buồng thì bỏ giường đang chọn (giường thuộc buồng cũ).
                        ...(f.key === 'room' ? { bed: '' } : {}),
                        // Ngoại trú không có buồng/giường (backend tự trả giường khi lưu): bỏ chọn. Quay lại
                        // nội trú trước khi lưu thì khôi phục vị trí ban đầu.
                        ...(f.key === 'patientClass'
                          ? (e.target.value === 'OUTPATIENT'
                            ? { room: '', bed: '' }
                            : { room: initial.room, bed: initial.bed })
                          : {}),
                      }))}
                      options={optionsOf(f)}
                      placeholder={placeholderOf(f)}
                    />
                  ) : (
                    <Input
                      type={f.type === 'date' ? 'date' : 'text'}
                      max={f.key === 'dateOfBirth' ? todayInput() : undefined}
                      value={form[f.key]}
                      disabled={locked}
                      title={lockReason(f) ?? (f.target === 'study' ? STUDY_FIELD_TOOLTIP : undefined)}
                      placeholder={`Nhập ${f.label.toLowerCase()}`}
                      onChange={e => setForm(s => ({ ...s, [f.key]: e.target.value }))}
                    />
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>

      {/* Task 11: bảng so sánh chỉ gồm trường đã đổi, xem trước khi bấm Lưu. */}
      {changed.length > 0 && (
        <div className="mt-3 overflow-hidden rounded-md border border-[#f6e0b5]">
          <div className="flex items-center gap-1.5 bg-[#fdf9ef] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#92400e]">
            <Warning size={13} />
            Những thay đổi sẽ lưu ({changed.length})
          </div>
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="bg-white text-left text-[11px] font-semibold text-ink-4">
                <th className="w-[150px] border-b border-line-soft px-2.5 py-1.5">Trường</th>
                <th className="border-b border-line-soft px-2.5 py-1.5">Hiện tại</th>
                <th className="border-b border-line-soft px-2.5 py-1.5">Sau khi lưu</th>
              </tr>
            </thead>
            <tbody>
              {changed.map(f => (
                <tr key={f.key} className="bg-white">
                  <td className="border-b border-line-soft px-2.5 py-1.5 text-ink-3">{f.label}</td>
                  <td className="border-b border-line-soft px-2.5 py-1.5 text-ink-4 line-through">
                    {show(f, initial[f.key])}
                  </td>
                  <td className="border-b border-line-soft px-2.5 py-1.5 font-medium text-ink">
                    {show(f, form[f.key])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 text-[11px] text-ink-4">
        Mã phiếu {row.order.orderCode} · Mã hồ sơ {row.study.accessionNumber}
      </div>

      {notice && (
        <div className="mt-3 flex items-start gap-1.5 rounded-md border border-[#f6e0b5] bg-[#fdf9ef] px-2.5 py-2 text-[11.5px] text-[#92400e]">
          <Warning size={13} className="mt-px shrink-0" />
          {notice}
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-start gap-1.5 rounded-md border border-[#f7cfcf] bg-[#fdf2f2] px-2.5 py-2 text-[11.5px] text-[#c81e1e]">
          <Warning size={13} className="mt-px shrink-0" />
          {error}
        </div>
      )}
    </Modal>
    {guard.dialog}
    </>
  )
}

/* ------------------------------------------------------------------ Nội bộ */

type FormState = UpdateStudyFormState

const emptyForm = (): FormState => ({
  patientCode: '', fullName: '', dateOfBirth: '', gender: 'U', socialInsuranceNo: '', phone: '',
  address: '', visitCode: '', orderingDoctorName: '', patientClass: 'OUTPATIENT', room: '', bed: '',
  clinicalDiagnosis: '', deviceId: '', studyInstanceUid: '',
})

/** `2026-08-09T…` → `2026-08-09` cho input[type=date]. */
const dateInput = (iso: string | null) => (iso ? iso.slice(0, 10) : '')

function formOf(row: WorklistRow): FormState {
  return {
    patientCode: row.patient.patientCode,
    fullName: row.patient.fullName,
    dateOfBirth: dateInput(row.patient.dateOfBirth),
    gender: row.patient.gender,
    socialInsuranceNo: row.patient.socialInsuranceNo ?? '',
    phone: row.patient.phone ?? '',
    address: row.patient.address ?? '',
    visitCode: row.order.visitCode ?? '',
    orderingDoctorName: row.order.orderingDoctorName,
    patientClass: row.order.patientClass,
    room: row.order.room ?? '',
    bed: row.order.bed ?? '',
    clinicalDiagnosis: row.order.clinicalDiagnosis ?? '',
    deviceId: row.study.deviceId == null ? '' : String(row.study.deviceId),
    studyInstanceUid: row.study.studyInstanceUid ?? '',
  }
}
