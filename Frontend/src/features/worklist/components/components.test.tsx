import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { act, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Department, Device, ServiceItem, StatusCounts, WorklistRow } from '@/shared/lib/types'
import { Pagination } from './Pagination'
import { RelatedOrders } from './RelatedOrders'
import { DEFAULT_SIDEBAR_FILTERS, Sidebar, type SidebarFilters } from './Sidebar'
import { COLUMNS, OPTIONAL_COLUMNS, WorklistTable, useOptionalColumns, type ColumnKey } from './WorklistTable'

/* ------------------------------------------------------------- Dữ liệu giả */

let seq = 0
function makeRow(over: {
  id?: number
  status?: WorklistRow['study']['status']
  name?: string
  code?: string
  visit?: string | null
  conclusion?: string | null
  device?: boolean
  dob?: string | null
  precision?: 'DAY' | 'MONTH' | 'YEAR'
} = {}): WorklistRow {
  const id = over.id ?? ++seq
  return {
    study: {
      id, accessionNumber: `ACC-${id}`, orderId: id, serviceItemId: 1, deviceId: 1, status: over.status ?? 'SCHEDULED',
      studyInstanceUid: null, scheduledAt: '2026-11-01T02:00:00Z', startedAt: '2026-11-01T02:10:00Z',
      completedAt: '2026-11-01T02:30:00Z', dueAt: null, performedBy: null, readingUser: null, approvingUser: null,
    },
    order: {
      id, orderCode: `PCD-${id}`, patientId: id, visitCode: over.visit === undefined ? `LSVV-${id}` : over.visit,
      source: 'RIS', hisOrderId: null, syncStatus: 'NOT_APPLICABLE', orderingDepartmentId: 7,
      orderingDoctorName: `BS Chỉ Định ${id}`, patientClass: 'OUTPATIENT', room: null, bed: null,
      clinicalDiagnosis: null, orderedAt: '2026-11-01T01:00:00Z',
    },
    patient: {
      id, patientCode: over.code ?? `BN-${id}`, hisPatientId: null, fullName: over.name ?? `Bệnh nhân ${id}`,
      dateOfBirth: over.dob === undefined ? '1980-05-02' : over.dob, dobPrecision: over.precision ?? 'DAY',
      age: over.dob === null ? null : 46, ageApproximate: (over.precision ?? 'DAY') !== 'DAY', gender: 'F',
      socialInsuranceNo: null, phone: null, address: null, healthCheckCode: null,
    },
    service: { id: 1, code: 'MR-SN', name: 'Chụp MRI sọ não', modality: 'MR', bodyPart: 'Sọ não' },
    device: over.device === false ? null : { id: 1, code: 'MR-01', name: 'Máy MRI 01', modality: 'MR', departmentId: 4, aeTitle: null },
    department: over.device === false ? null : { id: 7, code: 'NOI', name: 'Nội tổng hợp', parentId: null, type: 'KHOA', sortOrder: 1 },
    reportSummary: over.conclusion ? { version: 1, status: 'FINAL', technique: 'KT', conclusion: over.conclusion } : null,
  } as unknown as WorklistRow
}

/* ---------------------------------------------------------- WorklistTable */

describe('WorklistTable', () => {
  afterEach(() => cleanup())

  const ALL_KEYS = Object.keys(COLUMNS) as ColumnKey[]
  const allOptional = new Set<ColumnKey>(OPTIONAL_COLUMNS.map(c => c.key))

  it('dựng đủ mọi cột với dữ liệu của hàng (kể cả tuổi xấp xỉ, thiếu máy chụp, kết luận trống)', () => {
    const rows = [
      makeRow({ id: 1, name: 'Trần Thị A', code: 'BN-A', conclusion: 'Không thấy bất thường', status: 'APPROVED' }),
      makeRow({ id: 2, name: 'Lê Văn B', code: 'BN-B', device: false, precision: 'YEAR', dob: '1960-01-01' }),
    ]
    render(
      <WorklistTable rows={rows} loading={false} columns={ALL_KEYS} selectedId={null} onSelect={() => {}}
        visibleOptional={allOptional} sort="" onSort={() => {}} />,
    )
    const headers = screen.getAllByRole('columnheader').map(h => h.textContent)
    for (const c of ALL_KEYS) expect(headers).toContain(COLUMNS[c].label)

    const [r1, r2] = screen.getAllByRole('row').slice(1)
    expect(within(r1).getAllByText('Trần Thị A')).toHaveLength(2) // cột Họ tên + Thông tin BN
    expect(within(r1).getByText('Không thấy bất thường')).toBeTruthy()
    expect(within(r1).getByText('ACC-1')).toBeTruthy()
    expect(within(r1).getByText('PCD-1')).toBeTruthy()
    expect(within(r1).getByText('Nội tổng hợp')).toBeTruthy()
    expect(within(r1).getByText('Duyệt xong')).toBeTruthy()
    // Hàng 2: tuổi xấp xỉ có tooltip, thiếu máy/khoa hiện gạch
    expect(within(r2).getByTitle('Tuổi xấp xỉ vì ngày sinh chỉ có năm hoặc tháng')).toBeTruthy()
    expect(within(r2).getAllByText('—').length).toBeGreaterThan(3)
    expect(within(r2).getByText('2')).toBeTruthy() // STT
  })

  it('cột tùy chọn chưa bật thì ẩn; cột bắt buộc luôn hiện', () => {
    render(
      <WorklistTable rows={[makeRow()]} loading={false} columns={['index', 'fullName', 'groupCode', 'service']}
        selectedId={null} onSelect={() => {}} visibleOptional={new Set<ColumnKey>(['service'])} sort="" onSort={() => {}} />,
    )
    const headers = screen.getAllByRole('columnheader').map(h => h.textContent)
    expect(headers).toContain('Họ tên')
    expect(headers).toContain('Chỉ định')
    expect(headers).not.toContain('Mã đoàn khám')
  })

  it('bấm tiêu đề cột sắp xếp được thì gọi onSort đúng trường; cột không sắp xếp thì nút bị khóa', () => {
    const onSort = vi.fn()
    render(
      <WorklistTable rows={[]} loading={false} columns={['index', 'patientCode', 'completedAt']} selectedId={null}
        onSelect={() => {}} visibleOptional={allOptional} sort="patient_code,asc" onSort={onSort} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Mã bệnh nhân' }))
    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc' }))
    expect(onSort.mock.calls).toEqual([['patient_code'], ['completed_at']])
    expect((screen.getByRole('button', { name: 'STT' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('click chọn hàng, double-click mở hàng; hàng đang chọn có aria-selected', () => {
    const onSelect = vi.fn()
    const onOpen = vi.fn()
    const rows = [makeRow({ id: 10 }), makeRow({ id: 11 })]
    render(
      <WorklistTable rows={rows} loading={false} columns={['index', 'fullName']} selectedId={11}
        onSelect={onSelect} onOpen={onOpen} visibleOptional={allOptional} sort="" onSort={() => {}} />,
    )
    const [r1, r2] = screen.getAllByRole('row').slice(1)
    expect(r1.getAttribute('aria-selected')).toBe('false')
    expect(r2.getAttribute('aria-selected')).toBe('true')
    fireEvent.click(r1)
    fireEvent.doubleClick(r1)
    expect(onSelect).toHaveBeenCalledWith(rows[0])
    expect(onOpen).toHaveBeenCalledWith(rows[0])
  })

  it('không có hàng: đang tải thì hiện "Đang tải…", tải xong thì hiện trạng thái rỗng', () => {
    const props = { columns: ['index'] as ColumnKey[], selectedId: null, onSelect: () => {}, visibleOptional: allOptional, sort: '', onSort: () => {} }
    const { rerender } = render(<WorklistTable rows={[]} loading {...props} />)
    // Mỗi trạng thái có hai bản: thẻ (màn hình nhỏ) và bảng (từ `md`), CSS chỉ hiện một.
    expect(screen.getAllByText('Đang tải…')).toHaveLength(2)
    expect(screen.queryByText('Không có ca chụp nào')).toBeNull()
    rerender(<WorklistTable rows={[]} loading={false} {...props} />)
    expect(screen.getAllByText('Không có ca chụp nào')).toHaveLength(2)
    expect(screen.queryByText('Đang tải…')).toBeNull()
  })

  it('useOptionalColumns bật sẵn các cột mặc định và bật/tắt được', () => {
    let api: ReturnType<typeof useOptionalColumns> | null = null
    const Probe = () => { api = useOptionalColumns(); return null }
    render(<Probe />)
    expect([...api!.visible].sort()).toEqual(OPTIONAL_COLUMNS.filter(c => c.defaultOn).map(c => c.key).sort())
    act(() => api!.toggle('groupCode'))
    expect(api!.visible.has('groupCode')).toBe(true)
    act(() => api!.toggle('service'))
    expect(api!.visible.has('service')).toBe(false)
  })
})

/* ------------------------------------------------------------- Pagination */

describe('Pagination', () => {
  afterEach(() => cleanup())

  function Controlled({ total, initial = 1, onPageSize = () => {} }: { total: number; initial?: number; onPageSize?: (n: number) => void }) {
    const [page, setPage] = useState(initial)
    return <Pagination page={page} pageSize={20} total={total} onPage={setPage} onPageSize={onPageSize} />
  }

  const pageButtons = () =>
    screen.getAllByRole('button').filter(b => /^\d+$/.test(b.textContent ?? '')).map(b => b.textContent)

  it('ít trang thì hiện đủ số trang, nút lùi khóa ở trang đầu, nút tới khóa ở trang cuối', () => {
    render(<Controlled total={45} />)
    expect(screen.getByText('Hiển thị 1–20 trên 45 ca chụp')).toBeTruthy()
    expect(pageButtons()).toEqual(['1', '2', '3'])
    const [prev, , , , next] = screen.getAllByRole('button')
    expect((prev as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(next)
    expect(screen.getByText('Hiển thị 21–40 trên 45 ca chụp')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '3' }))
    expect(screen.getByText('Hiển thị 41–45 trên 45 ca chụp')).toBeTruthy()
    expect((screen.getAllByRole('button')[4] as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('button')[0])
    expect(screen.getByText('Hiển thị 21–40 trên 45 ca chụp')).toBeTruthy()
  })

  it('nhiều trang thì rút gọn bằng dấu …', () => {
    render(<Controlled total={400} initial={10} />)
    expect(pageButtons()).toEqual(['1', '9', '10', '11', '20'])
    expect(screen.getAllByText('…')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: '1' }))
    expect(pageButtons()).toEqual(['1', '2', '20'])
    expect(screen.getAllByText('…')).toHaveLength(1)
  })

  it('không có dữ liệu thì hiển thị 0–0, có nhãn đơn vị tùy biến và đổi cỡ trang được', () => {
    const onPageSize = vi.fn()
    render(<Pagination page={1} pageSize={20} total={0} onPage={() => {}} onPageSize={onPageSize} unitLabel="bệnh nhân" />)
    expect(screen.getByText('Hiển thị 0–0 trên 0 bệnh nhân')).toBeTruthy()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '50' } })
    expect(onPageSize).toHaveBeenCalledWith(50)
  })
})

/* ---------------------------------------------------------------- Sidebar */

const DEPARTMENTS: Department[] = [
  { id: 1, code: 'CDHA', name: 'Chẩn đoán hình ảnh', parentId: null, type: 'KHOA', sortOrder: 1 },
  { id: 2, code: 'XQ', name: 'X-quang', parentId: 1, type: 'NHOM', sortOrder: 1 },
  { id: 3, code: 'CT', name: 'CT', parentId: 1, type: 'NHOM', sortOrder: 2 },
]
const DEVICES: Device[] = [
  { id: 1, code: 'CR-01', name: 'Máy X-quang 01', modality: 'CR', departmentId: 2, aeTitle: null },
  { id: 2, code: 'CT-01', name: 'Máy CT 01', modality: 'CT', departmentId: 3, aeTitle: null },
  { id: 9, code: 'TRUC', name: 'Máy trực thuộc khoa', modality: 'US', departmentId: 1, aeTitle: null },
]
const SERVICES: ServiceItem[] = [
  { id: 1, code: 'XQ-NGUC', name: 'X-quang ngực', modality: 'CR', bodyPart: 'Ngực' },
  { id: 4, code: 'CT-NGUC', name: 'CT ngực', modality: 'CT', bodyPart: 'Ngực' },
  { id: 3, code: 'CT-SN', name: 'CT sọ não', modality: 'CT', bodyPart: 'Sọ não' },
]
const COUNTS = { total: 1234, byStatus: {} } as unknown as StatusCounts

describe('Sidebar', () => {
  beforeEach(() => { try { localStorage.clear() } catch { /* ignore */ } })
  afterEach(() => cleanup())

  function Controlled({ onChange }: { onChange?: (p: Partial<SidebarFilters>) => void }) {
    const [filters, setFilters] = useState<SidebarFilters>(DEFAULT_SIDEBAR_FILTERS)
    return (
      <>
        <div data-testid="filters">{JSON.stringify(filters)}</div>
        <Sidebar
          filters={filters}
          onChange={p => { onChange?.(p); setFilters(f => ({ ...f, ...p })) }}
          departments={DEPARTMENTS} devices={DEVICES} serviceItems={SERVICES} counts={COUNTS} visibleCount={17}
        />
      </>
    )
  }
  const filters = () => JSON.parse(screen.getByTestId('filters').textContent!) as SidebarFilters
  const deviceBox = (name: string) => screen.getByText(name).closest('label')!.querySelector('input')!

  it('hiện số ca đang hiển thị / tổng, cây khoa → nhóm → máy', () => {
    render(<Controlled />)
    expect(screen.getByText('17')).toBeTruthy()
    expect(screen.getByText('| 1.234')).toBeTruthy()
    expect(screen.getByText('Chẩn đoán hình ảnh')).toBeTruthy()
    expect(screen.getByText('Máy X-quang 01')).toBeTruthy()
    expect(screen.getByText('Máy trực thuộc khoa')).toBeTruthy()
  })

  it('tick / bỏ tick máy chụp thì thêm / bớt deviceIds', () => {
    render(<Controlled />)
    fireEvent.click(deviceBox('Máy CT 01'))
    fireEvent.click(deviceBox('Máy X-quang 01'))
    expect(filters().deviceIds).toEqual([2, 1])
    fireEvent.click(deviceBox('Máy CT 01'))
    expect(filters().deviceIds).toEqual([1])
  })

  it('thu gọn nhóm/khoa thì ẩn máy bên trong, mở lại thì hiện', () => {
    render(<Controlled />)
    fireEvent.click(screen.getByTitle('X-quang'))
    expect(screen.queryByText('Máy X-quang 01')).toBeNull()
    expect(screen.getByText('Máy CT 01')).toBeTruthy()
    fireEvent.click(screen.getByTitle('X-quang'))
    expect(screen.getByText('Máy X-quang 01')).toBeTruthy()
    fireEvent.click(screen.getByTitle('Chẩn đoán hình ảnh'))
    expect(screen.queryByText('Máy CT 01')).toBeNull()
    expect(screen.queryByText('Máy trực thuộc khoa')).toBeNull()
  })

  it('đổi modality, loại bệnh nhân, chỉ định, bộ phận chụp (bộ phận không lặp)', () => {
    render(<Controlled />)
    const selects = screen.getAllByRole('combobox')
    const [modality, patientClass, service, bodyPart] = selects
    fireEvent.change(modality, { target: { value: 'CT' } })
    fireEvent.change(patientClass, { target: { value: 'INPATIENT' } })
    fireEvent.change(service, { target: { value: '4' } })
    fireEvent.change(bodyPart, { target: { value: 'Ngực' } })
    expect(filters()).toMatchObject({ modality: 'CT', patientClass: 'INPATIENT', serviceItemId: '4', bodyPart: 'Ngực' })
    const bodyOptions = within(bodyPart).getAllByRole('option').map(o => o.textContent)
    expect(bodyOptions).toEqual(['Bộ phận chụp', 'Ngực', 'Sọ não'])
  })

  it('thu gọn panel thì nhớ vào localStorage; dựng lại vẫn thu gọn, mở rộng lại được', () => {
    const { unmount } = render(<Controlled />)
    // Thu gọn chỉ ẩn cột ở màn hình lớn (`lg:hidden`); panel vẫn ở trong DOM vì là ngăn kéo ở màn hình nhỏ.
    const hiddenOnDesktop = () => screen.getByLabelText('Bộ lọc worklist').classList.contains('lg:hidden')
    expect(hiddenOnDesktop()).toBe(false)
    expect(screen.queryByTitle('Mở rộng danh sách máy')).toBeNull()
    fireEvent.click(screen.getByTitle('Thu gọn panel'))
    expect(hiddenOnDesktop()).toBe(true)
    expect(localStorage.getItem('vr-ris.worklist.sidebarCollapsed')).toBe('1')
    unmount()
    render(<Controlled />)
    expect(hiddenOnDesktop()).toBe(true)
    fireEvent.click(screen.getByTitle('Mở rộng danh sách máy'))
    expect(hiddenOnDesktop()).toBe(false)
    expect(screen.queryByTitle('Mở rộng danh sách máy')).toBeNull()
    expect(localStorage.getItem('vr-ris.worklist.sidebarCollapsed')).toBe('0')
  })

  it('localStorage bị chặn thì vẫn dựng panel mở rộng và thu gọn được', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    render(<Sidebar filters={DEFAULT_SIDEBAR_FILTERS} onChange={() => {}} departments={[]} devices={[]} serviceItems={[]} counts={null} visibleCount={0} />)
    expect(screen.getByText('Danh sách máy')).toBeTruthy()
    expect(screen.getByText('| 0')).toBeTruthy()
    fireEvent.click(screen.getByTitle('Thu gọn panel'))
    expect(screen.getByTitle('Mở rộng danh sách máy')).toBeTruthy()
    get.mockRestore()
    set.mockRestore()
  })
})

/* --------------------------------------------------------- RelatedOrders */

describe('RelatedOrders', () => {
  afterEach(() => cleanup())

  it('chưa chọn ca thì hiện trạng thái rỗng; đang tải thì không hiện', () => {
    const { rerender } = render(<RelatedOrders rows={[]} selectedId={null} onSelect={() => {}} loading={false} />)
    expect(screen.getByText('Chưa chọn ca chụp')).toBeTruthy()
    rerender(<RelatedOrders rows={[]} selectedId={null} onSelect={() => {}} loading />)
    expect(screen.queryByText('Chưa chọn ca chụp')).toBeNull()
  })

  it('gom theo đợt khám, tô đậm mã LSVV cùng đợt với ca đang chọn, click hàng thì chọn ca', () => {
    const onSelect = vi.fn()
    const rows = [
      makeRow({ id: 101, visit: 'LSVV-A', status: 'APPROVED' }),
      makeRow({ id: 102, visit: 'LSVV-B', device: false }),
      makeRow({ id: 103, visit: 'LSVV-A', status: 'UNREAD' }),
      makeRow({ id: 104, visit: null }),
    ]
    render(<RelatedOrders rows={rows} selectedId={103} onSelect={onSelect} loading={false} />)
    const visitCells = screen.getAllByTestId('related-visit-code')
    expect(visitCells).toHaveLength(4)
    const same = visitCells.filter(c => c.title === 'Cùng đợt khám với ca đang chọn')
    expect(same.map(c => c.textContent)).toEqual(['LSVV-A', 'LSVV-A'])
    expect(visitCells.some(c => c.textContent === '—')).toBe(true)
    const body = screen.getAllByRole('row').slice(1)
    const selected = body.find(r => r.textContent?.includes('PCD-103'))!
    expect(selected.className).toContain('bg-[#e8f0fe]')
    fireEvent.click(body.find(r => r.textContent?.includes('PCD-102'))!)
    expect(onSelect).toHaveBeenCalledWith(rows[1])
  })
})
