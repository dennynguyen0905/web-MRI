import { useMemo, useState } from 'react'
import { useCurrentUser } from '@/features/auth/hooks/useAuth'
import { ApiError } from '@/shared/api/http'
import { PERMISSION_META, PERMISSIONS, ROLE_META, ROLE_ORDER, type Permission } from '@/shared/lib/auth'
import { formatDateTime } from '@/shared/lib/format'
import type { AdminDepartment, AdminUser, RoleCode } from '@/shared/lib/types'
import { useToast } from '@/shared/ui/Toast'
import { Button, Checkbox, EmptyState, Input, Modal, Select, Tag, cx } from '@/shared/ui/controls'
import { Check, Edit, Lock, User, UserPlus, Warning } from '@/shared/ui/Icon'
import { createAdminUser, resetAdminUserPassword, updateAdminUser } from '../api/adminApi'

interface Props {
  users: AdminUser[]
  departments: AdminDepartment[]
  onChanged: () => void
}

const ROLE_TONE: Record<RoleCode, 'blue' | 'green' | 'amber' | 'red' | 'gray'> = {
  ADMIN: 'red',
  CLINICIAN: 'blue',
  TECHNICIAN: 'amber',
  RADIOLOGIST: 'green',
  APPROVER: 'gray',
}

export function AdminUsersSection({ users, departments, onChanged }: Props) {
  const currentUser = useCurrentUser()
  const toast = useToast()

  const [subTab, setSubTab] = useState<'list' | 'matrix'>('list')
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<string>('')
  const [deptFilter, setDeptFilter] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')

  const [editing, setEditing] = useState<AdminUser | 'CREATE' | null>(null)
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  const deptById = useMemo(() => new Map(departments.map(d => [d.id, d])), [departments])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return users.filter(u => {
      if (statusFilter === 'ACTIVE' && !u.isActive) return false
      if (statusFilter === 'LOCKED' && u.isActive) return false
      if (roleFilter && !u.roles.includes(roleFilter as RoleCode)) return false
      if (deptFilter && String(u.departmentId ?? '') !== deptFilter) return false
      if (q) {
        const hit = u.username.toLowerCase().includes(q)
          || u.fullName.toLowerCase().includes(q)
          || (u.email ?? '').toLowerCase().includes(q)
        if (!hit) return false
      }
      return true
    })
  }, [users, search, roleFilter, deptFilter, statusFilter])

  const toggleActive = async (target: AdminUser) => {
    setBusyId(target.id)
    try {
      await updateAdminUser(target.id, { isActive: !target.isActive })
      toast.success(
        target.isActive
          ? `Đã khóa tài khoản ${target.username}`
          : `Đã mở khóa tài khoản ${target.username}`,
      )
      onChanged()
    } catch (err) {
      toast.error('Không đổi được trạng thái tài khoản', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-3">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-md border border-line bg-white p-0.5">
          <button
            type="button"
            onClick={() => setSubTab('list')}
            className={cx(
              'rounded px-3 py-1 text-[12px] font-medium transition-colors',
              subTab === 'list' ? 'bg-brand-600 text-white' : 'text-ink-3 hover:text-ink',
            )}
          >
            Danh sách tài khoản ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('matrix')}
            className={cx(
              'rounded px-3 py-1 text-[12px] font-medium transition-colors',
              subTab === 'matrix' ? 'bg-brand-600 text-white' : 'text-ink-3 hover:text-ink',
            )}
          >
            Ma trận phân quyền RBAC (18 × 5)
          </button>
        </div>

        {subTab === 'list' && (
          <Button icon={<UserPlus size={13} />} onClick={() => setEditing('CREATE')}>
            Tạo tài khoản mới
          </Button>
        )}
      </div>

      {subTab === 'list' ? (
        <div className="card overflow-hidden">
          <div className="grid gap-2 border-b border-line bg-[#fafbfc] p-3 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              withSearchIcon
              placeholder="Tìm tên đăng nhập, họ tên, email…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            <Select
              value={roleFilter}
              onChange={e => setRoleFilter(e.target.value)}
              placeholder="Tất cả vai trò"
              options={ROLE_ORDER.map(r => ({ value: r, label: `${ROLE_META[r].label} (${r})` }))}
            />
            <Select
              value={deptFilter}
              onChange={e => setDeptFilter(e.target.value)}
              placeholder="Tất cả khoa/phòng"
              options={departments.map(d => ({ value: String(d.id), label: `${d.code} — ${d.name}` }))}
            />
            <Select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              options={[
                { value: 'ALL', label: 'Tất cả trạng thái' },
                { value: 'ACTIVE', label: 'Đang hoạt động' },
                { value: 'LOCKED', label: 'Đã khóa' },
              ]}
            />
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<User size={16} />}
              title="Không tìm thấy tài khoản phù hợp"
              hint="Thử bỏ bớt bộ lọc hoặc tạo tài khoản nhân sự mới."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-line bg-[#f8fafc] text-[11px] font-semibold uppercase text-ink-3">
                    <th className="px-3 py-2">Tài khoản</th>
                    <th className="px-3 py-2">Khoa / Phòng</th>
                    <th className="px-3 py-2">Vai trò RBAC</th>
                    <th className="px-3 py-2">Trạng thái</th>
                    <th className="px-3 py-2">Ngày tạo</th>
                    <th className="px-3 py-2 text-right">Thao tác quản trị</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filtered.map(u => {
                    const dept = u.departmentId != null ? deptById.get(u.departmentId) : null
                    const isSelf = u.id === currentUser.id
                    return (
                      <tr key={u.id} className={cx('hover:bg-line-soft/50', !u.isActive && 'bg-[#fafbfc] opacity-75')}>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className={cx(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white',
                              u.isActive ? 'bg-brand-600' : 'bg-[#94a3b8]',
                            )}>
                              {u.fullName.slice(0, 1)}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-semibold text-ink">
                                {u.fullName}
                                {isSelf && <Tag tone="blue">Bạn</Tag>}
                              </div>
                              <div className="font-mono text-[11px] text-ink-4">
                                {u.username}{u.email ? ` · ${u.email}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-ink-2">
                          {dept ? `${dept.name} (${dept.code})` : <span className="text-ink-4">Toàn viện</span>}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {u.roles.map(r => (
                              <Tag key={r} tone={ROLE_TONE[r]}>{ROLE_META[r].short}</Tag>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <Tag tone={u.isActive ? 'green' : 'red'}>
                            {u.isActive ? 'Đang hoạt động' : 'Đã khóa'}
                          </Tag>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-ink-4">
                          {formatDateTime(u.createdAt)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button variant="ghost" icon={<Edit size={12} />} onClick={() => setEditing(u)}>
                              Sửa quyền
                            </Button>
                            <Button variant="ghost" icon={<Lock size={12} />} onClick={() => setResetTarget(u)}>
                              Đặt lại MK
                            </Button>
                            <Button
                              variant={u.isActive ? 'danger' : 'outline'}
                              disabled={isSelf || busyId === u.id}
                              title={isSelf ? 'Không thể tự khóa chính tài khoản của bạn' : undefined}
                              onClick={() => void toggleActive(u)}
                            >
                              {u.isActive ? 'Khóa' : 'Mở khóa'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <RbacMatrixView />
      )}

      {editing != null && (
        <UserEditorModal
          mode={editing}
          departments={departments}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            onChanged()
          }}
        />
      )}

      {resetTarget != null && (
        <ResetPasswordModal
          user={resetTarget}
          onClose={() => setResetTarget(null)}
          onDone={() => {
            setResetTarget(null)
            onChanged()
          }}
        />
      )}
    </div>
  )
}

function RbacMatrixView() {
  const permissions = Object.keys(PERMISSION_META) as Permission[]
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-line bg-[#fafbfc] px-4 py-3">
        <div className="text-[13px] font-semibold text-ink">Ma trận Phân quyền Chuẩn Y tế (18 Quyền × 5 Vai trò)</div>
        <div className="mt-0.5 text-[11.5px] text-ink-3">
          Tuân thủ nguyên tắc Phân tách Nhiệm vụ (SoD): <strong>ADMIN</strong> quản trị hệ thống & xử lý ngoại lệ nhưng
          tuyệt đối không đọc/duyệt kết quả lâm sàng (<strong>D15</strong>); người duyệt không được trùng người đọc báo cáo (<strong>D16</strong>).
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-line bg-[#f8fafc] text-[11px] font-semibold text-ink-3">
              <th className="px-3 py-2 text-left">Nhóm / Quyền hạn</th>
              {ROLE_ORDER.map(role => (
                <th key={role} className="px-2.5 py-2 text-center">
                  <div>{ROLE_META[role].short}</div>
                  <div className="font-mono text-[9.5px] font-normal text-ink-4">{role}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {permissions.map(perm => {
              const meta = PERMISSION_META[perm]
              return (
                <tr key={perm} className="hover:bg-line-soft/40">
                  <td className="px-3 py-2">
                    <div className="font-medium text-ink">{meta.label}</div>
                    <div className="text-[10.5px] text-ink-4">
                      <code className="font-mono text-ink-3">{perm}</code> · {meta.note}
                    </div>
                  </td>
                  {ROLE_ORDER.map(role => {
                    const granted = PERMISSIONS[role].includes(perm)
                    return (
                      <td key={role} className="px-2.5 py-2 text-center">
                        {granted ? (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#e6f5ef] text-[#057a55]">
                            <Check size={12} strokeWidth={2.5} />
                          </span>
                        ) : (
                          <span className="text-ink-4">—</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function UserEditorModal({
  mode,
  departments,
  onClose,
  onSaved,
}: {
  mode: AdminUser | 'CREATE'
  departments: AdminDepartment[]
  onClose: () => void
  onSaved: () => void
}) {
  const isCreate = mode === 'CREATE'
  const toast = useToast()
  const currentUser = useCurrentUser()
  // Backend chặn admin tự đổi vai trò của chính mình (ADMIN_SELF_ROLE_CHANGE_FORBIDDEN).
  const isSelfEdit = !isCreate && mode.id === currentUser.id

  const [username, setUsername] = useState(isCreate ? '' : mode.username)
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState(isCreate ? '' : mode.fullName)
  const [email, setEmail] = useState(isCreate ? '' : (mode.email ?? ''))
  const [departmentId, setDepartmentId] = useState(isCreate ? '' : (mode.departmentId ? String(mode.departmentId) : ''))
  const [roles, setRoles] = useState<RoleCode[]>(isCreate ? ['CLINICIAN'] : [...mode.roles])
  const [isActive, setIsActive] = useState(isCreate ? true : mode.isActive)
  const [busy, setBusy] = useState(false)

  const toggleRole = (role: RoleCode, checked: boolean) => {
    setRoles(prev => checked ? Array.from(new Set([...prev, role])) : prev.filter(r => r !== role))
  }

  const hasSoDWarning =
    (roles.includes('ADMIN') && (roles.includes('RADIOLOGIST') || roles.includes('APPROVER')))
    || (roles.includes('RADIOLOGIST') && roles.includes('APPROVER'))

  const submit = async () => {
    if (isCreate && (!username.trim() || password.length < 8)) {
      toast.error('Thiếu thông tin bắt buộc', ['Tên đăng nhập không được trống và mật khẩu tối thiểu 8 ký tự.'])
      return
    }
    if (!fullName.trim() || roles.length === 0) {
      toast.error('Thiếu thông tin bắt buộc', ['Nhập họ tên và chọn ít nhất một vai trò RBAC.'])
      return
    }
    setBusy(true)
    try {
      if (isCreate) {
        await createAdminUser({
          username: username.trim(),
          password,
          fullName: fullName.trim(),
          email: email.trim() || null,
          departmentId: departmentId ? Number(departmentId) : null,
          roles,
          isActive,
        })
        toast.success(`Đã tạo tài khoản ${username.trim().toLowerCase()}`)
      } else {
        await updateAdminUser(mode.id, {
          fullName: fullName.trim(),
          email: email.trim() || null,
          departmentId: departmentId ? Number(departmentId) : null,
          clearDepartment: !departmentId,
          roles,
          isActive,
        })
        toast.success(`Đã cập nhật tài khoản ${mode.username}`)
      }
      onSaved()
    } catch (err) {
      toast.error('Không lưu được tài khoản', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={isCreate ? 'Tạo tài khoản nhân sự mới' : `Cập nhật tài khoản: ${mode.username}`}
      icon={<UserPlus size={15} className="text-brand-600" />}
      width={540}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Hủy</Button>
          <Button onClick={() => void submit()} disabled={busy}>
            {busy ? 'Đang lưu…' : isCreate ? 'Tạo tài khoản' : 'Lưu thay đổi'}
          </Button>
        </>
      )}
    >
      <div className="space-y-3 text-[12px]">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <div className="mb-1 text-ink-3">Tên đăng nhập *</div>
            <Input
              value={username}
              disabled={!isCreate}
              placeholder="vd: bscdha3"
              onChange={e => setUsername(e.target.value)}
            />
          </label>
          {isCreate ? (
            <label className="block">
              <div className="mb-1 text-ink-3">Mật khẩu khởi tạo *</div>
              <Input
                type="password"
                value={password}
                placeholder="Tối thiểu 6 ký tự"
                onChange={e => setPassword(e.target.value)}
              />
            </label>
          ) : (
            <div className="flex items-end pb-1">
              <Checkbox checked={isActive} onChange={setIsActive} label="Tài khoản đang hoạt động" />
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <div className="mb-1 text-ink-3">Họ và tên *</div>
            <Input value={fullName} placeholder="BS. Nguyễn Văn A" onChange={e => setFullName(e.target.value)} />
          </label>
          <label className="block">
            <div className="mb-1 text-ink-3">Email công vụ</div>
            <Input value={email} placeholder="user@vr-ris.local" onChange={e => setEmail(e.target.value)} />
          </label>
        </div>

        <label className="block">
          <div className="mb-1 text-ink-3">Khoa / Nhóm trực thuộc</div>
          <Select
            value={departmentId}
            onChange={e => setDepartmentId(e.target.value)}
            placeholder="— Toàn viện / Không gắn cố định —"
            options={departments.map(d => ({ value: String(d.id), label: `${d.code} — ${d.name}` }))}
          />
        </label>

        <div>
          <div className="mb-1.5 text-ink-3">Gán vai trò RBAC *</div>
          {isSelfEdit && (
            <div className="mb-1.5 text-[11px] text-ink-4">
              Không thể tự đổi vai trò của chính bạn — nhờ quản trị viên khác thực hiện.
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {ROLE_ORDER.map(role => (
              <div key={role} className="rounded-md border border-line bg-[#fafbfc] px-2.5 py-2">
                <Checkbox
                  checked={roles.includes(role)}
                  disabled={isSelfEdit}
                  onChange={checked => toggleRole(role, checked)}
                  label={(
                    <span>
                      <strong className="text-ink">{ROLE_META[role].label}</strong>{' '}
                      <span className="font-mono text-[10.5px] text-ink-4">({role})</span>
                    </span>
                  )}
                />
              </div>
            ))}
          </div>
        </div>

        {hasSoDWarning && (
          <div className="flex items-start gap-2 rounded-md border border-[#f6e0b5] bg-[#fdf9ef] p-2.5 text-[11.5px] text-[#92400e]">
            <Warning size={14} className="mt-0.5 shrink-0" />
            <div>
              <strong>Cảnh báo Phân tách Nhiệm vụ (SoD):</strong> Hạn chế gán đồng thời <code>ADMIN</code> với vai trò lâm sàng,
              hoặc <code>RADIOLOGIST</code> kiêm <code>APPROVER</code> (hệ thống vẫn chặn tự duyệt ca do chính mình đọc).
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

function ResetPasswordModal({
  user,
  onClose,
  onDone,
}: {
  user: AdminUser
  onClose: () => void
  onDone: () => void
}) {
  const toast = useToast()
  const [newPassword, setNewPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (newPassword.length < 8) {
      toast.error('Mật khẩu chưa đạt chuẩn', ['Mật khẩu mới phải có tối thiểu 8 ký tự.'])
      return
    }
    setBusy(true)
    try {
      await resetAdminUserPassword(user.id, newPassword)
      toast.success(`Đã đặt lại mật khẩu cho ${user.username}`)
      onDone()
    } catch (err) {
      toast.error('Không đặt lại được mật khẩu', [err instanceof ApiError ? err.message : String(err)])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Đặt lại mật khẩu: ${user.username}`}
      icon={<Lock size={15} className="text-brand-600" />}
      width={420}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>Hủy</Button>
          <Button onClick={() => void submit()} disabled={busy}>
            {busy ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}
          </Button>
        </>
      )}
    >
      <div className="space-y-2.5 text-[12px]">
        <p className="text-ink-3">
          Đặt mật khẩu mới cho nhân sự <strong className="text-ink">{user.fullName}</strong>. Thao tác này sẽ được lưu vết trong nhật ký kiểm toán.
        </p>
        <label className="block">
          <div className="mb-1 text-ink-3">Mật khẩu mới *</div>
          <Input
            type="password"
            autoFocus
            value={newPassword}
            placeholder="Nhập tối thiểu 6 ký tự"
            onChange={e => setNewPassword(e.target.value)}
          />
        </label>
      </div>
    </Modal>
  )
}
