import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useAllRooms, useBeds, useReferenceData, useRooms } from '@/features/worklist/hooks/useWorklist'
import { ApiError } from '@/shared/api/http'
import { can, deniedReason } from '@/shared/lib/auth'
import { dash, formatAge, formatDob, genderLabel, todayInput } from '@/shared/lib/format'
import { normalizePhone } from '@/shared/lib/patientDuplicate'
import { bedOptions, findRoom, roomOptions } from '@/shared/lib/roomBed'
import type { AppUser, DobPrecision, Gender, Patient, PatientClass } from '@/shared/lib/types'
import { Button, Input, Modal, Radio, Select, cx } from '@/shared/ui/controls'
import { Edit, Lock, Plus, Search, User, Warning } from '@/shared/ui/Icon'
import { useConfirmClose } from '@/shared/ui/ConfirmDialog'
import { useToast } from '@/shared/ui/Toast'
import {
  type PatientUpdateInput, createImagingOrder, createPatient, searchPatients, updatePatient,
} from '../api/studiesApi'
import { isScheduledInPast, toDateTimeLocalValue } from '../lib/scheduling'

/**
 * "THÊM CA CHỤP" (IN-01/02/03) — gửi dữ liệu thật:
 * `POST /patients` (khi tạo bệnh nhân mới) rồi `POST /imaging-orders` kèm một ca chụp.
 *
 * Backend bắt buộc `studies` không rỗng (`dto.request.ImagingOrderCreateRequest`), nên một lần
 * "Tạo mới" luôn sinh **một chỉ định + một ca chụp**, đúng nghĩa "thêm ca chụp".
 *
 * Ba thay đổi theo góp ý của nhóm (2026-12-03):
 *
 * 1. **Không bắt nhập lại thông tin bác sĩ.** Khoa và tên bác sĩ chỉ định lấy thẳng từ phiên đăng
 *    nhập (`user`), hiện ở dạng chỉ đọc. Vẫn còn nút "Đổi" vì KTV cũng có quyền
 *    `patient.create` và có thể nhập hộ cho bác sĩ khác — khi đó tên người đăng nhập **không**
 *    phải tên bác sĩ chỉ định, không được ghi bừa.
 * 2. **Bệnh nhân đã biết thì hiện chứ không bắt gõ lại.** Mở từ nút "Thêm chỉ định" của panel bên
 *    phải thì `patient` đã có sẵn: hiện thẻ thông tin **chỉ đọc**, muốn sửa phải bấm
 *    "Sửa thông tin bệnh nhân" (tránh sửa nhầm hồ sơ khi chỉ định ca mới).
 * 3. **Bỏ dòng "Còn thiếu: …" mờ ở chân hộp thoại.** Nút "Tạo mới" luôn bấm được; thiếu trường thì
 *    hiện thông báo ở góc trên bên phải (`shared/ui/Toast`) nói rõ lý do chưa hoàn thành được.
 */
export function AddStudyModal({ open, onClose, user, patient = null, visitCode = null, onCreated }: {
  open: boolean
  onClose: () => void
  user: AppUser
  /** Bệnh nhân đang chọn ở worklist — có khi mở từ "Thêm chỉ định", `null` khi mở từ thanh trên. */
  patient?: Patient | null
  /**
   * Mã LSVV của ca đang chọn. Thêm chỉ định cho ca đó thì dùng lại đúng mã lần khám này, không
   * sinh mã mới — nếu không, các chỉ định của cùng một lần vào viện bị tách ra nhiều mã.
   */
  visitCode?: string | null
  onCreated: () => void
}) {
  const reference = useReferenceData()
  const toast = useToast()
  const departments = reference.data?.departments ?? []
  const devices = reference.data?.devices ?? []
  const serviceItems = reference.data?.serviceItems ?? []

  const allowed = can(user, 'patient.create')

  /**
   * - `LOCKED`  — đã biết bệnh nhân, chỉ xem.
   * - `EDIT`    — đang sửa hồ sơ bệnh nhân đã biết.
   * - `NEW`     — khai báo bệnh nhân mới.
   * - `SEARCH`  — tìm bệnh nhân đã có trong hệ thống.
   */
  type PatientMode = 'LOCKED' | 'EDIT' | 'NEW' | 'SEARCH'

  const [mode, setMode] = useState<PatientMode>('NEW')
  const [known, setKnown] = useState<Patient | null>(null)
  const [form, setForm] = useState(() => emptyForm())
  // Bản form "nguyên trạng" lúc mở: so với `form` để biết người dùng đã nhập gì chưa (để hỏi khi thoát).
  const [pristine, setPristine] = useState(form)
  const [searchResults, setSearchResults] = useState<Patient[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [savingPatient, setSavingPatient] = useState(false)
  const [editDoctor, setEditDoctor] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  // Cảnh báo MỀM trùng số điện thoại: hồ sơ khác đang dùng số này (tra cứu khi rời ô Điện thoại). Không
  // chặn gì — trùng cả họ tên và ngày sinh thì backend mới chặn 409 `PATIENT_SUSPECTED_DUPLICATE_PHONE`.
  const [phoneMatches, setPhoneMatches] = useState<Patient[]>([])
  // Số (đã chuẩn hóa) vừa tra cứu — để không gọi lại khi rời ô mà số không đổi — và số thứ tự lần tra
  // cứu mới nhất — để bỏ kết quả trả về muộn của lần tra cứu cũ.
  const lastLookedUpPhone = useRef<string | null>(null)
  const phoneLookupSeq = useRef(0)
  // Mốc sớm nhất được hẹn = phút hiện tại lúc mở form (cũng là giá trị mặc định của ô thời gian).
  const minScheduledAt = pristine.scheduledAt
  const pickIdPrefix = useId()

  useEffect(() => {
    if (!open) return
    setMode(patient ? 'LOCKED' : 'NEW')
    setKnown(patient)
    const initialForm = patient ? formFromPatient(patient, user) : emptyForm(user)
    setForm(initialForm)
    setPristine(initialForm)
    setSearchResults(null)
    setEditDoctor(false)
    setError(null)
    setFieldErrors({})
    setBusy(false)
    setSavingPatient(false)
    setPhoneMatches([])
    lastLookedUpPhone.current = null
    phoneLookupSeq.current += 1
  }, [open, patient, user])

  // Khoa chỉ định mặc định = khoa của người đăng nhập (`emptyForm(user)` đã gán sẵn). Effect này chỉ
  // gán lại khi form chưa có khoa và khoa đó có trong danh mục (danh mục khoa nạp bất đồng bộ).
  useEffect(() => {
    if (!open || !user.departmentId || departments.length === 0) return
    const mine = departments.find(d => d.id === user.departmentId)
    if (!mine) return
    // Khoa mặc định không phải do người dùng nhập: cập nhật cả bản nguyên trạng để không tính là thay đổi.
    setForm(f => (f.departmentId ? f : { ...f, departmentId: String(mine.id) }))
    setPristine(p => (p.departmentId ? p : { ...p, departmentId: String(mine.id) }))
  }, [open, user.departmentId, departments])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm(f => ({ ...f, [key]: value }))

  // Khoa → Buồng → Giường: chọn trong danh mục (`doc/17`), không gõ tay. Chỉ nội trú mới có giường,
  // và chỉ vai trò có quyền `bed.assign` (ADMIN, CLINICIAN) mới chọn được.
  const canPickBed = can(user, 'bed.assign')
  const isInpatient = form.patientClass === 'INPATIENT'
  const pickEnabled = open && isInpatient && canPickBed
  // `open ? 1 : 0` đổi mỗi lần mở hộp thoại nên danh sách (cờ hết chỗ / giường có người) luôn mới.
  const reloadKey = open ? 1 : 0
  const rooms = useRooms(form.departmentId ? Number(form.departmentId) : null, pickEnabled, reloadKey)
  const selectedRoom = findRoom(rooms.data ?? [], form.room)
  const beds = useBeds(selectedRoom?.id ?? null, pickEnabled, reloadKey)

  // Khoa chỉ định không có buồng nào trong danh mục (ví dụ khoa CĐHA): ô chọn buồng rỗng, trước đây
  // người dùng chỉ thấy một ô xám và tưởng phải gõ tay. Nạp cả danh mục để nói rõ khoa nào mới có
  // buồng — buồng khoa khác KHÔNG được chọn vì backend chặn (`422 ROOM_NOT_IN_DEPARTMENT`).
  const departmentHasNoRoom = pickEnabled && !!form.departmentId && !rooms.loading
    && !rooms.error && (rooms.data ?? []).length === 0
  const roomCatalog = useAllRooms(departmentHasNoRoom, reloadKey)
  const wardDepartmentNames = useMemo(() => {
    const ids = new Set((roomCatalog.data ?? []).map(r => r.departmentId))
    return departments.filter(d => ids.has(d.id)).map(d => d.name)
  }, [roomCatalog.data, departments])

  const missing = useMemo(() => {
    const out: string[] = []
    if (mode === 'NEW') {
      // Mã bệnh nhân KHÔNG còn nằm trong danh sách bắt buộc: backend tự cấp theo thứ tự trong ngày.
      if (!form.fullName.trim()) out.push('Họ tên')
      if (form.gender !== 'M' && form.gender !== 'F') out.push('Giới tính')
      if (!form.socialInsuranceNo.trim()) out.push('Mã BHXH')
    } else if (!known) {
      out.push('Bệnh nhân (chưa chọn hồ sơ nào)')
    } else if (!known.socialInsuranceNo?.trim()) {
      // Hồ sơ cũ (tạo trước khi BHXH bắt buộc) chưa có mã: phải bổ sung qua "Sửa thông tin bệnh nhân".
      out.push('Mã BHXH (hồ sơ chưa có — bổ sung qua "Sửa thông tin bệnh nhân")')
    }
    if (!form.departmentId) out.push('Khoa chỉ định')
    if (!form.orderingDoctorName.trim()) out.push('Bác sĩ chỉ định')
    if (form.room && !form.bed) out.push('Giường (đã chọn buồng nhưng chưa chọn giường)')
    if (!form.serviceItemId) out.push('Dịch vụ chụp')
    if (!form.scheduledAt) out.push('Thời gian chụp dự kiến')
    return out
  }, [mode, known, form])

  const dirty = (Object.keys(form) as (keyof typeof form)[]).some(k => form[k] !== pristine[k])
  const guard = useConfirmClose(open, dirty && !busy, onClose, {
    title: 'Thoát mà không tạo chỉ định?',
    message: 'Thông tin bạn đã nhập chưa được lưu. Thoát bây giờ thì sẽ mất.',
  })

  if (!open) return null

  const departmentName = departments.find(d => String(d.id) === form.departmentId)?.name ?? null

  const runSearch = async () => {
    setSearching(true)
    setError(null)
    try {
      // Dùng `q` (khớp mã HOẶC họ tên HOẶC BHXH) thay vì chỉ `patientCode`. Trước đây ô này chỉ
      // tìm được theo mã, nên KTV tiếp nhận lại một bệnh nhân không nhớ mã thì không tìm ra hồ sơ
      // cũ và buộc phải tạo mới -> sinh hồ sơ trùng người (lỗi DUP-02 kéo theo DUP-01).
      // `doc/13` US-KTV-02 vốn yêu cầu tìm được theo họ tên.
      const page = await searchPatients({ q: form.searchCode.trim() || undefined })
      setSearchResults(page.items)
      if (page.items.length === 0) {
        toast.warning('Không tìm thấy bệnh nhân nào', ['Thử tìm bằng họ tên hoặc mã BHXH.'])
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không tìm được bệnh nhân.'
      setError(msg)
      toast.error('Không tìm được bệnh nhân', [msg])
    } finally {
      setSearching(false)
    }
  }

  /**
   * Tra cứu hồ sơ khác đang dùng số điện thoại này để cảnh báo mềm. Lỗi tra cứu bị bỏ qua có chủ ý: cảnh
   * báo chỉ để hỗ trợ, không được cản việc lưu — backend vẫn tự kiểm lại và chặn 409 khi trùng người.
   */
  const lookupPhone = async (rawPhone: string, force = false) => {
    const normalized = normalizePhone(rawPhone)
    if (!normalized) {
      phoneLookupSeq.current += 1
      lastLookedUpPhone.current = null
      setPhoneMatches([])
      return
    }
    if (!force && normalized === lastLookedUpPhone.current) return
    lastLookedUpPhone.current = normalized
    const seq = ++phoneLookupSeq.current
    try {
      const page = await searchPatients({ phone: normalized })
      if (seq === phoneLookupSeq.current) setPhoneMatches(page.items.filter(p => p.id !== known?.id))
    } catch {
      if (seq === phoneLookupSeq.current) setPhoneMatches([])
    }
  }

  const pick = (p: Patient) => {
    setPhoneMatches([])
    setKnown(p)
    setForm(f => ({ ...f, ...patientFields(p) }))
    setMode('LOCKED')
    setSearchResults(null)
  }

  /** Lưu riêng phần hồ sơ bệnh nhân (`PATCH /patients/{id}`), không đụng tới chỉ định. */
  const savePatientEdits = async () => {
    if (!known) return
    const blank = [
      !form.fullName.trim() && 'Họ tên không được để trống.',
      form.gender !== 'M' && form.gender !== 'F' && 'Giới tính chỉ chọn Nam hoặc Nữ.',
      !form.socialInsuranceNo.trim() && 'Mã BHXH không được để trống.',
    ].filter((m): m is string => Boolean(m))
    if (blank.length > 0) {
      setFieldErrors({
        ...(!form.fullName.trim() ? { full_name: 'bắt buộc' } : {}),
        ...(form.gender !== 'M' && form.gender !== 'F' ? { gender: 'bắt buộc' } : {}),
        ...(!form.socialInsuranceNo.trim() ? { social_insurance_no: 'bắt buộc' } : {}),
      })
      toast.error('Chưa lưu được hồ sơ bệnh nhân', blank)
      return
    }
    // Chỉ gửi trường thực sự đổi: ngoài TECHNICIAN thì đổi trường định danh (họ tên, ngày sinh, giới
    // tính, BHXH) là 403 (D24). Backend chỉ tính là đổi khi giá trị khác hiện tại, nhưng mock chặn cả
    // khi gửi lại y nguyên — gửi cả form thì BS lâm sàng chỉ sửa địa chỉ cũng bị mock từ chối.
    const before = patientFields(known)
    const changes: PatientUpdateInput = {}
    if (form.fullName.trim() !== before.fullName) changes.fullName = form.fullName.trim()
    if (form.dateOfBirth !== before.dateOfBirth || form.dobPrecision !== before.dobPrecision) {
      changes.dateOfBirth = form.dateOfBirth || null
      changes.dobPrecision = form.dobPrecision
    }
    if (form.gender !== before.gender && form.gender !== '') changes.gender = form.gender
    if (form.socialInsuranceNo.trim() !== before.socialInsuranceNo) {
      changes.socialInsuranceNo = form.socialInsuranceNo.trim() || null
    }
    if (form.phone.trim() !== before.phone) changes.phone = form.phone.trim() || null
    if (form.address.trim() !== before.address) changes.address = form.address.trim() || null
    if (Object.keys(changes).length === 0) {
      setMode('LOCKED')
      toast.info('Không có thay đổi nào để lưu')
      return
    }

    setSavingPatient(true)
    setError(null)
    try {
      const updated = await updatePatient(known.id, changes)
      setKnown(updated)
      setForm(f => ({ ...f, ...patientFields(updated) }))
      setMode('LOCKED')
      toast.success('Đã lưu thông tin bệnh nhân', [`${updated.patientCode} — ${updated.fullName}`])
    } catch (err) {
      const msg = err instanceof ApiError ? messageFor(err) : 'Không gọi được máy chủ, thử lại.'
      setError(msg)
      toast.error('Không lưu được thông tin bệnh nhân', [msg])
      if (err instanceof ApiError && err.code === 'PATIENT_SUSPECTED_DUPLICATE_PHONE') {
        void lookupPhone(form.phone, true)
      }
    } finally {
      setSavingPatient(false)
    }
  }

  const submit = async () => {
    // Trước đây nút này bị `disabled` khi thiếu trường, người dùng bấm không được mà dòng giải
    // thích lại quá mờ. Nay nút luôn bấm được và lý do hiện rõ ở góc trên bên phải.
    if (missing.length > 0) {
      toast.error('Chưa hoàn thành được chỉ định', [
        'Các trường bắt buộc sau còn trống:',
        ...missing,
      ])
      setFieldErrors(Object.fromEntries(missing.map(m => [FIELD_KEY[m] ?? m, 'bắt buộc'])))
      return
    }
    if (mode === 'EDIT') {
      toast.warning('Đang sửa thông tin bệnh nhân', ['Lưu hoặc hủy phần sửa hồ sơ trước khi tạo chỉ định.'])
      return
    }
    // Lịch hẹn không được ở quá khứ. Ô nhập đã có `min`, nhưng gõ tay vẫn nhập được giá trị cũ nên kiểm lại ở đây.
    if (isScheduledInPast(form.scheduledAt, minScheduledAt)) {
      setFieldErrors({ scheduled_at: 'không được ở quá khứ' })
      toast.error('Thời gian chụp dự kiến không hợp lệ', ['Đây là lịch hẹn nên không được chọn thời điểm đã qua.'])
      return
    }

    setBusy(true)
    setError(null)
    setFieldErrors({})
    try {
      // Hồ sơ mới: `createPatient` KHÔNG gửi `patient_code` — backend cấp mã theo thứ tự tiếp nhận
      // trong ngày (`rule.PatientCodeGenerator`). Giữ lại mã vừa cấp để hiện trong thông báo, vì
      // người dùng không còn tự biết mã của bệnh nhân mình vừa tạo.
      const created = mode === 'NEW'
        ? await createPatient({
          fullName: form.fullName.trim(),
          dateOfBirth: form.dateOfBirth || null,
          dobPrecision: form.dobPrecision,
          gender: form.gender as Gender,
          socialInsuranceNo: form.socialInsuranceNo.trim(),
          phone: form.phone.trim() || null,
          address: form.address.trim() || null,
        })
        : null
      const patientId = created ? created.id : known!.id
      const createdCode = created?.patientCode ?? null

      await createImagingOrder({
        patientId,
        // Mã LSVV KHÔNG còn do bác sĩ gõ. Thêm chỉ định vào ca đang chọn thì gửi lại đúng mã
        // lần khám của ca đó; tạo mới hoàn toàn thì gửi `null`: backend dùng lại mã lần khám trong
        // ngày của bệnh nhân nếu có, chưa có thì cấp mã mới theo thứ tự trong ngày.
        visitCode: visitCode ?? null,
        orderingDepartmentId: Number(form.departmentId),
        orderingDoctorName: form.orderingDoctorName.trim(),
        patientClass: form.patientClass,
        room: form.room.trim() || null,
        bed: form.bed.trim() || null,
        clinicalDiagnosis: form.clinicalDiagnosis.trim() || null,
        orderedAt: null,
        studies: [{
          serviceItemId: Number(form.serviceItemId),
          deviceId: form.deviceId ? Number(form.deviceId) : null,
          // `datetime-local` trả "YYYY-MM-DDTHH:mm"; backend dùng LocalDateTime nên thêm giây.
          scheduledAt: `${form.scheduledAt}:00`,
        }],
      })

      toast.success('Đã tạo chỉ định và ca chụp', [
        `Bệnh nhân: ${form.fullName.trim() || known?.fullName || ''}`,
        ...(createdCode ? [`Mã bệnh nhân hệ thống cấp: ${createdCode}`] : []),
      ])
      onCreated()
      onClose()
    } catch (err) {
      if (err instanceof ApiError) {
        const msg = messageFor(err)
        setError(msg)
        setFieldErrors(Object.fromEntries(
          err.details.filter(d => d.field).map(d => [d.field!, d.issue ?? 'không hợp lệ']),
        ))
        toast.error('Chưa hoàn thành được chỉ định', [msg])
        // Chặn vì trùng người: hiện luôn hồ sơ cũ để bấm "Dùng hồ sơ này", khỏi phải tự tìm lại.
        if (err.code === 'PATIENT_SUSPECTED_DUPLICATE_PHONE') void lookupPhone(form.phone, true)
        // Giường vừa bị người khác xếp (hoặc buồng vừa đầy): lấy lại danh sách để ô chọn hiện đúng.
        if (BED_ERROR_CODES.has(err.code)) {
          rooms.reload()
          beds.reload()
          setForm(f => ({ ...f, bed: '' }))
        }
      } else {
        setError('Không gọi được máy chủ, thử lại.')
        toast.error('Chưa hoàn thành được chỉ định', ['Không gọi được máy chủ, thử lại.'])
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
      title="THÊM CA CHỤP"
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={guard.requestClose} disabled={busy}>Hủy</Button>
          <Button
            icon={<Plus size={12} />}
            // Chỉ khóa khi đang gửi hoặc không đủ quyền. Thiếu trường **không** khóa nút nữa —
            // bấm vào sẽ hiện thông báo nói rõ thiếu gì.
            disabled={busy || !allowed}
            title={allowed ? undefined : deniedReason('patient.create')}
            onClick={() => void submit()}
          >
            {busy ? 'Đang tạo…' : 'Tạo mới'}
          </Button>
        </>
      }
    >
      {!allowed && (
        <div className="mb-3 flex items-start gap-1.5 rounded-md border border-[#f6e0b5] bg-[#fdf9ef] px-2.5 py-2 text-[11.5px] text-[#92400e]">
          <Warning size={13} className="mt-px shrink-0" />
          Bạn chỉ xem được form này. {deniedReason('patient.create')}.
        </div>
      )}

      {/* ----------------------------------------------------------- Bệnh nhân */}
      <div className="mb-2 flex items-center gap-2">
        <div className="section-label">Bệnh nhân</div>
        <div className="ml-auto flex items-center gap-1.5">
          {(mode === 'LOCKED' || mode === 'EDIT') && known && (
            <Button
              variant="ghost"
              icon={mode === 'EDIT' ? <Lock size={12} /> : <Edit size={12} />}
              disabled={!allowed || savingPatient}
              onClick={() => {
                if (mode === 'EDIT') {
                  setForm(f => ({ ...f, ...patientFields(known) }))
                  setMode('LOCKED')
                } else {
                  setMode('EDIT')
                }
              }}
            >
              {mode === 'EDIT' ? 'Thôi sửa' : 'Sửa thông tin bệnh nhân'}
            </Button>
          )}
          {!patient && mode !== 'EDIT' && (
            <Button
              variant="ghost"
              icon={mode === 'SEARCH' ? <User size={12} /> : <Search size={12} />}
              onClick={() => {
                setError(null)
                if (mode === 'SEARCH') {
                  setKnown(null)
                  setForm(f => ({ ...f, ...blankPatientFields() }))
                  setMode('NEW')
                } else {
                  setSearchResults(null)
                  setMode('SEARCH')
                }
              }}
            >
              {mode === 'SEARCH' ? 'Khai báo bệnh nhân mới' : 'Tìm bệnh nhân đã có'}
            </Button>
          )}
        </div>
      </div>

      {mode === 'LOCKED' && known && (
        <PatientCard patient={known} />
      )}

      {mode === 'SEARCH' && (
        <div className="mb-3">
          <div className="mb-1 text-[11.5px] text-ink-3">Tìm bệnh nhân đã có *</div>
          <div className="flex gap-2">
            <Input
              withSearchIcon
              placeholder="Nhập mã bệnh nhân, họ tên hoặc mã BHXH"
              value={form.searchCode}
              onChange={e => set('searchCode', e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') void runSearch() }}
            />
            <Button icon={<Search size={12} />} className="shrink-0 px-3" disabled={searching} onClick={() => void runSearch()}>
              {searching ? 'Đang tìm…' : 'Tìm kiếm'}
            </Button>
          </div>

          <div className="mt-2 space-y-1">
            {searchResults?.length === 0 && (
              <p className="text-[11.5px] text-ink-4">Không tìm thấy bệnh nhân nào khớp từ khóa đã nhập.</p>
            )}
            {searchResults?.map(p => (
              <label
                key={p.id}
                htmlFor={`${pickIdPrefix}-${p.id}`}
                className={cx(
                  'flex cursor-pointer items-start gap-2.5 rounded-md border px-2.5 py-2 transition-colors',
                  known?.id === p.id ? 'border-brand-200 bg-brand-50' : 'border-line bg-white hover:bg-line-soft',
                )}
              >
                <span className="pt-0.5">
                  <Radio id={`${pickIdPrefix}-${p.id}`} checked={known?.id === p.id} onChange={() => pick(p)} />
                </span>
                <span className="leading-snug">
                  <span className="block text-[12px] font-medium text-ink">{p.fullName}</span>
                  <span className="mt-0.5 block text-[11px] text-ink-4">
                    {p.patientCode} · {formatDob(p.dateOfBirth, p.dobPrecision)}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      {(mode === 'NEW' || mode === 'EDIT') && (
        <>
          {/*
            Mã bệnh nhân KHÔNG còn là ô nhập. Nghiệp vụ tiếp nhận vốn cấp mã theo thứ tự bệnh nhân
            trong ngày, nên để người dùng gõ tay là vừa chậm vừa dễ trùng (409 PATIENT_DUPLICATE_CODE).
            - `NEW`  — chưa có mã, hiện chữ "Tự cấp khi lưu"; backend sinh lúc `POST /patients`.
            - `EDIT` — hồ sơ đã có mã, hiện chỉ đọc (`PATCH /patients/{id}` không đổi được mã).
            Các trường người dùng hay phải nhập (họ tên, điện thoại, giới tính, Mã BHXH) đưa lên trên cùng.
          */}
          <Row>
            <Field label="Họ tên *" span={2} error={fieldErrors.full_name}>
              <Input placeholder="Nhập họ tên" value={form.fullName} onChange={e => set('fullName', e.target.value)} />
            </Field>
            <Field label="Điện thoại">
              <Input
                type="tel"
                inputMode="tel"
                placeholder="Ví dụ: 0912345678"
                value={form.phone}
                onChange={e => {
                  set('phone', e.target.value)
                  // Đang gõ lại thì cảnh báo cũ không còn đúng: xóa và hủy lần tra cứu đang chạy.
                  setPhoneMatches([])
                  lastLookedUpPhone.current = null
                  phoneLookupSeq.current += 1
                }}
                onBlur={() => void lookupPhone(form.phone)}
              />
            </Field>
          </Row>

          {phoneMatches.length > 0 && (
            <div
              role="alert"
              className="mb-2.5 rounded-md border border-[#f6e0b5] bg-[#fdf9ef] px-2.5 py-2 text-[11.5px] text-[#92400e]"
            >
              <div className="flex items-start gap-1.5">
                <Warning size={13} className="mt-px shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">
                    Số điện thoại này đang gắn với {phoneMatches.length} hồ sơ khác
                  </div>
                  <ul className="mt-1 space-y-1">
                    {phoneMatches.map(p => (
                      <li key={p.id} className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate">
                          {p.fullName} · {p.patientCode} · {formatDob(p.dateOfBirth, p.dobPrecision)}
                        </span>
                        {mode === 'NEW' && (
                          <Button className="shrink-0 px-2" onClick={() => pick(p)}>Dùng hồ sơ này</Button>
                        )}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-1.5 text-[11px] opacity-80">
                    Nếu là người khác (ví dụ người thân dùng chung số) thì cứ tiếp tục. Trùng cả họ tên và
                    ngày sinh thì hệ thống sẽ không cho {mode === 'NEW' ? 'tạo mới' : 'lưu'}.
                  </div>
                </div>
                <button
                  type="button"
                  className="focus-ring shrink-0 rounded px-1.5 py-0.5 text-[11px] underline"
                  onClick={() => setPhoneMatches([])}
                >
                  Đây là người khác
                </button>
              </div>
            </div>
          )}

          <Row>
            <Field label="Giới tính *" error={fieldErrors.gender}>
              <Select
                placeholder="Chọn giới tính"
                value={form.gender}
                onChange={e => set('gender', e.target.value as Gender | '')}
                options={GENDER_OPTIONS}
              />
            </Field>
            <Field label="Mã bệnh nhân" error={fieldErrors.patient_code}>
              <PatientCodeBox code={mode === 'EDIT' ? form.patientCode : null} />
            </Field>
            <Field label="Mã BHXH *" error={fieldErrors.social_insurance_no}>
              <Input value={form.socialInsuranceNo} onChange={e => set('socialInsuranceNo', e.target.value)} />
            </Field>
          </Row>

          <Row>
            <Field label="Ngày sinh">
              {/* `max` chặn ngày sinh ở tương lai ngay tại trình duyệt (lỗi L1). */}
              <Input
                type="date"
                max={todayInput()}
                value={form.dateOfBirth}
                onChange={e => set('dateOfBirth', e.target.value)}
              />
            </Field>
            <Field label="Độ chính xác ngày sinh">
              <Select
                value={form.dobPrecision}
                onChange={e => set('dobPrecision', e.target.value as DobPrecision)}
                options={[
                  { value: 'DAY', label: 'Đủ ngày' },
                  { value: 'MONTH', label: 'Chỉ tháng' },
                  { value: 'YEAR', label: 'Chỉ năm' },
                ]}
              />
            </Field>
            <Field label="Địa chỉ">
              <Input value={form.address} onChange={e => set('address', e.target.value)} />
            </Field>
          </Row>

          {mode === 'EDIT' && (
            <div className="mb-1 flex justify-end">
              <Button disabled={savingPatient} onClick={() => void savePatientEdits()}>
                {savingPatient ? 'Đang lưu…' : 'Lưu thông tin bệnh nhân'}
              </Button>
            </div>
          )}
        </>
      )}

      {/* ------------------------------------------------------------ Chỉ định */}
      <div className="mb-2 mt-3 section-label">Chỉ định</div>

      <PrescriberBlock
        editing={editDoctor}
        departmentName={departmentName}
        doctorName={form.orderingDoctorName}
        referenceLoading={reference.loading}
        departmentOptions={departments.map(d => ({ value: String(d.id), label: d.name }))}
        departmentId={form.departmentId}
        onToggleEdit={() => setEditDoctor(v => !v)}
        onDepartmentChange={v => setForm(f => ({ ...f, departmentId: v, room: '', bed: '' }))}
        onDoctorChange={v => set('orderingDoctorName', v)}
        onReset={() => {
          setForm(f => {
            const departmentId = user.departmentId ? String(user.departmentId) : f.departmentId
            // Đổi khoa thì buồng/giường cũ không còn thuộc khoa đó: bỏ chọn.
            return {
              ...f,
              orderingDoctorName: user.fullName,
              departmentId,
              ...(departmentId !== f.departmentId ? { room: '', bed: '' } : {}),
            }
          })
          setEditDoctor(false)
        }}
      />

      <Row>
        <Field label="Loại bệnh nhân">
          <Select
            value={form.patientClass}
            onChange={e => {
              const patientClass = e.target.value as PatientClass
              // Ngoại trú không có buồng/giường: bỏ chọn cũ để không gửi nhầm lên backend (422).
              setForm(f => ({ ...f, patientClass, ...(patientClass === 'OUTPATIENT' ? { room: '', bed: '' } : {}) }))
            }}
            options={[
              { value: 'OUTPATIENT', label: 'Ngoại trú' },
              { value: 'INPATIENT', label: 'Nội trú' },
            ]}
          />
        </Field>
        <Field label="Buồng" error={fieldErrors.room}>
          <Select
            data-testid="room-select"
            placeholder={roomPlaceholder({
              isInpatient, canPickBed, hasDepartment: !!form.departmentId, loading: rooms.loading,
              empty: (rooms.data ?? []).length === 0, noneFree: roomOptions(rooms.data ?? []).length === 0,
            })}
            value={form.room}
            disabled={!pickEnabled || !form.departmentId}
            title={canPickBed ? undefined : deniedReason('bed.assign')}
            onChange={e => setForm(f => ({ ...f, room: e.target.value, bed: '' }))}
            options={roomOptions(rooms.data ?? [])}
          />
        </Field>
        <Field label="Giường" error={fieldErrors.bed}>
          <Select
            data-testid="bed-select"
            placeholder={form.room
              ? (beds.loading ? 'Đang tải…' : bedOptions(beds.data ?? []).length === 0 ? 'Hết giường trống' : 'Chọn giường')
              : 'Chọn buồng trước'}
            value={form.bed}
            disabled={!pickEnabled || !selectedRoom}
            title={canPickBed ? undefined : deniedReason('bed.assign')}
            onChange={e => set('bed', e.target.value)}
            options={bedOptions(beds.data ?? [])}
          />
        </Field>
      </Row>

      <LocationHint
        isInpatient={isInpatient}
        canPickBed={canPickBed}
        departmentName={departmentName}
        departmentHasNoRoom={departmentHasNoRoom}
        wardDepartmentNames={wardDepartmentNames}
      />

      <Row>
        <Field label="Mã LSVV">
          <ReadOnlyBox
            value={visitCode}
            placeholder="Hệ thống tự cấp khi tạo"
            title={visitCode
              ? 'Dùng lại mã lần khám của ca đang chọn'
              : 'Mã lần khám do hệ thống cấp theo thứ tự trong ngày'}
          />
        </Field>
        <Field label="Chẩn đoán ban đầu" span={2}>
          <Input value={form.clinicalDiagnosis} onChange={e => set('clinicalDiagnosis', e.target.value)} />
        </Field>
      </Row>

      <div className="mb-2 mt-3 section-label">Ca chụp</div>

      <Row>
        <Field label="Dịch vụ chụp *" span={2} error={fieldErrors.service_item_id}>
          <Select
            placeholder={reference.loading ? 'Đang tải danh mục…' : 'Chọn dịch vụ'}
            value={form.serviceItemId}
            onChange={e => set('serviceItemId', e.target.value)}
            options={serviceItems.map(s => ({ value: String(s.id), label: `${s.name} (${s.modality})` }))}
          />
        </Field>
        <Field label="Thời gian chụp dự kiến *" error={fieldErrors.scheduled_at}>
          <Input
            type="datetime-local"
            value={form.scheduledAt}
            min={minScheduledAt}
            onChange={e => set('scheduledAt', e.target.value)}
          />
        </Field>
      </Row>

      <Row>
        <Field label="Máy chụp" span={3}>
          <Select
            placeholder={reference.loading ? 'Đang tải danh mục…' : 'Chưa gán máy'}
            value={form.deviceId}
            onChange={e => set('deviceId', e.target.value)}
            options={devices.map(d => ({ value: String(d.id), label: `${d.name} (${d.modality})` }))}
          />
        </Field>
      </Row>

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

/** Thẻ thông tin bệnh nhân **chỉ đọc** — muốn sửa phải bấm "Sửa thông tin bệnh nhân". */
function PatientCard({ patient }: { patient: Patient }) {
  return (
    <div data-testid="patient-card" className="mb-3 rounded-md border border-line bg-line-soft px-3 py-2.5">
      <div className="mb-1.5 flex items-center gap-1.5">
        <User size={13} className="shrink-0 text-ink-3" />
        <span className="text-[12.5px] font-semibold text-ink">{patient.fullName}</span>
        <span className="rounded border border-line bg-white px-1.5 py-px text-[10.5px] font-medium text-ink-3">
          {patient.patientCode}
        </span>
      </div>
      <dl className="grid grid-cols-1 gap-x-3 gap-y-1 sm:grid-cols-3">
        <Cell label="Giới tính" value={genderLabel(patient.gender)} />
        <Cell label="Tuổi" value={formatAge(patient)} />
        <Cell label="Ngày sinh" value={formatDob(patient.dateOfBirth, patient.dobPrecision)} />
        <Cell label="Điện thoại" value={dash(patient.phone)} />
        <Cell label="Mã BHXH" value={dash(patient.socialInsuranceNo)} />
        <Cell label="Địa chỉ" value={dash(patient.address)} />
      </dl>
    </div>
  )
}

/**
 * Một dòng giải thích dưới ô Buồng/Giường. Hai ô đó bị khóa trong khá nhiều tình huống hợp lệ
 * (ngoại trú, không đủ quyền, khoa chưa có buồng) mà chữ gợi ý trong ô chọn lại mờ và dễ bỏ qua —
 * người dùng tưởng hệ thống bắt gõ tay. Nói rõ lý do và cách làm tiếp.
 */
function LocationHint({ isInpatient, canPickBed, departmentName, departmentHasNoRoom, wardDepartmentNames }: {
  isInpatient: boolean
  canPickBed: boolean
  departmentName: string | null
  departmentHasNoRoom: boolean
  wardDepartmentNames: string[]
}) {
  let text: string | null = null
  if (!canPickBed) {
    text = `Buồng và giường chọn trong danh mục, không gõ tay. ${deniedReason('bed.assign')}.`
  } else if (!isInpatient) {
    text = 'Buồng và giường chỉ dành cho bệnh nhân nội trú — chọn "Nội trú" ở ô "Loại bệnh nhân" rồi hai ô bên cạnh sẽ cho chọn trong danh mục.'
  } else if (departmentHasNoRoom) {
    text = `Khoa ${departmentName ?? 'chỉ định'} chưa khai báo buồng nào nên không xếp được giường.`
      + (wardDepartmentNames.length > 0
        ? ` Khoa có buồng: ${wardDepartmentNames.join(', ')} — bệnh nhân nằm ở khoa nào thì đổi "Khoa chỉ định" sang khoa đó (buồng phải thuộc khoa chỉ định).`
        : '')
  }
  if (!text) return null
  return (
    <p data-testid="location-hint" className="-mt-1 mb-2.5 text-[11px] leading-snug text-ink-4">{text}</p>
  )
}

/**
 * Ô "Mã bệnh nhân" ở dạng chỉ đọc. `code === null` nghĩa là hồ sơ mới, mã do backend cấp theo thứ tự
 * bệnh nhân trong ngày (`rule.PatientCodeGenerator`) khi bấm "Tạo mới".
 */
function PatientCodeBox({ code }: { code: string | null }) {
  return (
    <div
      data-testid="patient-code-box"
      className="flex h-7 items-center gap-1.5 overflow-hidden rounded-md border border-line bg-line-soft px-2.5 text-[12px]"
      title={code ? undefined : 'Hệ thống cấp mã theo thứ tự bệnh nhân trong ngày khi lưu hồ sơ.'}
    >
      {code
        ? <span className="truncate font-medium text-ink-2">{code}</span>
        : (
          <>
            <Lock size={11} className="shrink-0 text-ink-4" />
            <span className="truncate text-ink-4">Tự cấp khi lưu</span>
          </>
        )}
    </div>
  )
}

/**
 * Ô chỉ đọc dùng chung cho các trường hệ thống tự cấp (hiện là mã LSVV).
 *
 * `value === null` nghĩa là chưa có mã: sẽ được cấp khi bấm "Tạo mới".
 */
function ReadOnlyBox({ value, placeholder, title }: {
  value: string | null
  placeholder: string
  title?: string
}) {
  return (
    <div
      data-testid="visit-code-box"
      className="flex h-7 items-center gap-1.5 overflow-hidden rounded-md border border-line bg-line-soft px-2.5 text-[12px]"
      title={title}
    >
      {value
        ? <span className="truncate font-medium text-ink-2">{value}</span>
        : (
          <>
            <Lock size={11} className="shrink-0 text-ink-4" />
            <span className="truncate text-ink-4">{placeholder}</span>
          </>
        )}
    </div>
  )
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10.5px] uppercase tracking-wide text-ink-4">{label}</dt>
      <dd className="truncate text-[11.5px] text-ink-2" title={value}>{value}</dd>
    </div>
  )
}

/**
 * Khối "Người chỉ định". Mặc định lấy từ phiên đăng nhập và **chỉ đọc** — bác sĩ không phải gõ lại
 * tên và khoa của chính mình. Nút "Đổi" dành cho trường hợp KTV nhập hộ bác sĩ khác.
 */
function PrescriberBlock({
  editing, departmentName, doctorName, departmentId, departmentOptions, referenceLoading,
  onToggleEdit, onDepartmentChange, onDoctorChange, onReset,
}: {
  editing: boolean
  departmentName: string | null
  doctorName: string
  departmentId: string
  departmentOptions: { value: string; label: string }[]
  referenceLoading: boolean
  onToggleEdit: () => void
  onDepartmentChange: (v: string) => void
  onDoctorChange: (v: string) => void
  onReset: () => void
}) {
  if (!editing) {
    return (
      <div
        data-testid="prescriber-readonly"
        className="mb-2.5 flex items-center gap-3 rounded-md border border-line bg-line-soft px-3 py-2"
      >
        <div className="min-w-0 flex-1">
          <div className="text-[10.5px] uppercase tracking-wide text-ink-4">Bác sĩ chỉ định</div>
          <div className="truncate text-[12px] font-medium text-ink">{doctorName || '—'}</div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[10.5px] uppercase tracking-wide text-ink-4">Khoa chỉ định</div>
          <div className="truncate text-[12px] font-medium text-ink">
            {departmentName ?? (referenceLoading ? 'Đang tải…' : '—')}
          </div>
        </div>
        <Button variant="ghost" icon={<Edit size={12} />} className="shrink-0" onClick={onToggleEdit}>Đổi</Button>
      </div>
    )
  }
  return (
    <>
      <Row>
        <Field label="Khoa chỉ định *">
          <Select
            placeholder={referenceLoading ? 'Đang tải…' : 'Chọn khoa'}
            value={departmentId}
            onChange={e => onDepartmentChange(e.target.value)}
            options={departmentOptions}
          />
        </Field>
        <Field label="Bác sĩ chỉ định *" span={2}>
          <Input
            placeholder="Nhập tên bác sĩ"
            value={doctorName}
            onChange={e => onDoctorChange(e.target.value)}
          />
        </Field>
      </Row>
      <div className="mb-2.5 flex justify-end">
        <Button variant="ghost" onClick={onReset}>Dùng lại thông tin của tôi</Button>
      </div>
    </>
  )
}

interface FormState {
  patientCode: string
  fullName: string
  dateOfBirth: string
  dobPrecision: DobPrecision
  /** '' = chưa chọn. Chỉ nhận Nam (M) / Nữ (F) khi tạo, sửa hồ sơ. */
  gender: Gender | ''
  socialInsuranceNo: string
  phone: string
  address: string
  searchCode: string
  departmentId: string
  orderingDoctorName: string
  patientClass: PatientClass
  room: string
  bed: string
  visitCode: string
  clinicalDiagnosis: string
  serviceItemId: string
  deviceId: string
  scheduledAt: string
}

type PatientFields = Pick<
  FormState,
  'patientCode' | 'fullName' | 'dateOfBirth' | 'dobPrecision' | 'gender' | 'socialInsuranceNo' | 'phone' | 'address'
>

/** Giới tính khi tạo / sửa hồ sơ: chỉ Nam hoặc Nữ (quyết định của nhóm, 2026-12-23). */
const GENDER_OPTIONS = [
  { value: 'M', label: 'Nam' },
  { value: 'F', label: 'Nữ' },
]

/** Tên trường trong thông báo "còn thiếu" → khóa `fieldErrors` để tô đỏ đúng ô. */
const FIELD_KEY: Record<string, string> = {
  'Họ tên': 'full_name',
  'Giới tính': 'gender',
  'Mã BHXH': 'social_insurance_no',
  'Mã BHXH (hồ sơ chưa có — bổ sung qua "Sửa thông tin bệnh nhân")': 'social_insurance_no',
  'Khoa chỉ định': 'department_id',
  'Dịch vụ chụp': 'service_item_id',
  'Thời gian chụp dự kiến': 'scheduled_at',
  'Giường (đã chọn buồng nhưng chưa chọn giường)': 'bed',
}

function patientFields(p: Patient): PatientFields {
  return {
    patientCode: p.patientCode,
    fullName: p.fullName,
    dateOfBirth: p.dateOfBirth ?? '',
    dobPrecision: p.dobPrecision,
    gender: p.gender,
    socialInsuranceNo: p.socialInsuranceNo ?? '',
    phone: p.phone ?? '',
    address: p.address ?? '',
  }
}

function blankPatientFields(): PatientFields {
  return {
    patientCode: '',
    fullName: '',
    dateOfBirth: '',
    dobPrecision: 'DAY',
    gender: '',
    socialInsuranceNo: '',
    phone: '',
    address: '',
  }
}

function emptyForm(user?: AppUser): FormState {
  return {
    ...blankPatientFields(),
    searchCode: '',
    departmentId: user?.departmentId ? String(user.departmentId) : '',
    orderingDoctorName: user?.fullName ?? '',
    patientClass: 'OUTPATIENT',
    room: '',
    bed: '',
    visitCode: '',
    clinicalDiagnosis: '',
    serviceItemId: '',
    deviceId: '',
    scheduledAt: toDateTimeLocalValue(new Date()),
  }
}

function formFromPatient(p: Patient, user: AppUser): FormState {
  return { ...emptyForm(user), ...patientFields(p) }
}

/** Mã lỗi liên quan buồng/giường: gặp thì tải lại danh sách vì dữ liệu đã đổi (`doc/17` mục 5). */
const BED_ERROR_CODES = new Set([
  'BED_OCCUPIED', 'BED_INACTIVE', 'BED_NOT_FOUND', 'ROOM_NOT_FOUND', 'BED_ASSIGNMENT_CONFLICT',
])

/** Chữ gợi ý của ô Buồng theo từng tình huống (không chọn được thì nói rõ vì sao). */
function roomPlaceholder(s: {
  isInpatient: boolean; canPickBed: boolean; hasDepartment: boolean
  loading: boolean; empty: boolean; noneFree: boolean
}): string {
  if (!s.isInpatient) return 'Chỉ dành cho nội trú'
  if (!s.canPickBed) return 'Không đủ quyền chọn'
  if (!s.hasDepartment) return 'Chọn khoa trước'
  if (s.loading) return 'Đang tải…'
  if (s.empty) return 'Khoa chưa có buồng'
  if (s.noneFree) return 'Hết chỗ'
  return 'Chọn buồng'
}

/** Dịch mã lỗi của backend sang câu người dùng đọc được (`doc/api/openapi.yaml` bảng mã lỗi). */
export function messageFor(err: ApiError): string {
  switch (err.code) {
    case 'BED_OCCUPIED':
      return 'Giường này vừa có bệnh nhân khác nằm. Chọn giường khác.'
    case 'BED_ASSIGNMENT_CONFLICT':
      return 'Vị trí giường của bệnh nhân vừa bị người khác thay đổi. Mở lại hộp thoại rồi thử lại.'
    case 'RESOURCE_BUSY':
      return 'Dữ liệu đang được người khác cập nhật. Chờ vài giây rồi bấm lưu lại.'
    case 'BED_INACTIVE':
      return 'Giường này đã ngừng sử dụng. Chọn giường khác.'
    case 'ROOM_NOT_IN_DEPARTMENT':
      return 'Buồng đã chọn không thuộc khoa chỉ định. Chọn lại buồng.'
    case 'ORDER_LOCATION_ONLY_INPATIENT':
      return 'Chỉ bệnh nhân nội trú mới được chọn buồng và giường.'
    case 'ORDER_LOCATION_INCOMPLETE':
      return 'Phải chọn đủ cả buồng và giường.'
    case 'ROOM_CODE_INVALID':
    case 'BED_CODE_INVALID':
    case 'BED_NOT_IN_ROOM':
    case 'ROOM_NOT_FOUND':
    case 'BED_NOT_FOUND':
      return `Buồng/giường không hợp lệ. ${err.message}`
    case 'PATIENT_DUPLICATE_CODE':
      return 'Mã bệnh nhân đã tồn tại. Chọn mã khác, hoặc bấm "Tìm bệnh nhân đã có" rồi chọn đúng hồ sơ cũ.'
    case 'PATIENT_SUSPECTED_DUPLICATE':
      return 'Mã BHXH này đã gắn với một bệnh nhân khác — cần đối chiếu trước khi tạo mới.'
    case 'PATIENT_SUSPECTED_DUPLICATE_PHONE':
      return 'Đã có bệnh nhân cùng số điện thoại, họ tên và ngày sinh — nhiều khả năng là cùng một người. '
        + 'Bấm "Tìm bệnh nhân đã có" để dùng hồ sơ cũ, hoặc kiểm tra lại thông tin vừa nhập.'
    case 'VALIDATION_ERROR':
      return `Dữ liệu chưa hợp lệ. ${err.details.map(d => `${d.field}: ${d.issue}`).join('; ')}`
    default:
      return err.isForbidden ? `Bạn không đủ quyền thực hiện thao tác này. ${err.message}` : err.message
  }
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="mb-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">{children}</div>
}

function Field({ label, span = 1, error, children }: {
  label: string
  span?: 1 | 2 | 3
  error?: string
  children: React.ReactNode
}) {
  const cls = span === 3 ? 'sm:col-span-3' : span === 2 ? 'sm:col-span-2' : 'sm:col-span-1'
  return (
    <label className={cls}>
      <div className="mb-1 text-[11.5px] text-ink-3">{label}</div>
      {children}
      {error && <div className="mt-0.5 text-[10.5px] text-[#c81e1e]">{error}</div>}
    </label>
  )
}
