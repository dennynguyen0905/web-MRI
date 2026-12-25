import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { login } from '@/features/auth/api/authApi'
import { fetchStatusCounts, fetchWorklist } from '@/features/worklist/api/worklistApi'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { seedCount } from '@/test/seed'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { WorklistRow } from '@/shared/lib/types'
import {
  fetchAdminDevices, fetchAdminRooms, fetchAdminUsers, fetchAuditLogs, fetchIdentityConflicts,
} from '../api/adminApi'
import { AdminDashboardSection } from './AdminDashboardSection'

/* Tổng quan quản trị: KPI tính từ dữ liệu seed thật, thẻ trạng thái NeuroView AI, điều hướng sang mục con. */

const T = { timeout: 3000 }

async function loadSeedProps() {
  await login('admin', DEMO_PASSWORD)
  const [counts, worklist, users, devices, rooms, conflicts, audit] = await Promise.all([
    fetchStatusCounts(),
    fetchWorklist({
      tab: '', timeField: 'SCHEDULED', dateFrom: '', dateTo: '', statuses: [],
      departmentIds: [], deviceIds: [], modalities: [], serviceItemIds: [], bodyParts: [], patientClass: '',
      patientCode: '', fullName: '', visitCode: '', orderCode: '', page: 1, pageSize: 200, sort: '',
    }),
    fetchAdminUsers(),
    fetchAdminDevices(),
    fetchAdminRooms(),
    fetchIdentityConflicts({ resolution: 'PENDING', page: 1, pageSize: 50 }),
    fetchAuditLogs({ page: 1, pageSize: 10 }),
  ])
  return {
    counts, allStudies: worklist.items, users, devices, rooms,
    pendingConflicts: conflicts.items, recentAudit: audit.items,
  }
}

const jsonResponse = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

describe('AdminDashboardSection', () => {
  beforeEach(() => {
    resetMockState()
    window.localStorage.clear()
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('KPI tính đúng từ seed: tổng ca, % đã duyệt, khóa mềm, xung đột, buồng giường, tài khoản, máy chụp', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    const props = await loadSeedProps()
    render(<AdminDashboardSection {...props} onNavigate={() => {}} />)

    const total = props.counts.total
    const approvedPct = Math.round((props.counts.byStatus.APPROVED / total) * 100)
    expect(screen.getByText(`${approvedPct}% đã duyệt`)).toBeTruthy()
    expect(screen.getByText(`${seedCount('READING')} đang đọc · ${seedCount('APPROVING')} đang duyệt`)).toBeTruthy()
    expect(screen.getByText('Chờ đối chiếu')).toBeTruthy()
    // 10 bệnh nhân nội trú đang nằm trên 40 giường (10 buồng × 4).
    expect(screen.getByText('25% lấp đầy')).toBeTruthy()
    expect(screen.getByText('10 buồng hoạt động ·', { exact: false })).toBeTruthy()
    expect(screen.getByText('0 tài khoản đang khóa')).toBeTruthy()
    expect(screen.getByText('0 máy đang bảo trì')).toBeTruthy()
    expect(screen.getByText('Ngưỡng cảnh báo SLA:', { exact: false }).textContent).toContain('30 phút')
    // Phân bổ modality: MRI có trong seed.
    expect(screen.getByText('MRI')).toBeTruthy()
    // Nhật ký gần nhất (tối đa 6 dòng).
    expect(screen.getAllByText(/→ /).length).toBe(6)
    expect(screen.getByText('MOCK SERVER (Trình duyệt)')).toBeTruthy()
  })

  it('NeuroView trả ONLINE: hiện GPU, VRAM và trạng thái rảnh; kiểm tra lại lần hai thấy CPU đang chạy', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => jsonResponse({ sanSang: true, dangChay: null, thietBi: 'cuda', tenThietBi: 'RTX 4090', vramGb: 24 }))
      .mockImplementationOnce(() => jsonResponse({ sanSang: false, dangChay: 'ca-07' }))
    vi.stubGlobal('fetch', fetchMock)
    render(<AdminDashboardSection
      counts={null} allStudies={[]} users={[]} devices={[]} rooms={[]}
      pendingConflicts={[]} recentAudit={[]} onNavigate={() => {}}
    />)

    expect(await screen.findByText(/ONLINE — Mô hình AI sẵn sàng/, {}, T)).toBeTruthy()
    expect(screen.getByText('CUDA GPU')).toBeTruthy()
    expect(screen.getByText('RTX 4090')).toBeTruthy()
    expect(screen.getByText('24 GB VRAM')).toBeTruthy()
    expect(screen.getByText('Đang rảnh — Sẵn sàng chạy SegResNet 3D')).toBeTruthy()
    expect(String(fetchMock.mock.calls[0][0])).toBe('http://127.0.0.1:8899/api/ai-san-sang')

    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra lại' }))
    expect(await screen.findByText(/ONLINE — Chưa sẵn sàng/, {}, T)).toBeTruthy()
    expect(screen.getByText('CPU')).toBeTruthy()
    expect(screen.getByText('Không rõ thiết bị')).toBeTruthy()
    expect(screen.getByText('Đang chạy: ca-07')).toBeTruthy()
  })

  it('NeuroView không chạy: hiện OFFLINE kèm lỗi kết nối; lỗi HTTP có trường loi thì hiện nguyên văn', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
      .mockImplementationOnce(() => jsonResponse({ loi: 'Mô hình đang nạp' }, 503))
    vi.stubGlobal('fetch', fetchMock)
    render(<AdminDashboardSection
      counts={null} allStudies={[]} users={[]} devices={[]} rooms={[]}
      pendingConflicts={[]} recentAudit={[]} onNavigate={() => {}}
    />)

    expect(await screen.findByText(/Không kết nối được máy chủ NeuroView tại http:\/\/127.0.0.1:8899/, {}, T)).toBeTruthy()
    expect(screen.getByText('OFFLINE')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra lại' }))
    expect(await screen.findByText('Mô hình đang nạp', {}, T)).toBeTruthy()
  })

  it('không có dữ liệu: KPI về 0, xung đột đồng bộ sạch, chưa có nhật ký', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    render(<AdminDashboardSection
      counts={null} allStudies={[]} users={[]} devices={[]} rooms={[]}
      pendingConflicts={[]} recentAudit={[]} onNavigate={() => {}}
    />)
    expect(screen.getByText('0% đã duyệt')).toBeTruthy()
    expect(screen.getByText('Đã đồng bộ sạch')).toBeTruthy()
    expect(screen.getByText('0% lấp đầy')).toBeTruthy()
    expect(screen.getByText('Chưa có dòng nhật ký nào.')).toBeTruthy()
    await screen.findByText('OFFLINE', {}, T)
  })

  it('counts rỗng thì tự đếm từ danh sách ca; máy bảo trì và buồng gần đầy đổi cảnh báo', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    const props = await loadSeedProps()
    const pick = (status: string) => props.allStudies.filter(r => r.study.status === status)
    const rows: WorklistRow[] = [...pick('APPROVED').slice(0, 1), ...pick('READING').slice(0, 2), ...pick('SCHEDULED').slice(0, 1)]
    const devices = props.devices.map((d, i) => (i === 0 ? { ...d, isActive: false } : d))
    const users = props.users.map((u, i) => (i === 1 ? { ...u, isActive: false } : u))
    // Một buồng 4 giường đã có 4 người nằm → 100% lấp đầy, 1 buồng đầy.
    const room = { ...props.rooms[0], isFull: true, beds: props.rooms[0].beds.map(b => ({ ...b, isActive: true, isOccupied: true })) }

    render(<AdminDashboardSection
      counts={null} allStudies={rows} users={users} devices={devices} rooms={[room]}
      pendingConflicts={[]} recentAudit={[]} onNavigate={() => {}}
    />)
    expect(screen.getByText('25% đã duyệt')).toBeTruthy()
    expect(screen.getByText('2 đang đọc · 0 đang duyệt')).toBeTruthy()
    expect(screen.getByText('100% lấp đầy')).toBeTruthy()
    expect(screen.getByText('1 máy đang bảo trì')).toBeTruthy()
    expect(screen.getByText('1 tài khoản đang khóa')).toBeTruthy()
    await screen.findByText('OFFLINE', {}, T)
  })

  it('các thẻ và nút gọi onNavigate đúng mục và tab con', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    const onNavigate = vi.fn()
    render(<AdminDashboardSection
      counts={null} allStudies={[]} users={[]} devices={[]} rooms={[]}
      pendingConflicts={[]} recentAudit={[]} onNavigate={onNavigate}
    />)
    fireEvent.click(screen.getByText('Tổng ca toàn viện'))
    fireEvent.click(screen.getByText('Khóa mềm đang giữ'))
    fireEvent.click(screen.getByText('Xung đột HIS – RIS'))
    fireEvent.click(screen.getByText('Buồng & Giường nội trú'))
    fireEvent.click(screen.getByText('Mở điều phối'))
    fireEvent.click(screen.getByText('Tài khoản nhân sự'))
    fireEvent.click(screen.getByText('Máy chụp CĐHA'))
    fireEvent.click(screen.getByRole('button', { name: 'Cấu hình' }))
    fireEvent.click(screen.getByText('Xem tất cả'))
    expect(onNavigate.mock.calls).toEqual([
      ['operations'],
      ['operations', 'locks'],
      ['conflicts'],
      ['catalogs', 'rooms'],
      ['operations'],
      ['users'],
      ['catalogs', 'devices'],
      ['settings'],
      ['audit'],
    ])
    await waitFor(() => expect(screen.getByText('OFFLINE')).toBeTruthy(), T)
  })
})
