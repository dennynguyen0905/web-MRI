import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { act, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Department, Device, ServiceItem, WorklistRow } from '@/shared/lib/types'
import { Pagination } from './Pagination'
import { RelatedOrders } from './RelatedOrders'
import {
  DEFAULT_STUDY_FILTERS, activeFilterCount, imagingDepartmentName, modalitiesOf, type StudyFilters,
} from '../lib/studyFilters'
import { StudyFilterBar } from './StudyFilterBar'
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
    expect(within(r1).getByText('Duyệt xong').querySelector('svg')).toBeNull() // cột Trạng thái không có icon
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

  it('Chỉ định và Kết luận chia chỗ theo tỉ lệ; bố cục gọn (tab Chờ chụp / Chờ đọc) thu hẹp cột Kết luận', () => {
    const widths = (columns: ColumnKey[], compactWidths?: boolean) => {
      render(
        <WorklistTable rows={[makeRow({ conclusion: 'Không thấy bất thường' })]} loading={false} columns={columns}
          selectedId={null} onSelect={() => {}} visibleOptional={allOptional} sort="" onSort={() => {}}
          compactWidths={compactWidths} />,
      )
      const w = ['Chỉ định', 'Kết luận'].map(n => screen.getByRole('columnheader', { name: n }).style.width)
      cleanup()
      return w
    }
    expect(widths(['index', 'status', 'service', 'conclusion'])).toEqual(['20%', '26%'])
    // Bố cục do prop quyết định, không còn suy ra từ việc có cột Trạng thái hay không.
    expect(widths(['index', 'patientCode', 'service', 'conclusion'])).toEqual(['20%', '26%'])
    expect(widths(['index', 'status', 'patientCode', 'service', 'conclusion'], true)).toEqual(['28%', '12%'])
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
    // Không có cột trống trước STT: số tiêu đề và số ô đúng bằng số cột yêu cầu.
    expect(screen.getAllByRole('columnheader').map(h => h.textContent)).toEqual(['STT', 'Họ tên'])
    expect(within(r2).getAllByRole('cell')).toHaveLength(2)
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

/* --------------------------------------------------------- StudyFilterBar */

const DEPARTMENTS: Department[] = [
  { id: 7, code: 'NOI', name: 'Nội tổng hợp', parentId: null, type: 'KHOA', sortOrder: 1 },
  { id: 1, code: 'CDHA', name: 'Chẩn đoán hình ảnh', parentId: null, type: 'KHOA', sortOrder: 2 },
  { id: 2, code: 'XQ', name: 'X-quang', parentId: 1, type: 'NHOM', sortOrder: 1 },
]
const DEVICES: Device[] = [
  { id: 1, code: 'CR-01', name: 'Máy X-quang 01', modality: 'CR', departmentId: 2, aeTitle: null },
  { id: 2, code: 'CT-01', name: 'Máy CT 01', modality: 'CT', departmentId: 2, aeTitle: null },
  { id: 3, code: 'DX-01', name: 'Máy X-quang DX 02', modality: 'DX', departmentId: 2, aeTitle: null },
]
const SERVICES: ServiceItem[] = [
  { id: 1, code: 'XQ-NGUC', name: 'X-quang ngực', modality: 'CR', bodyPart: 'Ngực' },
  { id: 4, code: 'CT-NGUC', name: 'CT ngực', modality: 'CT', bodyPart: 'Ngực' },
  { id: 3, code: 'CT-SN', name: 'CT sọ não', modality: 'CT', bodyPart: 'Sọ não' },
]

describe('StudyFilterBar', () => {
  afterEach(() => cleanup())

  function Controlled({ mobileOpen }: { mobileOpen?: boolean }) {
    const [filters, setFilters] = useState<StudyFilters>(DEFAULT_STUDY_FILTERS)
    return (
      <>
        <div data-testid="filters">{JSON.stringify(filters)}</div>
        <StudyFilterBar
          filters={filters} onChange={p => setFilters(f => ({ ...f, ...p }))}
          devices={DEVICES} serviceItems={SERVICES} mobileOpen={mobileOpen}
        />
      </>
    )
  }
  const filters = () => JSON.parse(screen.getByTestId('filters').textContent!) as StudyFilters
  const select = (name: string) => screen.getByRole('combobox', { name }) as HTMLSelectElement
  const options = (name: string) => within(select(name)).getAllByRole('option').map(o => o.textContent)
  const pick = (name: string, value: string) => fireEvent.change(select(name), { target: { value } })

  it('loại máy có đủ X-quang, CT, MRI, Siêu âm; chưa chọn loại thì chưa chọn được tên máy', () => {
    render(<Controlled />)
    expect(options('Loại máy')).toEqual(['Loại máy', 'X-quang', 'CT', 'MRI', 'Siêu âm'])
    expect(select('Tên máy').disabled).toBe(true)
    expect(options('Tên máy')).toEqual(['Tên máy'])
  })

  it('chọn loại máy xong thì chỉ hiện máy của loại đó (X-quang gồm cả CR và DX)', () => {
    render(<Controlled />)
    pick('Loại máy', 'XRAY')
    expect(select('Tên máy').disabled).toBe(false)
    expect(options('Tên máy')).toEqual(['Tất cả máy', 'Máy X-quang 01', 'Máy X-quang DX 02'])
    pick('Loại máy', 'CT')
    expect(options('Tên máy')).toEqual(['Tất cả máy', 'Máy CT 01'])
  })

  it('đổi hoặc bỏ loại máy thì bỏ luôn máy đang chọn', () => {
    render(<Controlled />)
    pick('Loại máy', 'CT')
    pick('Tên máy', '2')
    expect(filters()).toMatchObject({ machineType: 'CT', deviceId: '2' })
    pick('Loại máy', 'XRAY')
    expect(filters()).toMatchObject({ machineType: 'XRAY', deviceId: '' })
    pick('Tên máy', '3')
    pick('Loại máy', '')
    expect(filters()).toMatchObject({ machineType: '', deviceId: '' })
  })

  it('đổi loại bệnh nhân, chỉ định, bộ phận chụp (bộ phận không lặp)', () => {
    render(<Controlled />)
    expect(options('Loại bệnh nhân')).toEqual(['Loại bệnh nhân', 'Nội trú', 'Ngoại trú'])
    expect(options('Bộ phận chụp')).toEqual(['Bộ phận chụp', 'Ngực', 'Sọ não'])
    pick('Loại bệnh nhân', 'INPATIENT')
    pick('Chỉ định', '4')
    pick('Bộ phận chụp', 'Ngực')
    expect(filters()).toMatchObject({ patientClass: 'INPATIENT', serviceItemId: '4', bodyPart: 'Ngực' })
  })

  it('màn hình nhỏ: ẩn khi chưa mở, hiện khi mở', () => {
    const { rerender } = render(<Controlled />)
    const bar = () => screen.getByRole('group', { name: 'Bộ lọc worklist' })
    expect(bar().classList.contains('max-lg:hidden')).toBe(true)
    rerender(<Controlled mobileOpen />)
    expect(bar().classList.contains('max-lg:hidden')).toBe(false)
  })
})

describe('studyFilters', () => {
  it('đổi loại máy sang mã modality gửi API; chưa chọn thì không lọc', () => {
    expect(modalitiesOf('XRAY')).toEqual(['CR', 'DX'])
    expect(modalitiesOf('MRI')).toEqual(['MR'])
    expect(modalitiesOf('')).toEqual([])
  })

  it('đếm số ô lọc đang bật, không tính trạng thái', () => {
    expect(activeFilterCount(DEFAULT_STUDY_FILTERS)).toBe(0)
    expect(activeFilterCount({ ...DEFAULT_STUDY_FILTERS, machineType: 'CT', deviceId: '2', bodyPart: 'Ngực' })).toBe(3)
  })

  it('tên khoa là khoa gốc có máy chụp, không phải khoa lâm sàng; chưa có danh mục thì rỗng', () => {
    expect(imagingDepartmentName(DEPARTMENTS, DEVICES)).toBe('Chẩn đoán hình ảnh')
    expect(imagingDepartmentName([], [])).toBe('')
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
