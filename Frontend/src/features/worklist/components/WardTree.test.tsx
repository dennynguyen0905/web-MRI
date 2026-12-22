import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/shared/api/client'
import { resetMockState } from '@/shared/api/mock/mockClient'
import type { Department, Room } from '@/shared/lib/types'
import { renderWithProviders } from '@/test/renderWithProviders'
import { EMPTY_WARD_SELECTION, type WardSelection } from '../lib/wardSelection'
import { WardNode } from './WardTree'

/* Nhánh khoa lâm sàng: khoa → buồng → giường; giường tải từ mock server khi mở buồng. */

const NOI: Department = { id: 7, code: 'NOI', name: 'Nội tổng hợp', parentId: null, type: 'KHOA', sortOrder: 3 } as Department
const rooms: Room[] = [
  { id: 4, code: '201', floorNo: 2, departmentId: 7, isFull: false },
  { id: 7, code: '204', floorNo: 2, departmentId: 7, isFull: true },
]

function Harness({ initial = EMPTY_WARD_SELECTION, wardRooms = rooms }: { initial?: WardSelection; wardRooms?: Room[] }) {
  const [sel, setSel] = useState<WardSelection>(initial)
  return (
    <>
      <div data-testid="sel">{JSON.stringify(sel)}</div>
      <WardNode ward={NOI} rooms={wardRooms} selection={sel} onChange={setSel} />
    </>
  )
}

const sel = () => JSON.parse(screen.getByTestId('sel').textContent!) as WardSelection
const box = (scope: string) => document.querySelector<HTMLInputElement>(`${scope} input[type=checkbox]`)!

describe('WardNode (cây khoa lâm sàng)', () => {
  beforeEach(() => resetMockState())
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it('mặc định thu gọn; mở khoa thấy tóm tắt buồng và cờ còn chỗ / hết chỗ', async () => {
    renderWithProviders(<Harness />, { username: 'bscdha' })
    expect(await screen.findByText('Nội tổng hợp')).toBeTruthy()
    expect(screen.queryByText('Buồng 201')).toBeNull()

    fireEvent.click(screen.getByLabelText('Mở khoa Nội tổng hợp'))
    expect(screen.getByText('2 buồng · 1 hết chỗ')).toBeTruthy()
    expect(within(document.querySelector('[data-room="201"]')!).getByText('Còn chỗ')).toBeTruthy()
    expect(within(document.querySelector('[data-room="204"]')!).getByText('Hết chỗ')).toBeTruthy()

    fireEvent.click(screen.getByLabelText('Thu gọn khoa Nội tổng hợp'))
    expect(screen.queryByText('Buồng 201')).toBeNull()
  })

  it('khoa chưa có buồng thì báo rõ; đủ buồng còn chỗ thì ghi "đều còn chỗ"', async () => {
    const view = renderWithProviders(<Harness wardRooms={[]} />, { username: 'bscdha' })
    fireEvent.click(await screen.findByLabelText('Mở khoa Nội tổng hợp'))
    expect(screen.getByText('Khoa chưa khai báo buồng.')).toBeTruthy()
    view.unmount()

    renderWithProviders(<Harness wardRooms={[rooms[0]]} />, { username: 'bscdha' })
    fireEvent.click(await screen.findByLabelText('Mở khoa Nội tổng hợp'))
    expect(screen.getByText('1 buồng · đều còn chỗ')).toBeTruthy()
  })

  it('mở buồng thì tải giường (mã, có bệnh nhân hay trống); tích giường, buồng, khoa đúng thứ bậc', async () => {
    renderWithProviders(<Harness initial={{ ...EMPTY_WARD_SELECTION, beds: ['204.2'] }} />, { username: 'bscdha' })
    fireEvent.click(await screen.findByLabelText('Mở khoa Nội tổng hợp'))
    // Có 1 giường đang chọn trong khoa: hiện số đếm cạnh tên khoa.
    expect(within(document.querySelector('[data-ward="NOI"]')!).getByText('1')).toBeTruthy()

    fireEvent.click(screen.getByLabelText('Mở buồng 204'))
    expect(await screen.findByText('Giường 204.1', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getAllByText(/Đang có bệnh nhân|Giường trống/).length).toBeGreaterThan(0)
    expect(box('[data-bed="204.2"]').checked).toBe(true)

    // Tích giường khác.
    fireEvent.click(box('[data-bed="204.3"]'))
    expect(sel().beds).toEqual(['204.2', '204.3'])

    // Tích cả buồng: bỏ giường lẻ, mọi giường hiện đã tích và bị khóa.
    fireEvent.click(box('[data-room="204"]'))
    expect(sel()).toEqual({ wardDepartmentIds: [], rooms: ['204'], beds: [] })
    expect(box('[data-bed="204.1"]').checked).toBe(true)
    expect(box('[data-bed="204.1"]').disabled).toBe(true)

    // Tích cả khoa: bỏ buồng lẻ, buồng bị khóa ở trạng thái đã tích.
    fireEvent.click(box('[data-ward="NOI"]'))
    expect(sel()).toEqual({ wardDepartmentIds: [7], rooms: [], beds: [] })
    expect(box('[data-room="201"]').checked).toBe(true)
    expect(box('[data-room="201"]').disabled).toBe(true)

    // Bỏ tích khoa.
    fireEvent.click(box('[data-ward="NOI"]'))
    expect(sel()).toEqual(EMPTY_WARD_SELECTION)

    fireEvent.click(screen.getByLabelText('Thu gọn buồng 204'))
    expect(screen.queryByText('Giường 204.1')).toBeNull()
  })

  it('buồng không có giường hoặc tải giường lỗi thì báo trong cây', async () => {
    const request = api.request.bind(api)
    vi.spyOn(api, 'request').mockImplementation(req => {
      if (req.path === '/rooms/4/beds') return Promise.resolve([] as never)
      if (req.path === '/rooms/7/beds') return Promise.reject(new Error('mất kết nối'))
      return request(req)
    })
    renderWithProviders(<Harness />, { username: 'bscdha' })
    fireEvent.click(await screen.findByLabelText('Mở khoa Nội tổng hợp'))
    fireEvent.click(screen.getByLabelText('Mở buồng 201'))
    expect(await screen.findByText('Buồng chưa có giường.')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Mở buồng 204'))
    await waitFor(() => expect(screen.getByText('Không tải được danh sách giường.')).toBeTruthy())
  })
})
