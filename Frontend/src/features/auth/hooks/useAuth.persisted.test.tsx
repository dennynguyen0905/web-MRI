import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import { getAccessToken, setAccessToken } from '@/shared/api/session'
import { login } from '../api/authApi'
import { RequireAuth } from '../components/RequireAuth'
import { AuthProvider } from './useAuth'

/*
 * Chế độ giữ phiên qua lần tải trang (`VITE_PERSIST_SESSION`): trong test mặc định tắt, nên giả lập
 * `sessionIsPersisted = true` để kiểm nhánh khôi phục phiên bằng `GET /auth/me`.
 */
vi.mock('@/shared/api/session', async importOriginal => {
  const orig = await importOriginal<typeof import('@/shared/api/session')>()
  return { ...orig, sessionIsPersisted: true }
})

function renderGuarded() {
  return render(
    <MemoryRouter initialEntries={['/worklist']}>
      <AuthProvider>
        <Routes>
          <Route path="/worklist" element={<RequireAuth><div>đã khôi phục phiên</div></RequireAuth>} />
          <Route path="/login" element={<div>màn đăng nhập</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('AuthProvider khi phiên được giữ qua lần tải trang', () => {
  beforeEach(() => { resetMockState(); setAccessToken(null) })
  afterEach(() => cleanup())

  it('đang kiểm tra phiên thì RequireAuth hiện thông báo chờ, phiên còn hiệu lực thì vào thẳng trang', async () => {
    const res = await login('ktv', DEMO_PASSWORD)
    setAccessToken(res.accessToken)
    renderGuarded()
    expect(screen.getByText('Đang kiểm tra phiên đăng nhập…')).toBeTruthy()
    expect(await screen.findByText('đã khôi phục phiên', {}, { timeout: 3000 })).toBeTruthy()
  })

  it('phiên cũ hết hạn (/auth/me lỗi) thì xóa token và về màn đăng nhập', async () => {
    setAccessToken('token-cu')
    renderGuarded()
    expect(await screen.findByText('màn đăng nhập', {}, { timeout: 3000 })).toBeTruthy()
    expect(getAccessToken()).toBeNull()
  })
})
