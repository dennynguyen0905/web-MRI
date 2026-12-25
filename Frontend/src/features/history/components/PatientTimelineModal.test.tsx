import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/shared/api/client'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { AppUser } from '@/shared/lib/types'
import { ToastProvider } from '@/shared/ui/Toast'
import { CLINICAL_RESTRICTED_MESSAGE } from '../lib/timeline'
import { PatientTimelineModal } from './PatientTimelineModal'

/* Dựng modal thật trong jsdom với mock server: tải → timeline → rỗng / lỗi, phím Esc, đánh dấu lần khám đang xem. */

const clinician: AppUser = {
  id: 2, username: 'bslamsang', fullName: 'BS. Lâm Sàng (demo)', email: '', departmentId: 7, roles: ['CLINICIAN'],
}

vi.mock('@/features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ user: clinician }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(async () => { await new Promise(r => setTimeout(r, 400)) })

describe('PatientTimelineModal', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    resetMockState()
    await api.request({ method: 'POST', path: '/auth/login', body: { username: 'bslamsang', password: DEMO_PASSWORD } })
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const render = async (props: { patientId: number | null; currentOrderId?: number | null; onClose?: () => void }) => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <PatientTimelineModal open onClose={props.onClose ?? (() => {})} patientId={props.patientId} currentOrderId={props.currentOrderId} />
        </ToastProvider>,
      )
    })
  }

  it('tải rồi hiện bệnh nhân + 3 lần khám, đánh dấu lần đang xem, ẩn lâm sàng chỉ định của bác sĩ khác', async () => {
    await render({ patientId: 4, currentOrderId: 40 })
    expect(document.body.textContent).toContain('Đang tải lịch sử khám')
    await settle()

    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.getAttribute('aria-labelledby')).toBeTruthy()
    expect(dialog.textContent).toContain('Phạm Thị Thu Hà')
    expect(dialog.textContent).toContain('3 lần khám · 3 ca chụp')
    expect(dialog.querySelectorAll('article')).toHaveLength(3)
    expect(dialog.querySelectorAll('h2').length).toBeGreaterThanOrEqual(3) // tên BN + 3 nhóm tháng
    expect(dialog.textContent).toContain('Tháng 09/2026')

    const current = dialog.querySelector('[aria-current="true"]')!
    expect(current.id).toBe('timeline-encounter-40')
    expect(current.textContent).toContain('ĐANG XEM')

    expect(dialog.textContent!.split(CLINICAL_RESTRICTED_MESSAGE)).toHaveLength(2) // đúng một lần khám bị ẩn (D34)
  })

  it('mở rộng / thu gọn chi tiết báo cáo bằng nút', async () => {
    await render({ patientId: 4, currentOrderId: 40 })
    await settle()
    const card = document.getElementById('timeline-encounter-40')!
    expect(card.textContent).not.toContain('Kỹ thuật')
    const toggle = [...card.querySelectorAll('button')].find(b => b.textContent === 'Xem chi tiết báo cáo')!
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    await act(async () => { toggle.click() })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(card.textContent).toContain('Kỹ thuật')
    expect(card.textContent).toContain('Khuyến nghị')
    await act(async () => { toggle.click() })
    expect(card.textContent).not.toContain('Khuyến nghị')
  })

  it('Esc đóng hộp thoại', async () => {
    const onClose = vi.fn()
    await render({ patientId: 4, onClose })
    await settle()
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('bệnh nhân chưa có lần khám nào → trạng thái rỗng', async () => {
    // Sau V17 mọi bệnh nhân seed đều có chỉ định, nên tạo bệnh nhân mới (chưa có chỉ định nào).
    const created = await api.request<{ id: number }>({
      method: 'POST', path: '/patients',
      body: { full_name: 'Bệnh Nhân Mới Tạo', dob_precision: 'DAY', date_of_birth: '1990-01-01', gender: 'M', social_insurance_no: 'GD4010199009999' },
    })
    await render({ patientId: created.id })
    await settle()
    expect(document.body.textContent).toContain('Bệnh nhân chưa có lần khám nào')
    expect(document.querySelectorAll('article')).toHaveLength(0)
  })

  it('lỗi 404 → thông báo và nút "Thử lại"', async () => {
    await render({ patientId: 424242 })
    await settle()
    const alert = document.querySelector('[role="alert"]')!
    expect(alert.textContent).toContain('Không tìm thấy bệnh nhân')
    expect([...alert.querySelectorAll('button')].some(b => b.textContent === 'Thử lại')).toBe(true)
  })
})
