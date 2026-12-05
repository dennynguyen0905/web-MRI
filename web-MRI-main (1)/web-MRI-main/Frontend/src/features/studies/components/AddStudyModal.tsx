import { useEffect, useMemo, useState } from 'react'
import { useReferenceData } from '@/features/worklist/hooks/useWorklist'
import { ApiError } from '@/shared/api/http'
import { can, deniedReason } from '@/shared/lib/auth'
import { dash, formatAge, formatDob, genderLabel, todayInput } from '@/shared/lib/format'
import type { AppUser, DobPrecision, Gender, Patient, PatientClass } from '@/shared/lib/types'
import { Button, Input, Modal, Radio, Select, cx } from '@/shared/ui/controls'
import { Edit, Lock, Plus, Search, User, Warning } from '@/shared/ui/Icon'
import { useToast } from '@/shared/ui/Toast'
import { createImagingOrder, createPatient, searchPatients, updatePatient } from '../api/studiesApi'
import { bedOptions, roomOptions } from '../lib/wardOptions'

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
 *    nhập (`user`), hiện ở dạng chỉ đọc. Vẫn còn nút "Đổi" vì KTV/ADMIN cũng có quyền
 *    `patient.create` và có thể nhập hộ cho bác sĩ khác — khi đó tên người đăng nhập **không**
 *    phải tên bác sĩ chỉ định, không được ghi bừa.
 * 2. **Bệnh nhân đã biết thì hiện chứ không bắt gõ lại.** Mở từ nút "Thêm chỉ định" của panel bên
 *    phải thì `patient` đã có sẵn: hiện thẻ thông tin **chỉ đọc**, muốn sửa phải bấm
 *    "Sửa thông tin bệnh nhân" (tránh sửa nhầm hồ sơ khi chỉ định ca mới).
 * 3. **Bỏ dòng "Còn thiếu: …" mờ ở chân hộp thoại.** Nút "Tạo mới" luôn bấm được; thiếu trường thì
 *    hiện thông báo ở góc trên bên phải (`shared/ui/Toast`) nói rõ lý do chưa hoàn thành được.
 *
 * Hai thay đổi tiếp theo (2026-12-05):
 *
 * 4. **Mã bệnh nhân tự sinh.** Không còn ô nhập mã — backend cấp `BN<YYYYMMDD><4 số>` tăng dần theo
 *    thứ tự bệnh nhân trong ngày. Người tiếp nhận chỉ cần nhập **họ tên, giới tính, số điện thoại**
 *    (bắt buộc); mã được báo lại trong thông báo sau khi tạo.
 * 5. **Buồng / Giường là dropdown** lấy từ danh mục `GET /rooms`: buồng lọc theo khoa chỉ định,
 *    giường lọc theo buồng đã chọn. Đổi khoa thì xóa buồng/giường, đổi buồng thì xóa giường.
 */
export function AddStudyModal({ open, onClose, user, patient = null, onCreated }: {
  open: boolean
  onClose: () => void
  user: AppUser
  /** Bệnh nhân đang chọn ở worklist — có khi mở từ "Thêm chỉ định", `null` khi mở từ thanh trên. */
  patient?: Patient | null
  onCreated: () => void
}) {
  const reference = useReferenceData()
  const toast = useToast()
  const departments = reference.data?.departments ?? []
  const devices = reference.data?.devices ?? []
  const serviceItems = reference.data?.serviceItems ?? []
  const rooms = reference.data?.rooms ?? []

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
  const [searchResults, setSearchResults] = useState<Patient[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [savingPatient, setSavingPatient] = useState(false)
  const [editDoctor, setEditDoctor] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setMode(patient ? 'LOCKED' : 'NEW')
    setKnown(patient)
    setForm(patient ? formFromPatient(patient, user) : emptyForm(user))
    setSearchResults(null)
    setEditDoctor(false)
    setError(null)
    setFieldErrors({})
    setBusy(false)
    setSavingPatient(false)
  }, [open, patient, user])

  // Khoa chỉ định mặc định = khoa của người đăng nhập, nhưng danh mục khoa nạp bất đồng bộ nên
  // phải đợi nó về rồi mới gán được (và chỉ gán khi người dùng chưa tự chọn khoa khác).
  useEffect(() => {
    if (!open || !user.departmentId || departments.length === 0) return
    const mine = departments.find(d => d.id === user.departmentId)
    if (!mine) return
    setForm(f => (f.departmentId ? f : { ...f, departmentId: String(mine.id) }))
  }, [open, user.departmentId, departments])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm(f => ({ ...f, [key]: value }))

  /** Buồng thuộc khoa, giường thuộc buồng — đổi cấp trên thì xóa lựa chọn cấp dưới. */
  const setDepartment = (departmentId: string) =>
    setForm(f => (f.departmentId === departmentId ? f : { ...f, departmentId, room: '', bed: '' }))
  const setRoom = (room: string) => setForm(f => ({ ...f, room, bed: '' }))

  const missing = useMemo(() => {
    const out: string[] = []
    if (mode === 'NEW') {
      if (!form.fullName.trim()) out.push('Họ tên')
      if (!form.gender) out.push('Giới tính')
      if (!form.phone.trim()) out.push('Điện thoại')
    } else if (!known) {
      out.push('Bệnh nhân (chưa chọn hồ sơ nào)')
    }
    if (!form.departmentId) out.push('Khoa chỉ định')
    if (!form.orderingDoctorName.trim()) out.push('Bác sĩ chỉ định')
    if (!form.serviceItemId) out.push('Dịch vụ chụp')
    if (!form.scheduledAt) out.push('Thời gian chụp dự kiến')
    return out
  }, [mode, known, form])

  if (!open) return null

  const departmentName = departments.find(d => String(d.id) === form.departmentId)?.name ?? null
  const roomChoices = roomOptions(rooms, form.departmentId, form.room)
  const bedChoices = bedOptions(rooms, form.departmentId, form.room, form.bed)
  const roomPlaceholder = reference.loading
    ? 'Đang tải danh mục…'
    : !form.departmentId ? 'Chọn khoa trước' : roomChoices.length ? 'Chọn buồng' : 'Khoa chưa có buồng'

  const runSearch = async () => {
    setSearching(true)
    setError(null)
    try {
      // Dung `q` (khop ma HOAC ho ten HOAC BHXH) thay vi chi `patientCode`. Truoc day o nay chi
      // tim duoc theo ma, nen KTV tiep nhan lai mot benh nhan khong nho ma thi khong tim ra ho so
      // cu va buoc phai tao moi -> sinh ho so trung nguoi (loi DUP-02 keo theo DUP-01).
      // `doc/13` US-KTV-02 von yeu cau tim duoc theo ho ten.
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

  const pick = (p: Patient) => {
    setKnown(p)
    setForm(f => ({ ...f, ...patientFields(p) }))
    setMode('LOCKED')
    setSearchResults(null)
  }

  /** Lưu riêng phần hồ sơ bệnh nhân (`PATCH /patients/{id}`), không đụng tới chỉ định. */
  const savePatientEdits = async () => {
    if (!known) return
    if (!form.fullName.trim()) {
      toast.error('Chưa lưu được hồ sơ bệnh nhân', ['Họ tên không được để trống.'])
      return
    }
    setSavingPatient(true)
    setError(null)
    try {
      const updated = await updatePatient(known.id, {
        fullName: form.fullName.trim(),
        dateOfBirth: form.dateOfBirth || null,
        dobPrecision: form.dobPrecision,
        // Hồ sơ đã có luôn có giới tính; ô chọn có placeholder nên chặn rỗng ở đây cho chắc.
        gender: form.gender || undefined,
        socialInsuranceNo: form.socialInsuranceNo.trim() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
      })
      setKnown(updated)
      setForm(f => ({ ...f, ...patientFields(updated) }))
      setMode('LOCKED')
      toast.success('Đã lưu thông tin bệnh nhân', [`${updated.patientCode} — ${updated.fullName}`])
    } catch (err) {
      const msg = err instanceof ApiError ? messageFor(err) : 'Không gọi được máy chủ, thử lại.'
      setError(msg)
      toast.error('Không lưu được thông tin bệnh nhân', [msg])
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
    if (mode === 'NEW' && !isValidPhone(form.phone)) {
      toast.error('Chưa hoàn thành được chỉ định', [PHONE_RULE])
      setFieldErrors({ phone: PHONE_RULE })
      return
    }
    if (mode === 'EDIT') {
      toast.warning('Đang sửa thông tin bệnh nhân', ['Lưu hoặc hủy phần sửa hồ sơ trước khi tạo chỉ định.'])
      return
    }

    setBusy(true)
    setError(null)
    setFieldErrors({})
    try {
      // Mã bệnh nhân do backend cấp — đọc lại từ phản hồi để báo cho người dùng.
      const target = mode === 'NEW'
        ? await createPatient({
          fullName: form.fullName.trim(),
          dateOfBirth: form.dateOfBirth || null,
          dobPrecision: form.dobPrecision,
          gender: form.gender as Gender,
          socialInsuranceNo: form.socialInsuranceNo.trim() || null,
          phone: normalizePhone(form.phone),
          address: form.address.trim() || null,
        })
        : known!

      await createImagingOrder({
        patientId: target.id,
        visitCode: form.visitCode.trim() || null,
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
        `Bệnh nhân: ${target.fullName}`,
        `Mã bệnh nhân: ${target.patientCode}`,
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
      } else {
        setError('Không gọi được máy chủ, thử lại.')
        toast.error('Chưa hoàn thành được chỉ định', ['Không gọi được máy chủ, thử lại.'])
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="THÊM CA CHỤP"
      width={620}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Hủy</Button>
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
                onClick={() => pick(p)}
                className={cx(
                  'flex cursor-pointer items-start gap-2.5 rounded-md border px-2.5 py-2 transition-colors',
                  known?.id === p.id ? 'border-brand-200 bg-brand-50' : 'border-line bg-white hover:bg-line-soft',
                )}
              >
                <span className="pt-0.5">
                  <Radio checked={known?.id === p.id} onChange={() => pick(p)} label="" />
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
          <Row>
            <Field label="Họ tên *" span={2} error={fieldErrors.full_name}>
              <Input placeholder="Nhập họ tên" value={form.fullName} onChange={e => set('fullName', e.target.value)} />
            </Field>
            <Field label="Mã bệnh nhân">
              {/* Mã do hệ thống cấp theo thứ tự trong ngày — không cho nhập; sửa hồ sơ cũ thì chỉ xem. */}
              <Input
                data-testid="patient-code-auto"
                value={mode === 'EDIT' ? form.patientCode : ''}
                placeholder="Tự sinh khi lưu"
                disabled
                title="Mã bệnh nhân do hệ thống tự cấp theo thứ tự trong ngày"
                className="bg-line-soft text-ink-3"
              />
            </Field>
          </Row>

          <Row>
            <Field label="Giới tính *" error={fieldErrors.gender}>
              <Select
                placeholder="Chọn giới tính"
                value={form.gender}
                onChange={e => set('gender', e.target.value as Gender | '')}
                options={[
                  { value: 'M', label: 'Nam' },
                  { value: 'F', label: 'Nữ' },
                  { value: 'O', label: 'Khác' },
                  { value: 'U', label: 'Không rõ' },
                ]}
              />
            </Field>
            <Field label={mode === 'NEW' ? 'Điện thoại *' : 'Điện thoại'} error={fieldErrors.phone}>
              <Input
                type="tel"
                inputMode="tel"
                placeholder="Ví dụ: 09xxxxxxxx"
                value={form.phone}
                onChange={e => set('phone', e.target.value)}
              />
            </Field>
            <Field label="Mã BHXH">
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
        onDepartmentChange={setDepartment}
        onDoctorChange={v => set('orderingDoctorName', v)}
        onReset={() => {
          set('orderingDoctorName', user.fullName)
          if (user.departmentId) setDepartment(String(user.departmentId))
          setEditDoctor(false)
        }}
      />

      <Row>
        <Field label="Loại bệnh nhân">
          <Select
            value={form.patientClass}
            onChange={e => set('patientClass', e.target.value as PatientClass)}
            options={[
              { value: 'OUTPATIENT', label: 'Ngoại trú' },
              { value: 'INPATIENT', label: 'Nội trú' },
            ]}
          />
        </Field>
        <Field label="Buồng">
          <Select
            data-testid="room-select"
            placeholder={roomPlaceholder}
            value={form.room}
            disabled={roomChoices.length === 0}
            onChange={e => setRoom(e.target.value)}
            options={roomChoices}
          />
        </Field>
        <Field label="Giường">
          <Select
            data-testid="bed-select"
            placeholder={form.room ? (bedChoices.length ? 'Chọn giường' : 'Buồng chưa có giường') : 'Chọn buồng trước'}
            value={form.bed}
            disabled={bedChoices.length === 0}
            onChange={e => set('bed', e.target.value)}
            options={bedChoices}
          />
        </Field>
      </Row>

      <Row>
        <Field label="Mã LSVV"><Input value={form.visitCode} onChange={e => set('visitCode', e.target.value)} /></Field>
        <Field label="Chẩn đoán ban đầu" span={2}>
          <Input value={form.clinicalDiagnosis} onChange={e => set('clinicalDiagnosis', e.target.value)} />
        </Field>
      </Row>

      <div className="mb-2 mt-3 section-label">Ca chụp</div>

      <Row>
        <Field label="Dịch vụ chụp *" span={2}>
          <Select
            placeholder={reference.loading ? 'Đang tải danh mục…' : 'Chọn dịch vụ'}
            value={form.serviceItemId}
            onChange={e => set('serviceItemId', e.target.value)}
            options={serviceItems.map(s => ({ value: String(s.id), label: `${s.name} (${s.modality})` }))}
          />
        </Field>
        <Field label="Thời gian chụp dự kiến *">
          <Input type="datetime-local" value={form.scheduledAt} onChange={e => set('scheduledAt', e.target.value)} />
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
      <dl className="grid grid-cols-3 gap-x-3 gap-y-1">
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
 * tên và khoa của chính mình. Nút "Đổi" dành cho trường hợp KTV/ADMIN nhập hộ bác sĩ khác.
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
  /** Rỗng = chưa chọn — bệnh nhân mới bắt buộc chọn giới tính. */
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

/** Tên trường trong thông báo "còn thiếu" → khóa `fieldErrors` để tô đỏ đúng ô. */
const FIELD_KEY: Record<string, string> = {
  'Họ tên': 'full_name',
  'Giới tính': 'gender',
  'Điện thoại': 'phone',
}

/** Khớp `@Pattern` của `PatientCreateRequest.phone` backend. */
const PHONE_RULE = 'Số điện thoại phải gồm 10–11 chữ số, bắt đầu bằng 0.'

/** Bỏ khoảng trắng, dấu chấm, gạch nối người dùng hay gõ ("090 123 4567", "090.123.4567"). */
export function normalizePhone(raw: string): string {
  return raw.replace(/[\s.()-]/g, '')
}

export function isValidPhone(raw: string): boolean {
  return /^0\d{9,10}$/.test(normalizePhone(raw))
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
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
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
    scheduledAt: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`,
  }
}

function formFromPatient(p: Patient, user: AppUser): FormState {
  return { ...emptyForm(user), ...patientFields(p) }
}

/** Dịch mã lỗi của backend sang câu người dùng đọc được (`doc/api/openapi.yaml` bảng mã lỗi). */
export function messageFor(err: ApiError): string {
  switch (err.code) {
    case 'PATIENT_DUPLICATE_CODE':
      return 'Mã bệnh nhân đã tồn tại. Chọn mã khác, hoặc bấm "Tìm bệnh nhân đã có" rồi chọn đúng hồ sơ cũ.'
    case 'PATIENT_SUSPECTED_DUPLICATE':
      return 'Mã BHXH này đã gắn với một bệnh nhân khác — cần đối chiếu trước khi tạo mới.'
    case 'VALIDATION_ERROR':
      return `Dữ liệu chưa hợp lệ. ${err.details.map(d => `${d.field}: ${d.issue}`).join('; ')}`
    default:
      return err.isForbidden ? `Bạn không đủ quyền thực hiện thao tác này. ${err.message}` : err.message
  }
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="mb-2.5 grid grid-cols-3 gap-2.5">{children}</div>
}

function Field({ label, span = 1, error, children }: {
  label: string
  span?: 1 | 2 | 3
  error?: string
  children: React.ReactNode
}) {
  const cls = span === 3 ? 'col-span-3' : span === 2 ? 'col-span-2' : 'col-span-1'
  return (
    <label className={cls}>
      <div className="mb-1 text-[11.5px] text-ink-3">{label}</div>
      {children}
      {error && <div className="mt-0.5 text-[10.5px] text-[#c81e1e]">{error}</div>}
    </label>
  )
}
