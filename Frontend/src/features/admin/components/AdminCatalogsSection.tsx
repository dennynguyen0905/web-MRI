import { useMemo, useState } from 'react'
import { ApiError } from '@/shared/api/http'
import { formatDateTime } from '@/shared/lib/format'
import type {
  AdminBedOverview, AdminDepartment, AdminDevice, AdminRoomOverview, AdminServiceItem, Modality,
} from '@/shared/lib/types'
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog'
import { useToast } from '@/shared/ui/Toast'
import { Button, Input, Modal, Select, Tag, cx } from '@/shared/ui/controls'
import { Edit, Folder, Monitor, Plus } from '@/shared/ui/Icon'
import {
  createAdminBed, createAdminDepartment, createAdminDevice, createAdminRoom, createAdminServiceItem,
  releaseOccupiedBed, updateAdminBed, updateAdminDepartment, updateAdminDevice, updateAdminRoom,
  updateAdminServiceItem,
} from '../api/adminApi'

export type CatalogSubTab = 'departments' | 'devices' | 'services' | 'rooms'

interface Props {
  initialTab?: CatalogSubTab
  departments: AdminDepartment[]
  devices: AdminDevice[]
  serviceItems: AdminServiceItem[]
  rooms: AdminRoomOverview[]
  onChanged: () => void
}

const MODALITIES: Modality[] = ['MR', 'CT', 'CR', 'DX', 'US']

export function AdminCatalogsSection({
  initialTab = 'departments',
  departments,
  devices,
  serviceItems,
  rooms,
  onChanged,
}: Props) {
  const [tab, setTab] = useState<CatalogSubTab>(initialTab)

  return (
    <div className="space-y-3">
      <div className="inline-flex flex-wrap rounded-md border border-line bg-white p-0.5">
        {([
          ['departments', `Khoa & Nhóm (${departments.length})`],
          ['devices', `Máy chụp CĐHA (${devices.length})`],
          ['services', `Dịch vụ kỹ thuật (${serviceItems.length})`],
          ['rooms', `Sơ đồ Buồng & Giường (${rooms.length} buồng)`],
        ] as [CatalogSubTab, string][]).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cx(
              'rounded px-3 py-1 text-[12px] font-medium transition-colors',
              tab === key ? 'bg-brand-600 text-white' : 'text-ink-3 hover:text-ink',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'departments' && <DepartmentsTab departments={departments} onChanged={onChanged} />}
      {tab === 'devices' && <DevicesTab devices={devices} departments={departments} onChanged={onChanged} />}
      {tab === 'services' && <ServiceItemsTab serviceItems={serviceItems} onChanged={onChanged} />}
      {tab === 'rooms' && <RoomsBedsTab rooms={rooms} departments={departments} onChanged={onChanged} />}
    </div>
  )
}

/* ----------------------------------------------------- 1. Khoa & Nhóm */

function DepartmentsTab({ departments, onChanged }: { departments: AdminDepartment[]; onChanged: () => void }) {
  const toast = useToast()
  const [editing, setEditing] = useState<AdminDepartment | 'CREATE' | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  const roots = departments.filter(d => d.parentId == null)
  const childrenOf = (id: number) => departments.filter(d => d.parentId === id)
  const ordered = roots.flatMap(r => [r, ...childrenOf(r.id)])

  const toggleActive = async (d: AdminDepartment) => {
    setBusyId(d.id)
    try {
      await updateAdminDepartment(d.id, { isActive: !d.isActive })
      toast.success(d.isActive ? `Đã ngừng sử dụng ${d.name}` : `Đã kích hoạt lại ${d.name}`)
      onChanged()
    } catch (err) {
      toast.error('Không cập nhật được khoa/nhóm', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-line bg-[#fafbfc] px-3 py-2.5">
        <div className="text-[12px] text-ink-3">Cấu trúc cây phân cấp Khoa → Nhóm chuyên môn (không xóa cứng để bảo toàn lịch sử chỉ định)</div>
        <Button icon={<Plus size={13} />} onClick={() => setEditing('CREATE')}>Thêm Khoa / Nhóm</Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-[12px]">
          <thead>
            <tr className="border-b border-line bg-[#f8fafc] text-[11px] font-semibold uppercase text-ink-3">
              <th className="px-3 py-2">Mã</th>
              <th className="px-3 py-2">Tên Khoa / Nhóm</th>
              <th className="px-3 py-2">Loại</th>
              <th className="px-3 py-2">Thứ tự</th>
              <th className="px-3 py-2">Trạng thái</th>
              <th className="px-3 py-2 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {ordered.map(d => (
              <tr key={d.id} className={cx('hover:bg-line-soft/50', !d.isActive && 'opacity-65')}>
                <td className="px-3 py-2 font-mono text-[11.5px] font-semibold text-ink-2">{d.code}</td>
                <td className="px-3 py-2">
                  <div className={cx('flex items-center gap-1.5', d.parentId != null && 'pl-6 text-ink-2')}>
                    {d.parentId != null && <span className="text-ink-4">└</span>}
                    <span className={cx(d.parentId == null && 'font-semibold text-ink')}>{d.name}</span>
                  </div>
                </td>
                <td className="px-3 py-2">
                  <Tag tone={d.type === 'KHOA' ? 'blue' : 'gray'}>{d.type}</Tag>
                </td>
                <td className="px-3 py-2 font-mono text-ink-3">{d.sortOrder}</td>
                <td className="px-3 py-2">
                  <Tag tone={d.isActive ? 'green' : 'red'}>{d.isActive ? 'Hoạt động' : 'Ngừng dùng'}</Tag>
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="inline-flex gap-1.5">
                    <Button variant="ghost" icon={<Edit size={12} />} onClick={() => setEditing(d)}>Sửa</Button>
                    <Button
                      variant={d.isActive ? 'danger' : 'outline'}
                      disabled={busyId === d.id}
                      onClick={() => void toggleActive(d)}
                    >
                      {d.isActive ? 'Ngừng dùng' : 'Kích hoạt'}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing != null && (
        <DepartmentModal
          mode={editing}
          roots={roots}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); onChanged() }}
        />
      )}
    </div>
  )
}

function DepartmentModal({
  mode,
  roots,
  onClose,
  onSaved,
}: {
  mode: AdminDepartment | 'CREATE'
  roots: AdminDepartment[]
  onClose: () => void
  onSaved: () => void
}) {
  const isCreate = mode === 'CREATE'
  const toast = useToast()
  const [code, setCode] = useState(isCreate ? '' : mode.code)
  const [name, setName] = useState(isCreate ? '' : mode.name)
  const [type, setType] = useState<'KHOA' | 'NHOM'>(isCreate ? 'KHOA' : mode.type)
  const [parentId, setParentId] = useState(isCreate ? '' : (mode.parentId ? String(mode.parentId) : ''))
  const [sortOrder, setSortOrder] = useState(String(isCreate ? 10 : mode.sortOrder))
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!code.trim() || !name.trim()) {
      toast.error('Thiếu dữ liệu', ['Nhập đầy đủ mã và tên khoa/nhóm.'])
      return
    }
    setBusy(true)
    try {
      if (isCreate) {
        await createAdminDepartment({
          code: code.trim(),
          name: name.trim(),
          type,
          parentId: type === 'NHOM' && parentId ? Number(parentId) : null,
          sortOrder: Number(sortOrder) || 0,
        })
        toast.success(`Đã thêm ${name.trim()}`)
      } else {
        await updateAdminDepartment(mode.id, {
          name: name.trim(),
          type,
          parentId: type === 'NHOM' && parentId ? Number(parentId) : null,
          clearParent: type === 'KHOA',
          sortOrder: Number(sortOrder) || 0,
        })
        toast.success(`Đã cập nhật ${name.trim()}`)
      }
      onSaved()
    } catch (err) {
      toast.error('Không lưu được khoa/nhóm', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isCreate ? 'Thêm Khoa / Nhóm chuyên môn' : `Sửa: ${mode.name}`}
      icon={<Folder size={15} className="text-brand-600" />}
      width={460}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Hủy</Button>
          <Button onClick={() => void submit()} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</Button>
        </>
      )}
    >
      <div className="space-y-3 text-[12px]">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <div className="mb-1 text-ink-3">Mã *</div>
            <Input value={code} disabled={!isCreate} placeholder="vd: TK" onChange={e => setCode(e.target.value)} />
          </label>
          <label className="block">
            <div className="mb-1 text-ink-3">Phân loại *</div>
            <Select
              value={type}
              onChange={e => setType(e.target.value as 'KHOA' | 'NHOM')}
              options={[{ value: 'KHOA', label: 'Khoa (cấp gốc)' }, { value: 'NHOM', label: 'Nhóm chuyên môn (cấp con)' }]}
            />
          </label>
        </div>
        <label className="block">
          <div className="mb-1 text-ink-3">Tên Khoa / Nhóm *</div>
          <Input value={name} placeholder="vd: Thần kinh" onChange={e => setName(e.target.value)} />
        </label>
        {type === 'NHOM' && (
          <label className="block">
            <div className="mb-1 text-ink-3">Thuộc Khoa cha *</div>
            <Select
              value={parentId}
              onChange={e => setParentId(e.target.value)}
              placeholder="Chọn khoa cha"
              options={roots.map(r => ({ value: String(r.id), label: `${r.code} — ${r.name}` }))}
            />
          </label>
        )}
        <label className="block">
          <div className="mb-1 text-ink-3">Thứ tự hiển thị</div>
          <Input type="number" value={sortOrder} onChange={e => setSortOrder(e.target.value)} />
        </label>
      </div>
    </Modal>
  )
}

/* ----------------------------------------------------- 2. Máy chụp CĐHA */

function DevicesTab({
  devices,
  departments,
  onChanged,
}: {
  devices: AdminDevice[]
  departments: AdminDepartment[]
  onChanged: () => void
}) {
  const toast = useToast()
  const [modFilter, setModFilter] = useState('')
  const [editing, setEditing] = useState<AdminDevice | 'CREATE' | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  const deptById = useMemo(() => new Map(departments.map(d => [d.id, d])), [departments])
  const filtered = devices.filter(d => !modFilter || d.modality === modFilter)

  const toggleMaintenance = async (d: AdminDevice) => {
    setBusyId(d.id)
    try {
      await updateAdminDevice(d.id, { isActive: !d.isActive })
      toast.success(d.isActive ? `Đã chuyển máy ${d.code} sang chế độ Bảo trì` : `Đã mở hoạt động lại máy ${d.code}`)
      onChanged()
    } catch (err) {
      toast.error('Không cập nhật được trạng thái máy', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-[#fafbfc] px-3 py-2.5">
        <div className="w-48">
          <Select
            value={modFilter}
            onChange={e => setModFilter(e.target.value)}
            placeholder="Tất cả Modality"
            options={MODALITIES.map(m => ({ value: m, label: m }))}
          />
        </div>
        <Button icon={<Plus size={13} />} onClick={() => setEditing('CREATE')}>Thêm máy chụp</Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-[12px]">
          <thead>
            <tr className="border-b border-line bg-[#f8fafc] text-[11px] font-semibold uppercase text-ink-3">
              <th className="px-3 py-2">Mã máy</th>
              <th className="px-3 py-2">Tên thiết bị</th>
              <th className="px-3 py-2">Modality</th>
              <th className="px-3 py-2">Khoa / Nhóm</th>
              <th className="px-3 py-2">AE Title / Station</th>
              <th className="px-3 py-2">Trạng thái</th>
              <th className="px-3 py-2 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filtered.map(d => (
              <tr key={d.id} className={cx('hover:bg-line-soft/50', !d.isActive && 'bg-[#fdf9ef]/60')}>
                <td className="px-3 py-2 font-mono font-semibold text-ink">{d.code}</td>
                <td className="px-3 py-2 font-medium text-ink">{d.name}</td>
                <td className="px-3 py-2"><Tag tone="blue">{d.modality}</Tag></td>
                <td className="px-3 py-2 text-ink-2">{deptById.get(d.departmentId)?.name ?? `#${d.departmentId}`}</td>
                <td className="px-3 py-2 font-mono text-[11px] text-ink-3">
                  {d.aeTitle || '—'} {d.stationName ? `/ ${d.stationName}` : ''}
                </td>
                <td className="px-3 py-2">
                  <Tag tone={d.isActive ? 'green' : 'amber'}>{d.isActive ? 'Hoạt động' : 'Bảo trì'}</Tag>
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="inline-flex gap-1.5">
                    <Button variant="ghost" icon={<Edit size={12} />} onClick={() => setEditing(d)}>Sửa</Button>
                    <Button
                      variant={d.isActive ? 'danger' : 'outline'}
                      disabled={busyId === d.id}
                      onClick={() => void toggleMaintenance(d)}
                    >
                      {d.isActive ? 'Bảo trì' : 'Mở hoạt động'}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing != null && (
        <DeviceModal
          mode={editing}
          departments={departments}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); onChanged() }}
        />
      )}
    </div>
  )
}

function DeviceModal({
  mode,
  departments,
  onClose,
  onSaved,
}: {
  mode: AdminDevice | 'CREATE'
  departments: AdminDepartment[]
  onClose: () => void
  onSaved: () => void
}) {
  const isCreate = mode === 'CREATE'
  const toast = useToast()
  const [code, setCode] = useState(isCreate ? '' : mode.code)
  const [name, setName] = useState(isCreate ? '' : mode.name)
  const [modality, setModality] = useState<Modality>(isCreate ? 'MR' : mode.modality)
  const [departmentId, setDepartmentId] = useState(isCreate ? String(departments[0]?.id ?? '') : String(mode.departmentId))
  const [aeTitle, setAeTitle] = useState(isCreate ? '' : (mode.aeTitle ?? ''))
  const [stationName, setStationName] = useState(isCreate ? '' : (mode.stationName ?? ''))
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!code.trim() || !name.trim() || !departmentId) {
      toast.error('Thiếu thông tin máy chụp', ['Nhập mã, tên máy và khoa/nhóm quản lý.'])
      return
    }
    setBusy(true)
    try {
      if (isCreate) {
        await createAdminDevice({
          code: code.trim(),
          name: name.trim(),
          modality,
          departmentId: Number(departmentId),
          aeTitle: aeTitle.trim() || null,
          stationName: stationName.trim() || null,
        })
        toast.success(`Đã thêm máy ${code.trim().toUpperCase()}`)
      } else {
        await updateAdminDevice(mode.id, {
          name: name.trim(),
          modality,
          departmentId: Number(departmentId),
          aeTitle: aeTitle.trim() || null,
          stationName: stationName.trim() || null,
        })
        toast.success(`Đã cập nhật máy ${mode.code}`)
      }
      onSaved()
    } catch (err) {
      toast.error('Không lưu được máy chụp', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isCreate ? 'Thêm máy chụp CĐHA mới' : `Cấu hình máy: ${mode.code}`}
      icon={<Monitor size={15} className="text-brand-600" />}
      width={480}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Hủy</Button>
          <Button onClick={() => void submit()} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</Button>
        </>
      )}
    >
      <div className="space-y-3 text-[12px]">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <div className="mb-1 text-ink-3">Mã máy *</div>
            <Input value={code} disabled={!isCreate} placeholder="vd: MR-02" onChange={e => setCode(e.target.value)} />
          </label>
          <label className="block">
            <div className="mb-1 text-ink-3">Modality *</div>
            <Select
              value={modality}
              onChange={e => setModality(e.target.value as Modality)}
              options={MODALITIES.map(m => ({ value: m, label: m }))}
            />
          </label>
        </div>
        <label className="block">
          <div className="mb-1 text-ink-3">Tên máy chụp *</div>
          <Input value={name} placeholder="vd: Máy MRI 3.0T Thần kinh" onChange={e => setName(e.target.value)} />
        </label>
        <label className="block">
          <div className="mb-1 text-ink-3">Khoa / Nhóm quản lý *</div>
          <Select
            value={departmentId}
            onChange={e => setDepartmentId(e.target.value)}
            options={departments.map(d => ({ value: String(d.id), label: `${d.code} — ${d.name}` }))}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <div className="mb-1 text-ink-3">DICOM AE Title (≤ 16 ký tự)</div>
            <Input maxLength={16} value={aeTitle} placeholder="vd: MR3T_NEURO" onChange={e => setAeTitle(e.target.value)} />
          </label>
          <label className="block">
            <div className="mb-1 text-ink-3">Station Name</div>
            <Input maxLength={64} value={stationName} placeholder="vd: ROOM_MRI_02" onChange={e => setStationName(e.target.value)} />
          </label>
        </div>
      </div>
    </Modal>
  )
}

/* --------------------------------------------------- 3. Dịch vụ kỹ thuật */

function ServiceItemsTab({ serviceItems, onChanged }: { serviceItems: AdminServiceItem[]; onChanged: () => void }) {
  const toast = useToast()
  const [modFilter, setModFilter] = useState('')
  const [editing, setEditing] = useState<AdminServiceItem | 'CREATE' | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  const filtered = serviceItems.filter(s => !modFilter || s.modality === modFilter)

  const toggleActive = async (s: AdminServiceItem) => {
    setBusyId(s.id)
    try {
      await updateAdminServiceItem(s.id, { isActive: !s.isActive })
      toast.success(s.isActive ? `Đã tạm ngưng dịch vụ ${s.code}` : `Đã kích hoạt lại dịch vụ ${s.code}`)
      onChanged()
    } catch (err) {
      toast.error('Không cập nhật được dịch vụ', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-[#fafbfc] px-3 py-2.5">
        <div className="w-48">
          <Select
            value={modFilter}
            onChange={e => setModFilter(e.target.value)}
            placeholder="Tất cả Modality"
            options={MODALITIES.map(m => ({ value: m, label: m }))}
          />
        </div>
        <Button icon={<Plus size={13} />} onClick={() => setEditing('CREATE')}>Thêm dịch vụ kỹ thuật</Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-[12px]">
          <thead>
            <tr className="border-b border-line bg-[#f8fafc] text-[11px] font-semibold uppercase text-ink-3">
              <th className="px-3 py-2">Mã dịch vụ</th>
              <th className="px-3 py-2">Tên chỉ định kỹ thuật</th>
              <th className="px-3 py-2">Modality</th>
              <th className="px-3 py-2">Bộ phận chụp</th>
              <th className="px-3 py-2">Trạng thái</th>
              <th className="px-3 py-2 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {filtered.map(s => (
              <tr key={s.id} className={cx('hover:bg-line-soft/50', !s.isActive && 'opacity-65')}>
                <td className="px-3 py-2 font-mono font-semibold text-ink">{s.code}</td>
                <td className="px-3 py-2 font-medium text-ink">{s.name}</td>
                <td className="px-3 py-2"><Tag tone="blue">{s.modality}</Tag></td>
                <td className="px-3 py-2 text-ink-2">{s.bodyPart || '—'}</td>
                <td className="px-3 py-2">
                  <Tag tone={s.isActive ? 'green' : 'red'}>{s.isActive ? 'Áp dụng' : 'Ngừng dùng'}</Tag>
                </td>
                <td className="px-3 py-2 text-right">
                  <div className="inline-flex gap-1.5">
                    <Button variant="ghost" icon={<Edit size={12} />} onClick={() => setEditing(s)}>Sửa</Button>
                    <Button
                      variant={s.isActive ? 'danger' : 'outline'}
                      disabled={busyId === s.id}
                      onClick={() => void toggleActive(s)}
                    >
                      {s.isActive ? 'Ngừng dùng' : 'Áp dụng'}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing != null && (
        <ServiceItemModal
          mode={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); onChanged() }}
        />
      )}
    </div>
  )
}

function ServiceItemModal({
  mode,
  onClose,
  onSaved,
}: {
  mode: AdminServiceItem | 'CREATE'
  onClose: () => void
  onSaved: () => void
}) {
  const isCreate = mode === 'CREATE'
  const toast = useToast()
  const [code, setCode] = useState(isCreate ? '' : mode.code)
  const [name, setName] = useState(isCreate ? '' : mode.name)
  const [modality, setModality] = useState<Modality>(isCreate ? 'MR' : mode.modality)
  const [bodyPart, setBodyPart] = useState(isCreate ? '' : mode.bodyPart)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!code.trim() || !name.trim()) {
      toast.error('Thiếu thông tin dịch vụ', ['Nhập mã và tên dịch vụ kỹ thuật.'])
      return
    }
    setBusy(true)
    try {
      if (isCreate) {
        await createAdminServiceItem({ code: code.trim(), name: name.trim(), modality, bodyPart: bodyPart.trim() || null })
        toast.success(`Đã thêm dịch vụ ${code.trim().toUpperCase()}`)
      } else {
        await updateAdminServiceItem(mode.id, { name: name.trim(), modality, bodyPart: bodyPart.trim() || null })
        toast.success(`Đã cập nhật dịch vụ ${mode.code}`)
      }
      onSaved()
    } catch (err) {
      toast.error('Không lưu được dịch vụ', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isCreate ? 'Thêm dịch vụ kỹ thuật CĐHA' : `Sửa dịch vụ: ${mode.code}`}
      width={460}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Hủy</Button>
          <Button onClick={() => void submit()} disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</Button>
        </>
      )}
    >
      <div className="space-y-3 text-[12px]">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <div className="mb-1 text-ink-3">Mã dịch vụ *</div>
            <Input value={code} disabled={!isCreate} placeholder="vd: MR-SN-CO" onChange={e => setCode(e.target.value)} />
          </label>
          <label className="block">
            <div className="mb-1 text-ink-3">Modality *</div>
            <Select
              value={modality}
              onChange={e => setModality(e.target.value as Modality)}
              options={MODALITIES.map(m => ({ value: m, label: m }))}
            />
          </label>
        </div>
        <label className="block">
          <div className="mb-1 text-ink-3">Tên chỉ định kỹ thuật *</div>
          <Input value={name} placeholder="vd: Chụp MRI sọ não có tiêm thuốc đối quang" onChange={e => setName(e.target.value)} />
        </label>
        <label className="block">
          <div className="mb-1 text-ink-3">Bộ phận chụp</div>
          <Input value={bodyPart} placeholder="vd: Sọ não" onChange={e => setBodyPart(e.target.value)} />
        </label>
      </div>
    </Modal>
  )
}

/* ------------------------------------------- 4. Sơ đồ Buồng & Giường */

function RoomsBedsTab({
  rooms,
  departments,
  onChanged,
}: {
  rooms: AdminRoomOverview[]
  departments: AdminDepartment[]
  onChanged: () => void
}) {
  const toast = useToast()
  const [deptFilter, setDeptFilter] = useState('')
  const [creatingRoom, setCreatingRoom] = useState(false)
  const [releaseTarget, setReleaseTarget] = useState<AdminBedOverview | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)

  const clinicalDepts = departments.filter(d => d.type === 'KHOA')
  const deptById = useMemo(() => new Map(departments.map(d => [d.id, d])), [departments])
  const filtered = rooms.filter(r => !deptFilter || String(r.departmentId) === deptFilter)

  const handleReleaseBed = async (bed: AdminBedOverview) => {
    setBusyKey(`release-${bed.id}`)
    try {
      await releaseOccupiedBed(bed.id)
      toast.success(`Đã trả giường ${bed.code} thành công`)
      setReleaseTarget(null)
      onChanged()
    } catch (err) {
      toast.error('Không trả được giường', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusyKey(null)
    }
  }

  const handleToggleBedActive = async (bed: AdminBedOverview) => {
    setBusyKey(`bed-${bed.id}`)
    try {
      await updateAdminBed(bed.id, !bed.isActive)
      toast.success(bed.isActive ? `Đã chuyển giường ${bed.code} sang bảo trì` : `Đã mở sử dụng giường ${bed.code}`)
      onChanged()
    } catch (err) {
      toast.error('Không đổi được trạng thái giường', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusyKey(null)
    }
  }

  const handleAddBed = async (room: AdminRoomOverview) => {
    const nextBedNo = room.beds.reduce((max, b) => Math.max(max, b.bedNo), 0) + 1
    setBusyKey(`add-bed-${room.id}`)
    try {
      await createAdminBed(room.id, nextBedNo)
      toast.success(`Đã thêm giường ${room.code}.${nextBedNo}`)
      onChanged()
    } catch (err) {
      toast.error('Không thêm được giường mới', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusyKey(null)
    }
  }

  const handleToggleRoomActive = async (room: AdminRoomOverview) => {
    setBusyKey(`room-${room.id}`)
    try {
      await updateAdminRoom(room.id, { isActive: !room.isActive })
      toast.success(room.isActive ? `Đã ngừng sử dụng buồng ${room.code}` : `Đã kích hoạt lại buồng ${room.code}`)
      onChanged()
    } catch (err) {
      toast.error('Không cập nhật được buồng', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center justify-between gap-2 p-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-56">
            <Select
              value={deptFilter}
              onChange={e => setDeptFilter(e.target.value)}
              placeholder="Tất cả khoa lâm sàng"
              options={clinicalDepts.map(d => ({ value: String(d.id), label: `${d.code} — ${d.name}` }))}
            />
          </div>
          <div className="flex items-center gap-2 text-[11px] text-ink-3">
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#057a55]" /> Trống</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-brand-600" /> Đang nằm</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#94a3b8]" /> Bảo trì</span>
          </div>
        </div>
        <Button icon={<Plus size={13} />} onClick={() => setCreatingRoom(true)}>Thêm buồng mới</Button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {filtered.map(room => {
          const deptName = deptById.get(room.departmentId)?.name ?? `Khoa #${room.departmentId}`
          const activeCount = room.beds.filter(b => b.isActive).length
          const occupiedCount = room.beds.filter(b => b.isActive && b.isOccupied).length
          return (
            <div key={room.id} className={cx('card p-3.5', !room.isActive && 'opacity-70')}>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[13px] font-bold text-ink">Buồng {room.code}</span>
                    <Tag tone="gray">Tầng {room.floorNo}</Tag>
                    {!room.isActive ? (
                      <Tag tone="red">Ngừng dùng</Tag>
                    ) : room.isFull ? (
                      <Tag tone="amber">Đầy ({occupiedCount}/{activeCount})</Tag>
                    ) : (
                      <Tag tone="green">Còn chỗ ({occupiedCount}/{activeCount})</Tag>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-4">{deptName}</div>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    icon={<Plus size={11} />}
                    disabled={!room.isActive || busyKey === `add-bed-${room.id}`}
                    onClick={() => void handleAddBed(room)}
                  >
                    Thêm giường
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={busyKey === `room-${room.id}`}
                    onClick={() => void handleToggleRoomActive(room)}
                  >
                    {room.isActive ? 'Đóng' : 'Mở'}
                  </Button>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {room.beds.map(bed => (
                  <div
                    key={bed.id}
                    className={cx(
                      'flex flex-col justify-between rounded-md border p-2 text-[11.5px]',
                      !bed.isActive
                        ? 'border-line bg-[#f3f4f6] text-ink-4'
                        : bed.isOccupied
                          ? 'border-brand-200 bg-brand-50/70'
                          : 'border-[#c7e9da] bg-[#f3faf7]',
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono font-bold text-ink">{bed.code}</span>
                      <Tag tone={!bed.isActive ? 'gray' : bed.isOccupied ? 'blue' : 'green'}>
                        {!bed.isActive ? 'Bảo trì' : bed.isOccupied ? 'Đang nằm' : 'Trống'}
                      </Tag>
                    </div>

                    {bed.isOccupied && bed.occupant ? (
                      <div className="mt-1.5 space-y-0.5 text-[11px]">
                        <div className="truncate font-semibold text-ink" title={bed.occupant.patientName}>
                          {bed.occupant.patientName}
                        </div>
                        <div className="font-mono text-[10.5px] text-ink-3">
                          {bed.occupant.patientCode}{bed.occupant.visitCode ? ` · ${bed.occupant.visitCode}` : ''}
                        </div>
                        <div className="text-[10px] text-ink-4">Xếp lúc: {formatDateTime(bed.occupant.assignedAt)}</div>
                        <div className="pt-1">
                          <Button
                            variant="danger"
                            className="h-6 w-full text-[11px]"
                            disabled={busyKey === `release-${bed.id}`}
                            onClick={() => setReleaseTarget(bed)}
                          >
                            Trả giường (bed.release)
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-[10.5px] text-ink-4">
                          {bed.isActive ? 'Sẵn sàng xếp BN' : 'Đang tạm khóa'}
                        </span>
                        <button
                          type="button"
                          disabled={busyKey === `bed-${bed.id}`}
                          onClick={() => void handleToggleBedActive(bed)}
                          className="text-[11px] font-medium text-brand-600 hover:underline disabled:opacity-50"
                        >
                          {bed.isActive ? 'Bảo trì' : 'Mở lại'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>

      {creatingRoom && (
        <CreateRoomModal
          departments={clinicalDepts}
          onClose={() => setCreatingRoom(false)}
          onSaved={() => { setCreatingRoom(false); onChanged() }}
        />
      )}

      <ConfirmDialog
        open={releaseTarget != null}
        title={`Xác nhận trả giường ${releaseTarget?.code ?? ''}?`}
        message={releaseTarget?.occupant
          ? `Giải phóng giường ${releaseTarget.code} của bệnh nhân ${releaseTarget.occupant.patientName} (${releaseTarget.occupant.patientCode}). Đợt nằm hiện tại sẽ được đóng và ghi nhật ký.`
          : 'Đóng đợt nằm hiện tại của giường này.'}
        confirmLabel="Xác nhận trả giường"
        cancelLabel="Hủy"
        onConfirm={() => { if (releaseTarget) void handleReleaseBed(releaseTarget) }}
        onCancel={() => setReleaseTarget(null)}
      />
    </div>
  )
}

function CreateRoomModal({
  departments,
  onClose,
  onSaved,
}: {
  departments: AdminDepartment[]
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [code, setCode] = useState('')
  const [departmentId, setDepartmentId] = useState(String(departments.find(d => d.code === 'NOI')?.id ?? departments[0]?.id ?? ''))
  const [initialBedCount, setInitialBedCount] = useState('4')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!code.trim() || !departmentId) {
      toast.error('Thiếu thông tin buồng', ['Nhập mã buồng (vd: 205, 401) và chọn khoa quản lý.'])
      return
    }
    setBusy(true)
    try {
      const created = await createAdminRoom({
        code: code.trim(),
        departmentId: Number(departmentId),
        initialBedCount: Number(initialBedCount) || 0,
      })
      toast.success(`Đã tạo buồng ${created.code} kèm ${created.beds.length} giường`)
      onSaved()
    } catch (err) {
      toast.error('Không tạo được buồng mới', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Thêm buồng nội trú mới"
      width={440}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Hủy</Button>
          <Button onClick={() => void submit()} disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo buồng'}</Button>
        </>
      )}
    >
      <div className="space-y-3 text-[12px]">
        <label className="block">
          <div className="mb-1 text-ink-3">Mã buồng * (quy tắc: &lt;tầng&gt;&lt;phòng 2 chữ số&gt;)</div>
          <Input value={code} placeholder="vd: 205 hoặc 401" onChange={e => setCode(e.target.value)} />
        </label>
        <label className="block">
          <div className="mb-1 text-ink-3">Khoa lâm sàng quản lý *</div>
          <Select
            value={departmentId}
            onChange={e => setDepartmentId(e.target.value)}
            options={departments.map(d => ({ value: String(d.id), label: `${d.code} — ${d.name}` }))}
          />
        </label>
        <label className="block">
          <div className="mb-1 text-ink-3">Số giường khởi tạo (0–20)</div>
          <Input type="number" min={0} max={20} value={initialBedCount} onChange={e => setInitialBedCount(e.target.value)} />
        </label>
      </div>
    </Modal>
  )
}
