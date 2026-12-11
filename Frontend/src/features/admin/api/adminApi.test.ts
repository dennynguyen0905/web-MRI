import { beforeEach, describe, expect, it } from 'vitest'
import { login } from '@/features/auth/api/authApi'
import { transitionStudy } from '@/features/studies/api/studiesApi'
import { ApiError } from '@/shared/api/http'
import { createMockClient, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import {
  createAdminBed, createAdminDepartment, createAdminDevice, createAdminRoom, createAdminServiceItem,
  createAdminUser, fetchAdminDepartments, fetchAdminDevices, fetchAdminRooms, fetchAdminServiceItems,
  fetchAdminUsers, fetchAuditLogs, fetchIdentityConflicts, releaseOccupiedBed, resetAdminUserPassword,
  resolveIdentityConflict, updateAdminBed, updateAdminDevice, updateAdminUser,
} from './adminApi'

describe('adminApi (mock mode)', () => {
  beforeEach(() => {
    resetMockState()
  })

  it('ADMIN không nhập liệu nghiệp vụ: tạo bệnh nhân, chỉ định, đặt UID, T2 đều 403', async () => {
    const client = createMockClient()
    await client.request({ method: 'POST', path: '/auth/login', body: { username: 'admin', password: DEMO_PASSWORD } })
    const forbidden = { status: 403 }
    await expect(client.request({
      method: 'POST', path: '/patients', body: { full_name: 'Bệnh Nhân Thử', dob_precision: 'DAY', gender: 'M' },
    })).rejects.toMatchObject(forbidden)
    await expect(client.request({
      method: 'POST', path: '/imaging-orders',
      body: { patient_id: 1, ordering_department_id: 6, ordering_doctor_name: 'BS. Thử', patient_class: 'OUTPATIENT', studies: [{ service_item_id: 1 }] },
    })).rejects.toMatchObject(forbidden)
    await expect(client.request({
      method: 'PATCH', path: '/studies/1', body: { study_instance_uid: '1.2.3.4' },
    })).rejects.toMatchObject(forbidden)
  })

  it('blocks non-admin roles from accessing admin endpoints and audit logs', async () => {
    await login('bslamsang', DEMO_PASSWORD)
    await expect(fetchAdminUsers()).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' })
    await expect(fetchAuditLogs()).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' })
  })

  it('manages users lifecycle, enforces self-lock protection, and blocks locked login', async () => {
    await login('admin', DEMO_PASSWORD)

    const initialUsers = await fetchAdminUsers()
    expect(initialUsers.length).toBeGreaterThanOrEqual(7)

    // Cannot lock self
    await expect(updateAdminUser(1, { isActive: false })).rejects.toMatchObject({
      status: 409,
      code: 'ADMIN_SELF_LOCK_FORBIDDEN',
    })

    // Cannot change own roles (e.g. self-grant RADIOLOGIST to bypass D15)
    await expect(updateAdminUser(1, { roles: ['ADMIN', 'RADIOLOGIST'] })).rejects.toMatchObject({
      status: 409,
      code: 'ADMIN_SELF_ROLE_CHANGE_FORBIDDEN',
    })

    // Password must be at least 8 characters
    await expect(createAdminUser({
      username: 'ktv_ngan', password: '1234567', fullName: 'KTV Ngắn', roles: ['TECHNICIAN'],
    })).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' })

    // Create new technician account
    const created = await createAdminUser({
      username: 'ktv_moi',
      password: 'password123',
      fullName: 'KTV. Mới Tạo',
      email: 'ktv_moi@vr-ris.local',
      departmentId: 1,
      roles: ['TECHNICIAN'],
    })
    expect(created.username).toBe('ktv_moi')
    expect(created.roles).toEqual(['TECHNICIAN'])

    // Reset password and verify login with new password works
    await resetAdminUserPassword(created.id, 'newpass456')
    await login('ktv_moi', 'newpass456')

    // Lock the account as admin and verify login fails
    await login('admin', DEMO_PASSWORD)
    await updateAdminUser(created.id, { isActive: false })
    await expect(login('ktv_moi', 'newpass456')).rejects.toBeInstanceOf(ApiError)
  })

  it('manages master data catalogs and room/bed release workflow', async () => {
    await login('admin', DEMO_PASSWORD)

    const dept = await createAdminDepartment({
      code: 'TK',
      name: 'Khoa Thần kinh',
      parentId: null,
      type: 'KHOA',
      sortOrder: 9,
    })
    expect((await fetchAdminDepartments()).some(d => d.code === 'TK')).toBe(true)

    const device = await createAdminDevice({
      code: 'MR-02',
      name: 'Máy MRI 3.0T Thần kinh',
      modality: 'MR',
      departmentId: dept.id,
      aeTitle: 'MR3T_TK',
    })
    const updatedDev = await updateAdminDevice(device.id, { isActive: false })
    expect(updatedDev.isActive).toBe(false)
    expect((await fetchAdminDevices()).find(d => d.id === device.id)?.isActive).toBe(false)

    const srv = await createAdminServiceItem({
      code: 'MR-SN-CO',
      name: 'Chụp MRI sọ não có tiêm thuốc',
      modality: 'MR',
      bodyPart: 'Sọ não',
    })
    expect((await fetchAdminServiceItems()).some(s => s.id === srv.id)).toBe(true)

    // Create room 405 with 2 beds, add 3rd bed, toggle maintenance
    const room = await createAdminRoom({ code: '405', departmentId: dept.id, initialBedCount: 2 })
    expect(room.floorNo).toBe(4)
    expect(room.beds.map(b => b.code)).toEqual(['405.1', '405.2'])

    const thirdBed = await createAdminBed(room.id, 3)
    expect(thirdBed.code).toBe('405.3')

    const maint = await updateAdminBed(thirdBed.id, false)
    expect(maint.isActive).toBe(false)

    // Release an occupied bed (201.3) and verify it becomes unoccupied
    const roomsBefore = await fetchAdminRooms()
    const occupiedBed = roomsBefore.flatMap(r => r.beds).find(b => b.code === '201.3')!
    expect(occupiedBed.isOccupied).toBe(true)
    expect(occupiedBed.occupant).not.toBeNull()

    await releaseOccupiedBed(occupiedBed.id)
    const roomsAfter = await fetchAdminRooms()
    const releasedBed = roomsAfter.flatMap(r => r.beds).find(b => b.code === '201.3')!
    expect(releasedBed.isOccupied).toBe(false)
    expect(releasedBed.occupant).toBeNull()
  })

  it('resolves HIS-RIS conflicts, performs T4/T9 admin transitions, and records audit logs', async () => {
    await login('admin', DEMO_PASSWORD)

    const pending = await fetchIdentityConflicts({ resolution: 'PENDING' })
    expect(pending.total).toBe(3)

    const resolved = await resolveIdentityConflict(pending.items[0].id, {
      resolution: 'TAKE_HIS',
      note: 'Đối chiếu khớp thẻ BHYT',
    })
    expect(resolved.resolution).toBe('TAKE_HIS')
    expect(resolved.resolvedBy?.username).toBe('admin')

    // Admin releases READING lock on study 4 (T4)
    const t4 = await transitionStudy(4, 'UNREAD', 'BS đọc cũ đổi ca trực')
    expect(t4.study.status).toBe('UNREAD')
    expect(t4.study.readingUser).toBeNull()

    // Audit log reflects recent admin operations
    const logs = await fetchAuditLogs({ action: 'STATUS_CHANGE', page: 1, pageSize: 20 })
    expect(logs.items.some(l => l.entityType === 'STUDY' && l.entityId === 4 && l.actorUsername === 'admin')).toBe(true)

    const conflictLogs = await fetchAuditLogs({ entityType: 'IDENTITY_CONFLICT', page: 1, pageSize: 20 })
    expect(conflictLogs.items.some(l => l.entityId === pending.items[0].id)).toBe(true)
  })
})
