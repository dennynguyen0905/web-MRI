import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import { AuthProvider } from '../hooks/useAuth'
import { LoginPage } from './LoginPage'

// Chỉ trang đăng nhập "thấy" chế độ live; tầng gọi API vẫn là mock như mọi test khác.
vi.mock('@/shared/api/client', async importOriginal => ({
  ...(await importOriginal<typeof import('@/shared/api/client')>()),
  isMockMode: false,
}))

describe('LoginPage khi gọi backend thật', () => {
  afterEach(cleanup)

  it('không hiện mật khẩu chung; bấm tài khoản demo chỉ điền tên và đưa con trỏ vào ô mật khẩu', () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>,
    )
    expect(screen.queryByText(/Mật khẩu chung/)).toBeNull()
    expect(screen.queryByText(DEMO_PASSWORD)).toBeNull()

    const password = screen.getByLabelText('Mật khẩu') as HTMLInputElement
    fireEvent.change(password, { target: { value: 'cũ' } })
    fireEvent.click(screen.getByText(/bsduyet2 ·/))

    expect((screen.getByLabelText('Tên đăng nhập') as HTMLInputElement).value).toBe('bsduyet2')
    expect(password.value).toBe('')
    expect(document.activeElement).toBe(password)
  })
})
