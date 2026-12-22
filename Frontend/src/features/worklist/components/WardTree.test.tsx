import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Ward } from '@/shared/lib/types'
import { EMPTY_WARD_SELECTION, type WardSelection } from '../lib/wardSelection'
import { WardNode } from './WardTree'

/* Nhánh khoa lâm sàng: khoa → buồng → giường, dữ liệu (kể cả số ca) từ `GET /wards`. */

const NOI: Ward = {
  departmentId: 7, code: 'NOI', name: 'Nội tổng hợp', roomCount: 2, bedCount: 3, occupiedBedCount: 2, studyCount: 5,
  rooms: [
    {
      id: 4, code: '201', floorNo: 2, isFull: false, bedCount: 1, occupiedBedCount: 0, studyCount: 0,
      beds: [{ id: 41, code: '201.1', bedNo: 1, isOccupied: false, studyCount: 0 }],
    },
    {
      id: 7, code: '204', floorNo: 2, isFull: true, bedCount: 2, occupiedBedCount: 2, studyCount: 3,
      beds: [
        { id: 71, code: '204.1', bedNo: 1, isOccupied: true, studyCount: 1 },
        { id: 72, code: '204.2', bedNo: 2, isOccupied: true, studyCount: 2 },
      ],
    },
  ],
}

function Harness({ initial = EMPTY_WARD_SELECTION, ward = NOI }: { initial?: WardSelection; ward?: Ward }) {
  const [sel, setSel] = useState<WardSelection>(initial)
  return (
    <>
      <div data-testid="sel">{JSON.stringify(sel)}</div>
      <WardNode ward={ward} selection={sel} onChange={setSel} />
    </>
  )
}

const sel = () => JSON.parse(screen.getByTestId('sel').textContent!) as WardSelection
const box = (scope: string) => document.querySelector<HTMLInputElement>(`${scope} input[type=checkbox]`)!
const scoped = (scope: string) => within(document.querySelector<HTMLElement>(scope)!)

describe('WardNode (cây khoa lâm sàng)', () => {
  afterEach(() => cleanup())

  it('mặc định thu gọn, có số ca của khoa; mở ra thấy tóm tắt giường có người và buồng hết chỗ', () => {
    render(<Harness />)
    expect(screen.getByText('Nội tổng hợp')).toBeTruthy()
    expect(screen.getByTitle('5 ca chụp của khoa Nội tổng hợp')).toBeTruthy()
    expect(screen.queryByText('Buồng 201')).toBeNull()

    fireEvent.click(screen.getByLabelText('Mở khoa Nội tổng hợp'))
    expect(screen.getByText(/2 buồng · 2\/3 giường có người · 1 buồng hết chỗ/)).toBeTruthy()
    expect(scoped('[data-room="201"]').getByText('Còn chỗ')).toBeTruthy()
    expect(scoped('[data-room="204"]').getByText('Hết chỗ')).toBeTruthy()
    expect(scoped('[data-room="204"]').getByText('T2 · 2/2')).toBeTruthy()
    expect(screen.getByTitle('3 ca chụp ở buồng 204')).toBeTruthy()
    expect(screen.getByTitle('Buồng 204 · Tầng 2 · 2/2 giường có người')).toBeTruthy()

    fireEvent.click(screen.getByLabelText('Thu gọn khoa Nội tổng hợp'))
    expect(screen.queryByText('Buồng 201')).toBeNull()
  })

  it('khoa chưa có buồng, buồng chưa có giường đều báo rõ; không buồng nào hết chỗ thì không ghi', () => {
    const { unmount } = render(<Harness ward={{ ...NOI, rooms: [], roomCount: 0, bedCount: 0, occupiedBedCount: 0 }} />)
    fireEvent.click(screen.getByLabelText('Mở khoa Nội tổng hợp'))
    expect(screen.getByText('Khoa chưa khai báo buồng.')).toBeTruthy()
    unmount()

    render(<Harness ward={{ ...NOI, rooms: [{ ...NOI.rooms[0], beds: [], bedCount: 0 }] }} />)
    fireEvent.click(screen.getByLabelText('Mở khoa Nội tổng hợp'))
    expect(screen.queryByText(/hết chỗ/)).toBeNull()
    fireEvent.click(screen.getByLabelText('Mở buồng 201'))
    expect(screen.getByText('Buồng chưa có giường.')).toBeTruthy()
  })

  it('mở buồng thấy giường (có người / trống, số ca); tích giường, buồng, khoa đúng thứ bậc', () => {
    render(<Harness initial={{ ...EMPTY_WARD_SELECTION, beds: ['204.2'] }} />)
    // Có 1 giường đang chọn trong khoa: hiện cạnh tên khoa.
    expect(scoped('[data-ward="NOI"]').getByText('1 chọn')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('Mở khoa Nội tổng hợp'))
    fireEvent.click(screen.getByLabelText('Mở buồng 204'))
    expect(screen.getByText('Giường 204.1')).toBeTruthy()
    expect(screen.getAllByTitle('Đang có bệnh nhân')).toHaveLength(2)
    expect(screen.getByTitle('2 ca chụp ở giường 204.2')).toBeTruthy()
    expect(box('[data-bed="204.2"]').checked).toBe(true)

    fireEvent.click(box('[data-bed="204.1"]'))
    expect(sel().beds).toEqual(['204.2', '204.1'])

    // Tích cả buồng: bỏ giường lẻ, mọi giường hiện đã tích và bị khóa.
    fireEvent.click(box('[data-room="204"]'))
    expect(sel()).toEqual({ wardDepartmentIds: [], rooms: ['204'], beds: [] })
    expect(box('[data-bed="204.1"]').checked).toBe(true)
    expect(box('[data-bed="204.1"]').disabled).toBe(true)

    // Tích cả khoa: bỏ buồng lẻ, buồng bị khóa ở trạng thái đã tích, ẩn số "chọn".
    fireEvent.click(box('[data-ward="NOI"]'))
    expect(sel()).toEqual({ wardDepartmentIds: [7], rooms: [], beds: [] })
    expect(box('[data-room="201"]').checked).toBe(true)
    expect(box('[data-room="201"]').disabled).toBe(true)
    expect(scoped('[data-ward="NOI"]').queryByText(/chọn$/)).toBeNull()

    fireEvent.click(box('[data-ward="NOI"]'))
    expect(sel()).toEqual(EMPTY_WARD_SELECTION)
    fireEvent.click(screen.getByLabelText('Thu gọn buồng 204'))
    expect(screen.queryByText('Giường 204.1')).toBeNull()
  })
})
