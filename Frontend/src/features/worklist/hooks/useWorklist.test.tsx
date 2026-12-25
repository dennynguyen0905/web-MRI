import { cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAllRooms, useBeds, useReferenceData, useRooms } from './useWorklist'

function Probe({ departmentId, roomId, enabled }: { departmentId: number | null; roomId: number | null; enabled: boolean }) {
  const rooms = useRooms(departmentId, enabled)
  const all = useAllRooms(enabled)
  const beds = useBeds(roomId, enabled)
  const ref = useReferenceData()
  return (
    <div>
      <div data-testid="rooms">{rooms.data ? rooms.data.map(r => r.code).join(',') : 'none'}</div>
      <div data-testid="all">{all.data ? String(all.data.length) : 'none'}</div>
      <div data-testid="beds">{beds.data ? beds.data.map(b => b.code).join(',') : 'none'}</div>
      <div data-testid="ref">{ref.data ? `${ref.data.departments.length}/${ref.data.devices.length}/${ref.data.serviceItems.length}` : 'none'}</div>
    </div>
  )
}

describe('useWorklist: hook buồng/giường và dữ liệu tham chiếu', () => {
  beforeEach(() => resetMockState())
  afterEach(() => cleanup())

  it('khi bật: tải buồng của khoa, toàn bộ buồng và giường của buồng', async () => {
    renderWithProviders(<Probe departmentId={7} roomId={4} enabled />, { username: 'bslamsang' })
    await waitFor(() => expect(screen.getByTestId('rooms').textContent).toBe('201,202,203,204'), { timeout: 3000 })
    await waitFor(() => expect(screen.getByTestId('beds').textContent).toBe('201.1,201.2,201.3,201.4'), { timeout: 3000 })
    expect(Number(screen.getByTestId('all').textContent)).toBe(10)
    await waitFor(() => expect(screen.getByTestId('ref').textContent).toBe('8/4/6'), { timeout: 3000 })
  })

  it('khi tắt hoặc chưa chọn khoa/buồng thì không gọi API', async () => {
    renderWithProviders(<Probe departmentId={null} roomId={null} enabled />, { username: 'bslamsang' })
    await waitFor(() => expect(screen.getByTestId('ref').textContent).not.toBe('none'), { timeout: 3000 })
    expect(screen.getByTestId('rooms').textContent).toBe('none')
    expect(screen.getByTestId('beds').textContent).toBe('none')
    cleanup()
    renderWithProviders(<Probe departmentId={7} roomId={4} enabled={false} />, { username: 'bslamsang' })
    await waitFor(() => expect(screen.getByTestId('ref').textContent).not.toBe('none'), { timeout: 3000 })
    expect(screen.getByTestId('all').textContent).toBe('none')
    expect(screen.getByTestId('rooms').textContent).toBe('none')
  })
})
