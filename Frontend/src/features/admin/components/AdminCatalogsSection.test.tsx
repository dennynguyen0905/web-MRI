import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import type { AdminDepartment, AdminDevice, AdminRoomOverview, AdminServiceItem } from '@/shared/lib/types'
import { renderWithProviders } from '@/test/renderWithProviders'
import { fetchAdminDepartments, fetchAdminDevices, fetchAdminServiceItems } from '../api/adminApi'
import { AdminPage } from '../pages/AdminPage'
import { AdminCatalogsSection } from './AdminCatalogsSection'

/*
 * Danh mục & hạ tầng: khoa/nhóm, máy chụp, dịch vụ kỹ thuật, sơ đồ buồng giường.
 * Dựng qua AdminPage để mỗi thao tác ghi vào mock server rồi nạp lại danh mục thật.
 */

const T = { timeout: 3000 }

async function renderCatalogs(tab?: 'devices' | 'services' | 'rooms') {
  renderWithProviders(<AdminPage />, { username: 'admin', route: '/admin?section=catalogs', path: '/admin' })
  await screen.findByText('CDHA_XQ', {}, T)
  if (tab) {
    const label = { devices: /^Máy chụp CĐHA \(/, services: /^Dịch vụ kỹ thuật \(/, rooms: /^Sơ đồ Buồng & Giường/ }[tab]
    fireEvent.click(screen.getByRole('button', { name: label }))
  }
}

const dialog = () => screen.getByRole('dialog')
const dField = (label: RegExp) => within(dialog()).getByLabelText(label) as HTMLInputElement
const rowOf = (code: string) => screen.getByText(code, { selector: 'td' }).closest('tr') as HTMLElement
const bodyRows = () => screen.getAllByRole('row').slice(1)
const save = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Lưu' }))
const roomCard = (code: string) => screen.getByText(`Buồng ${code}`).closest('.card') as HTMLElement
const bedBox = (code: string) => screen.getByText(code).parentElement!.parentElement as HTMLElement

describe('AdminCatalogsSection — Khoa & Nhóm', () => {
  beforeEach(() => {
    resetMockState()
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('hiển thị cây khoa → nhóm con theo đúng thứ tự', async () => {
    await renderCatalogs()
    const codes = bodyRows().map(r => r.querySelector('td')!.textContent)
    expect(codes).toEqual(['CDHA', 'CDHA_XQ', 'CDHA_CT', 'CDHA_MR', 'CDHA_SA', 'CC', 'NOI', 'NGOAI'])
    expect(within(rowOf('CDHA_XQ')).getByText('└')).toBeTruthy()
    expect(within(rowOf('CDHA_XQ')).getByText('NHOM')).toBeTruthy()
    expect(within(rowOf('NOI')).getByText('KHOA')).toBeTruthy()
  })

  it('thêm khoa mới: thiếu dữ liệu bị chặn, đủ thì lưu; trùng mã thì báo lỗi', async () => {
    await renderCatalogs()
    fireEvent.click(screen.getByRole('button', { name: 'Thêm Khoa / Nhóm' }))
    save()
    expect(await screen.findByText('Thiếu dữ liệu', {}, T)).toBeTruthy()

    fireEvent.change(dField(/^Mã \*/), { target: { value: 'TK' } })
    fireEvent.change(dField(/^Tên Khoa \/ Nhóm/), { target: { value: 'Khoa Thần kinh' } })
    fireEvent.change(dField(/^Thứ tự hiển thị/), { target: { value: '9' } })
    save()
    expect(await screen.findByText('Đã thêm Khoa Thần kinh', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(rowOf('TK')).getByText('9')).toBeTruthy(), T)

    fireEvent.click(screen.getByRole('button', { name: 'Thêm Khoa / Nhóm' }))
    fireEvent.change(dField(/^Mã \*/), { target: { value: 'CC' } })
    fireEvent.change(dField(/^Tên Khoa \/ Nhóm/), { target: { value: 'Cấp cứu 2' } })
    save()
    expect(await screen.findByText('Không lưu được khoa/nhóm', {}, T)).toBeTruthy()
    expect(screen.getByText("• Mã khoa/nhóm 'CC' đã tồn tại.")).toBeTruthy()
  })

  it('thêm nhóm chuyên môn: phải chọn khoa cha, chọn rồi thì nằm dưới khoa đó', async () => {
    await renderCatalogs()
    fireEvent.click(screen.getByRole('button', { name: 'Thêm Khoa / Nhóm' }))
    fireEvent.change(dField(/^Mã \*/), { target: { value: 'CDHA_DSA' } })
    fireEvent.change(dField(/^Tên Khoa \/ Nhóm/), { target: { value: 'Can thiệp mạch' } })
    fireEvent.change(dField(/^Phân loại/), { target: { value: 'NHOM' } })
    save()
    expect(await screen.findByText('Không lưu được khoa/nhóm', {}, T)).toBeTruthy()

    fireEvent.change(dField(/^Thuộc Khoa cha/), { target: { value: '1' } })
    save()
    expect(await screen.findByText('Đã thêm Can thiệp mạch', {}, T)).toBeTruthy()
    await waitFor(() => expect(screen.getByText('CDHA_DSA', { selector: 'td' })).toBeTruthy(), T)
    const codes = bodyRows().map(r => r.querySelector('td')!.textContent)
    expect(codes.indexOf('CDHA_DSA')).toBeLessThan(codes.indexOf('CC'))
  })

  it('sửa nhóm thành khoa gốc thì bỏ khoa cha; mã không sửa được', async () => {
    await renderCatalogs()
    fireEvent.click(within(rowOf('CDHA_SA')).getByRole('button', { name: 'Sửa' }))
    expect(within(dialog()).getByText('Sửa: Siêu âm')).toBeTruthy()
    expect(dField(/^Mã \*/).disabled).toBe(true)
    expect(dField(/^Thuộc Khoa cha/).value).toBe('1')
    fireEvent.change(dField(/^Tên Khoa \/ Nhóm/), { target: { value: 'Siêu âm tổng quát' } })
    fireEvent.change(dField(/^Phân loại/), { target: { value: 'KHOA' } })
    save()
    expect(await screen.findByText('Đã cập nhật Siêu âm tổng quát', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(rowOf('CDHA_SA')).getByText('KHOA')).toBeTruthy(), T)
    expect(within(rowOf('CDHA_SA')).queryByText('└')).toBeNull()
  })

  it('ngừng dùng rồi kích hoạt lại một khoa', async () => {
    await renderCatalogs()
    fireEvent.click(within(rowOf('CC')).getByRole('button', { name: 'Ngừng dùng' }))
    expect(await screen.findByText('Đã ngừng sử dụng Cấp cứu', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(rowOf('CC')).getByRole('button', { name: 'Kích hoạt' })).toBeTruthy(), T)
    fireEvent.click(within(rowOf('CC')).getByRole('button', { name: 'Kích hoạt' }))
    expect(await screen.findByText('Đã kích hoạt lại Cấp cứu', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(rowOf('CC')).getByText('Hoạt động')).toBeTruthy(), T)
  })
})

describe('AdminCatalogsSection — Máy chụp & Dịch vụ', () => {
  beforeEach(() => {
    resetMockState()
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('lọc máy theo modality; thêm máy mới (thiếu dữ liệu bị chặn, trùng mã báo lỗi)', async () => {
    await renderCatalogs('devices')
    expect(bodyRows()).toHaveLength(4)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'MR' } })
    expect(bodyRows()).toHaveLength(1)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '' } })
    expect(within(rowOf('MR-01')).getByText('MRI')).toBeTruthy()
    expect(within(rowOf('MR-01')).getByText('— / MR-01')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Thêm máy chụp' }))
    save()
    expect(await screen.findByText('Thiếu thông tin máy chụp', {}, T)).toBeTruthy()

    fireEvent.change(dField(/^Mã máy/), { target: { value: 'mr-02' } })
    fireEvent.change(dField(/^Tên máy chụp/), { target: { value: 'Máy MRI 3.0T' } })
    fireEvent.change(dField(/^Khoa \/ Nhóm quản lý/), { target: { value: '4' } })
    fireEvent.change(dField(/^DICOM AE Title/), { target: { value: 'MR3T_NEURO' } })
    fireEvent.change(dField(/^Station Name/), { target: { value: 'ROOM_MRI_02' } })
    save()
    expect(await screen.findByText('Đã thêm máy MR-02', {}, T)).toBeTruthy()
    await waitFor(() => expect(screen.getByText('MR3T_NEURO / ROOM_MRI_02')).toBeTruthy(), T)

    fireEvent.click(screen.getByRole('button', { name: 'Thêm máy chụp' }))
    fireEvent.change(dField(/^Mã máy/), { target: { value: 'CT-01' } })
    fireEvent.change(dField(/^Tên máy chụp/), { target: { value: 'Máy trùng' } })
    save()
    expect(await screen.findByText('Không lưu được máy chụp', {}, T)).toBeTruthy()
  })

  it('cấu hình máy hiện có và chuyển bảo trì / mở hoạt động lại', async () => {
    await renderCatalogs('devices')
    fireEvent.click(within(rowOf('CR-01')).getByRole('button', { name: 'Sửa' }))
    expect(within(dialog()).getByText('Cấu hình máy: CR-01')).toBeTruthy()
    expect(dField(/^Mã máy/).disabled).toBe(true)
    fireEvent.change(dField(/^Modality/), { target: { value: 'DX' } })
    fireEvent.change(dField(/^DICOM AE Title/), { target: { value: 'DX01' } })
    fireEvent.change(dField(/^Station Name/), { target: { value: '' } })
    save()
    expect(await screen.findByText('Đã cập nhật máy CR-01', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(rowOf('CR-01')).getByText('DX')).toBeTruthy(), T)
    expect(within(rowOf('CR-01')).getByText('DX01')).toBeTruthy()

    fireEvent.click(within(rowOf('CR-01')).getByRole('button', { name: 'Bảo trì' }))
    expect(await screen.findByText('Đã chuyển máy CR-01 sang chế độ Bảo trì', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(rowOf('CR-01')).getByRole('button', { name: 'Mở hoạt động' })).toBeTruthy(), T)
    fireEvent.click(within(rowOf('CR-01')).getByRole('button', { name: 'Mở hoạt động' }))
    expect(await screen.findByText('Đã mở hoạt động lại máy CR-01', {}, T)).toBeTruthy()
  })

  it('dịch vụ kỹ thuật: lọc, thêm, báo trùng, sửa và ngừng/áp dụng lại', async () => {
    await renderCatalogs('services')
    expect(bodyRows()).toHaveLength(6)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'CT' } })
    expect(bodyRows()).toHaveLength(2)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '' } })

    fireEvent.click(screen.getByRole('button', { name: 'Thêm dịch vụ kỹ thuật' }))
    save()
    expect(await screen.findByText('Thiếu thông tin dịch vụ', {}, T)).toBeTruthy()
    fireEvent.change(dField(/^Mã dịch vụ/), { target: { value: 'us-tg' } })
    fireEvent.change(dField(/^Tên chỉ định kỹ thuật/), { target: { value: 'Siêu âm tuyến giáp' } })
    fireEvent.change(dField(/^Modality/), { target: { value: 'US' } })
    save()
    expect(await screen.findByText('Đã thêm dịch vụ US-TG', {}, T)).toBeTruthy()
    await waitFor(() => expect(screen.getByText('Siêu âm tuyến giáp')).toBeTruthy(), T)
    const created = screen.getByText('Siêu âm tuyến giáp').closest('tr') as HTMLElement
    expect(within(created).getByText('—')).toBeTruthy() // chưa có bộ phận chụp

    fireEvent.click(screen.getByRole('button', { name: 'Thêm dịch vụ kỹ thuật' }))
    fireEvent.change(dField(/^Mã dịch vụ/), { target: { value: 'MR-SN' } })
    fireEvent.change(dField(/^Tên chỉ định kỹ thuật/), { target: { value: 'Trùng' } })
    save()
    expect(await screen.findByText('Không lưu được dịch vụ', {}, T)).toBeTruthy()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Hủy' }))

    fireEvent.click(within(rowOf('MR-SN')).getByRole('button', { name: 'Sửa' }))
    expect(within(dialog()).getByText('Sửa dịch vụ: MR-SN')).toBeTruthy()
    fireEvent.change(dField(/^Bộ phận chụp/), { target: { value: 'Đầu' } })
    save()
    expect(await screen.findByText('Đã cập nhật dịch vụ MR-SN', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(rowOf('MR-SN')).getByText('Đầu')).toBeTruthy(), T)

    fireEvent.click(within(rowOf('MR-SN')).getByRole('button', { name: 'Ngừng dùng' }))
    expect(await screen.findByText('Đã tạm ngưng dịch vụ MR-SN', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(rowOf('MR-SN')).getByRole('button', { name: 'Áp dụng' })).toBeTruthy(), T)
    fireEvent.click(within(rowOf('MR-SN')).getByRole('button', { name: 'Áp dụng' }))
    expect(await screen.findByText('Đã kích hoạt lại dịch vụ MR-SN', {}, T)).toBeTruthy()
  })
})

describe('AdminCatalogsSection — Buồng & Giường', () => {
  beforeEach(() => {
    resetMockState()
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('sơ đồ hiện 10 buồng, người đang nằm, buồng đầy; lọc theo khoa', async () => {
    mockDbForTests.rooms.find(r => r.code === '103')!.is_full = true
    await renderCatalogs('rooms')
    expect(screen.getAllByText(/^Buồng \d+$/)).toHaveLength(10)
    expect(within(roomCard('201')).getByText('Còn chỗ (1/4)')).toBeTruthy()
    expect(within(roomCard('103')).getByText('Đầy (0/4)')).toBeTruthy()
    expect(within(roomCard('201')).getByText('Nội tổng hợp')).toBeTruthy()
    expect(within(bedBox('201.3')).getByText('Đang nằm')).toBeTruthy()
    expect(within(bedBox('201.3')).getByText(/VV261030001/)).toBeTruthy()

    fireEvent.change(screen.getByRole('combobox'), { target: { value: '6' } })
    expect(screen.getAllByText(/^Buồng \d+$/)).toHaveLength(3)
  })

  it('trả giường qua hộp xác nhận: Hủy thì giữ nguyên, Xác nhận thì giường trống', async () => {
    await renderCatalogs('rooms')
    fireEvent.click(within(bedBox('201.3')).getByRole('button', { name: 'Trả giường (bed.release)' }))
    expect(screen.getByText('Xác nhận trả giường 201.3?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    expect(screen.queryByText('Xác nhận trả giường 201.3?')).toBeNull()

    fireEvent.click(within(bedBox('201.3')).getByRole('button', { name: 'Trả giường (bed.release)' }))
    expect(screen.getByText(/Giải phóng giường 201.3 của bệnh nhân/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận trả giường' }))
    expect(await screen.findByText('Đã trả giường 201.3 thành công', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(bedBox('201.3')).getByText('Trống')).toBeTruthy(), T)
    const bed = mockDbForTests.beds.find(b => b.code === '201.3')!
    expect(bed.is_occupied).toBe(false)
  })

  it('thêm giường, chuyển giường trống sang bảo trì rồi mở lại', async () => {
    await renderCatalogs('rooms')
    fireEvent.click(within(roomCard('101')).getByRole('button', { name: 'Thêm giường' }))
    expect(await screen.findByText('Đã thêm giường 101.5', {}, T)).toBeTruthy()
    await waitFor(() => expect(screen.getByText('101.5')).toBeTruthy(), T)

    fireEvent.click(within(bedBox('101.1')).getByRole('button', { name: 'Bảo trì' }))
    expect(await screen.findByText('Đã chuyển giường 101.1 sang bảo trì', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(bedBox('101.1')).getByText('Đang tạm khóa')).toBeTruthy(), T)
    fireEvent.click(within(bedBox('101.1')).getByRole('button', { name: 'Mở lại' }))
    expect(await screen.findByText('Đã mở sử dụng giường 101.1', {}, T)).toBeTruthy()
  })

  it('đóng/mở buồng trống; buồng còn bệnh nhân nằm thì không đóng được', async () => {
    await renderCatalogs('rooms')
    fireEvent.click(within(roomCard('103')).getByRole('button', { name: 'Đóng' }))
    expect(await screen.findByText('Đã ngừng sử dụng buồng 103', {}, T)).toBeTruthy()
    await waitFor(() => expect(within(roomCard('103')).getByText('Ngừng dùng')).toBeTruthy(), T)
    expect((within(roomCard('103')).getByRole('button', { name: 'Thêm giường' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(within(roomCard('103')).getByRole('button', { name: 'Mở' }))
    expect(await screen.findByText('Đã kích hoạt lại buồng 103', {}, T)).toBeTruthy()

    fireEvent.click(within(roomCard('201')).getByRole('button', { name: 'Đóng' }))
    expect(await screen.findByText('Không cập nhật được buồng', {}, T)).toBeTruthy()
    expect(screen.getByText(/Buồng 201 đang có bệnh nhân nằm/)).toBeTruthy()
  })

  it('thêm buồng mới: thiếu mã bị chặn, số giường quá 20 và trùng mã báo lỗi, hợp lệ thì tạo', async () => {
    await renderCatalogs('rooms')
    fireEvent.click(screen.getByRole('button', { name: 'Thêm buồng mới' }))
    expect(dField(/^Khoa lâm sàng quản lý/).value).toBe('7') // mặc định khoa Nội
    const create = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Tạo buồng' }))
    create()
    expect(await screen.findByText('Thiếu thông tin buồng', {}, T)).toBeTruthy()

    fireEvent.change(dField(/^Mã buồng/), { target: { value: '205' } })
    fireEvent.change(dField(/^Số giường khởi tạo/), { target: { value: '30' } })
    create()
    expect(await screen.findByText('• Số giường khởi tạo phải từ 0 đến 20.', {}, T)).toBeTruthy()

    fireEvent.change(dField(/^Mã buồng/), { target: { value: '201' } })
    fireEvent.change(dField(/^Số giường khởi tạo/), { target: { value: '2' } })
    create()
    expect(await screen.findByText("• Mã buồng '201' đã tồn tại.", {}, T)).toBeTruthy()

    fireEvent.change(dField(/^Mã buồng/), { target: { value: '205' } })
    create()
    expect(await screen.findByText('Đã tạo buồng 205 kèm 2 giường', {}, T)).toBeTruthy()
    await waitFor(() => expect(screen.getByText('Buồng 205')).toBeTruthy(), T)
    expect(screen.getByText('205.2')).toBeTruthy()
  })
})

describe('AdminCatalogsSection — lỗi máy chủ khi bản ghi không còn tồn tại', () => {
  beforeEach(() => resetMockState())
  afterEach(() => cleanup())

  it('mọi nút bật/tắt và sửa trên bản ghi ma đều báo lỗi thay vì im lặng', async () => {
    const ghostDept: AdminDepartment = { id: 990, code: 'MA', name: 'Khoa ma', parentId: null, type: 'KHOA', sortOrder: 1, isActive: true }
    const ghostDevice: AdminDevice = {
      id: 990, code: 'MA-01', name: 'Máy ma', modality: 'CT', departmentId: 777, aeTitle: null, stationName: null, isActive: true,
    }
    const ghostService: AdminServiceItem = { id: 990, code: 'MA-SV', name: 'Dịch vụ ma', modality: 'CT', bodyPart: '', isActive: false }
    const ghostRoom: AdminRoomOverview = {
      id: 990, code: '909', floorNo: 9, departmentId: 990, isActive: true, isFull: false,
      beds: [
        { id: 9901, roomId: 990, code: '909.1', bedNo: 1, isActive: true, isOccupied: false, occupant: null },
        {
          id: 9902, roomId: 990, code: '909.2', bedNo: 2, isActive: true, isOccupied: true,
          occupant: { assignmentId: 1, patientId: 1, patientCode: 'BN-MA', patientName: 'Bệnh nhân ma', visitCode: null, assignedAt: '2026-11-01T00:00:00Z' },
        },
      ],
    }
    const onChanged = vi.fn()
    const { unmount } = renderWithProviders(
      <AdminCatalogsSection departments={[ghostDept]} devices={[ghostDevice]} serviceItems={[ghostService]} rooms={[ghostRoom]} onChanged={onChanged} />,
      { username: 'admin' },
    )
    await screen.findByText('Khoa ma', {}, T)
    fireEvent.click(screen.getByRole('button', { name: 'Ngừng dùng' }))
    expect(await screen.findByText('Không cập nhật được khoa/nhóm', {}, T)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }))
    save()
    expect(await screen.findByText(/Không tìm thấy khoa\/nhóm id=990/, {}, T)).toBeTruthy()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Hủy' }))

    fireEvent.click(screen.getByRole('button', { name: /^Máy chụp CĐHA/ }))
    expect(screen.getByText('#777')).toBeTruthy() // khoa không có trong danh mục
    fireEvent.click(screen.getByRole('button', { name: 'Bảo trì' }))
    expect(await screen.findByText('Không cập nhật được trạng thái máy', {}, T)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }))
    save()
    expect(await screen.findByText('Không lưu được máy chụp', {}, T)).toBeTruthy()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Hủy' }))

    fireEvent.click(screen.getByRole('button', { name: /^Dịch vụ kỹ thuật/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }))
    expect(await screen.findByText('Không cập nhật được dịch vụ', {}, T)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Sửa' }))
    save()
    expect(await screen.findByText(/Không tìm thấy dịch vụ id=990/, {}, T)).toBeTruthy()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Hủy' }))

    fireEvent.click(screen.getByRole('button', { name: /^Sơ đồ Buồng/ }))
    expect(screen.getByText('Khoa ma')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Thêm giường' }))
    expect(await screen.findByText('Không thêm được giường mới', {}, T)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(await screen.findByText('Không cập nhật được buồng', {}, T)).toBeTruthy()
    fireEvent.click(within(bedBox('909.1')).getByRole('button', { name: 'Bảo trì' }))
    expect(await screen.findByText('Không đổi được trạng thái giường', {}, T)).toBeTruthy()
    expect(within(bedBox('909.2')).getByText('BN-MA')).toBeTruthy()
    fireEvent.click(within(bedBox('909.2')).getByRole('button', { name: 'Trả giường (bed.release)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận trả giường' }))
    expect(await screen.findByText('Không trả được giường', {}, T)).toBeTruthy()
    expect(onChanged).not.toHaveBeenCalled()
    unmount()
  })

  it('tạo buồng cho khoa không tồn tại thì báo lỗi; danh mục khoa rỗng thì không tạo được máy', async () => {
    const ghostDept: AdminDepartment = { id: 990, code: 'MA', name: 'Khoa ma', parentId: null, type: 'KHOA', sortOrder: 1, isActive: true }
    renderWithProviders(
      <AdminCatalogsSection initialTab="rooms" departments={[ghostDept]} devices={[]} serviceItems={[]} rooms={[]} onChanged={() => {}} />,
      { username: 'admin' },
    )
    await screen.findByRole('button', { name: 'Thêm buồng mới' }, T)
    fireEvent.click(screen.getByRole('button', { name: 'Thêm buồng mới' }))
    expect(dField(/^Khoa lâm sàng quản lý/).value).toBe('990')
    fireEvent.change(dField(/^Mã buồng/), { target: { value: '905' } })
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Tạo buồng' }))
    expect(await screen.findByText('Không tạo được buồng mới', {}, T)).toBeTruthy()
    fireEvent.click(within(dialog()).getByRole('button', { name: 'Hủy' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    cleanup()

    renderWithProviders(
      <AdminCatalogsSection initialTab="devices" departments={[]} devices={[]} serviceItems={[]} rooms={[]} onChanged={() => {}} />,
      { username: 'admin' },
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm máy chụp' }, T))
    fireEvent.change(dField(/^Mã máy/), { target: { value: 'X-01' } })
    fireEvent.change(dField(/^Tên máy chụp/), { target: { value: 'Máy X' } })
    save()
    expect(await screen.findByText('Thiếu thông tin máy chụp', {}, T)).toBeTruthy()
    // Không có bản ghi nào được tạo.
    expect((await fetchAdminDevices()).some(d => d.code === 'X-01')).toBe(false)
    expect((await fetchAdminDepartments()).length).toBe(8)
    expect((await fetchAdminServiceItems()).length).toBe(6)
  })
})
