import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { api } from '@/shared/api/client'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { AppUser } from '@/shared/lib/types'
import { ToastProvider } from '@/shared/ui/Toast'
import { AddStudyModal } from './AddStudyModal'

/*
 * Cảnh báo MỀM trùng số điện thoại trong "Thêm ca chụp": gõ số đang gắn với hồ sơ khác rồi rời ô thì hiện
 * khung cảnh báo (không chặn), có nút "Dùng hồ sơ này" và "Đây là người khác". Dựng modal thật trong
 * jsdom với mock server (khớp backend `GET /patients?phone=`).
 */

const ktv: AppUser = {
  id: 3, username: 'ktv', fullName: 'KTV. Kỹ Thuật (demo)', email: '', departmentId: 1, roles: ['TECHNICIAN'],
}

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(async () => { await new Promise(r => setTimeout(r, 400)) })

// Bệnh nhân seed id 1: Nguyễn Văn Hùng, điện thoại 0335356056.
const SEED_PHONE = '0335356056'

describe('AddStudyModal: cảnh báo mềm trùng số điện thoại', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    resetMockState()
    await api.request({ method: 'POST', path: '/auth/login', body: { username: 'ktv', password: DEMO_PASSWORD } })
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    await act(async () => {
      root.render(
        <ToastProvider>
          <AddStudyModal open onClose={() => {}} user={ktv} onCreated={() => {}} />
        </ToastProvider>,
      )
    })
    await settle()
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const phoneInput = () => document.querySelector<HTMLInputElement>('input[type="tel"]')!

  const typePhone = async (value: string) => {
    const input = phoneInput()
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  // React nghe `focusout` cho onBlur.
  const blurPhone = async () => {
    await act(async () => { phoneInput().dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    await settle()
  }

  const alertBox = () => document.querySelector('[role="alert"]')

  it('số đang gắn với hồ sơ khác (kể cả khác định dạng) thì hiện khung cảnh báo kèm hồ sơ đó', async () => {
    expect(alertBox()).toBeNull()
    await typePhone('+84 335 356 056')
    await blurPhone()

    expect(alertBox()?.textContent).toContain('đang gắn với 1 hồ sơ khác')
    expect(alertBox()?.textContent).toContain('Nguyễn Văn Hùng')
    expect(alertBox()?.textContent).toContain('BN2608436')
  })

  it('số chưa ai dùng hoặc quá ngắn thì không cảnh báo', async () => {
    await typePhone('0999999999')
    await blurPhone()
    expect(alertBox()).toBeNull()

    await typePhone('12345')
    await blurPhone()
    expect(alertBox()).toBeNull()
  })

  it('gõ lại số thì cảnh báo cũ biến mất; "Đây là người khác" tắt cảnh báo', async () => {
    await typePhone(SEED_PHONE)
    await blurPhone()
    expect(alertBox()).not.toBeNull()

    await typePhone('03353560')
    expect(alertBox()).toBeNull()

    await typePhone(SEED_PHONE)
    await blurPhone()
    const dismiss = [...document.querySelectorAll('button')].find(b => b.textContent === 'Đây là người khác')!
    await act(async () => { dismiss.click() })
    expect(alertBox()).toBeNull()
  })

  it('"Dùng hồ sơ này" chuyển sang hồ sơ đã có và tắt cảnh báo', async () => {
    await typePhone(SEED_PHONE)
    await blurPhone()
    const use = [...document.querySelectorAll('button')].find(b => b.textContent === 'Dùng hồ sơ này')!
    await act(async () => { use.click() })

    expect(alertBox()).toBeNull()
    expect(document.body.textContent).toContain('Nguyễn Văn Hùng')
    expect(document.body.textContent).toContain('BN2608436')
  })
})
