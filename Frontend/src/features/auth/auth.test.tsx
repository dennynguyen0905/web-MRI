import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '@/shared/api/client'
import { ApiError } from '@/shared/api/http'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import { getAccessToken, notifyUnauthenticated, setAccessToken } from '@/shared/api/session'
import { renderWithProviders } from '@/test/renderWithProviders'
import * as authApi from './api/authApi'
import { RequireAdmin } from './components/RequireAdmin'
import { RequireAuth } from './components/RequireAuth'
import { AuthProvider, useAuth, useCurrentUser } from './hooks/useAuth'
import { LoginPage } from './pages/LoginPage'

/** Hiển thị đường dẫn hiện tại + state của router để kiểm điều hướng. */
function WhereAmI() {
  const loc = useLocation()
  const from = (loc.state as { from?: string } | null)?.from ?? ''
  return <div data-testid="where">{loc.pathname}|{from}</div>
}

/** Bảng điều khiển nhỏ để gọi các hàm của AuthContext trong test. */
function AuthProbe() {
  const { user, signOut, forbiddenMessage, reportForbidden, clearForbidden } = useAuth()
  return (
    <div>
      <div data-testid="user">{user?.username ?? 'none'}</div>
      <div data-testid="forbidden">{forbiddenMessage ?? ''}</div>
      <button onClick={() => reportForbidden('Không đủ quyền thử')}>report</button>
      <button onClick={() => clearForbidden()}>clear</button>
      <button onClick={() => void signOut()}>logout</button>
    </div>
  )
}

function renderAt(path: string, routes: React.ReactNode, state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state }]}>
      <AuthProvider>
        <Routes>{routes}</Routes>
      </AuthProvider>
    </MemoryRouter>,
  )
}

const fillAndSubmit = (username: string, password = DEMO_PASSWORD) => {
  fireEvent.change(screen.getByLabelText('Tên đăng nhập'), { target: { value: username } })
  fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: /^đăng nhập$/i }))
}

describe('authApi', () => {
  beforeEach(() => { resetMockState(); setAccessToken(null) })

  it('login trả token + người dùng đã đổi sang kiểu miền, /auth/me trả đúng người vừa đăng nhập', async () => {
    const res = await authApi.login('bscdha', DEMO_PASSWORD)
    expect(res.accessToken).toBeTruthy()
    expect(res.expiresIn).toBeGreaterThan(0)
    expect(res.user.username).toBe('bscdha')
    expect(res.user.roles).toEqual(['RADIOLOGIST'])
    const me = await authApi.fetchCurrentUser()
    expect(me.fullName).toBe('BS. CĐHA (demo)')
    await authApi.logout()
    await expect(authApi.fetchCurrentUser()).rejects.toBeInstanceOf(ApiError)
  })
})

describe('AuthProvider / useAuth', () => {
  beforeEach(() => { resetMockState(); setAccessToken(null) })
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  it('useAuth ngoài AuthProvider thì ném lỗi rõ ràng', () => {
    const Bad = () => { useAuth(); return null }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Bad />)).toThrow('useAuth phải nằm trong <AuthProvider>')
  })

  it('useCurrentUser khi chưa đăng nhập thì ném lỗi', () => {
    const Bad = () => { useCurrentUser(); return null }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<MemoryRouter><AuthProvider><Bad /></AuthProvider></MemoryRouter>)).toThrow(
      'useCurrentUser chỉ dùng được sau khi đã đăng nhập',
    )
  })

  it('báo/ẩn thông báo 403 và đăng xuất dọn phiên + token', async () => {
    renderWithProviders(<AuthProbe />, { username: 'ktv' })
    expect((await screen.findByTestId('user')).textContent).toBe('ktv')
    expect(getAccessToken()).toBeTruthy()

    fireEvent.click(screen.getByText('report'))
    expect(screen.getByTestId('forbidden').textContent).toBe('Không đủ quyền thử')
    fireEvent.click(screen.getByText('clear'))
    expect(screen.getByTestId('forbidden').textContent).toBe('')

    fireEvent.click(screen.getByText('report'))
    fireEvent.click(screen.getByText('logout'))
    // AutoLogin của helper ẩn `ui` khi user = null.
    await waitFor(() => expect(screen.queryByTestId('user')).toBeNull())
    expect(getAccessToken()).toBeNull()
  })

  it('đăng xuất vẫn dọn phiên phía client khi máy chủ trả lỗi API', async () => {
    renderWithProviders(<AuthProbe />, { username: 'ktv' })
    await screen.findByTestId('user')
    const spy = vi.spyOn(api, 'request').mockRejectedValueOnce(new ApiError(500, 'X', 'hỏng'))
    fireEvent.click(screen.getByText('logout'))
    await waitFor(() => expect(screen.queryByTestId('user')).toBeNull())
    expect(spy).toHaveBeenCalled()
    expect(getAccessToken()).toBeNull()
  })

  it('401 từ một request bất kỳ thì dọn người dùng', async () => {
    renderWithProviders(<AuthProbe />, { username: 'bsduyet' })
    await screen.findByTestId('user')
    notifyUnauthenticated()
    await waitFor(() => expect(screen.queryByTestId('user')).toBeNull())
    expect(getAccessToken()).toBeNull()
  })
})

describe('RequireAuth / RequireAdmin', () => {
  beforeEach(() => { resetMockState(); setAccessToken(null) })
  afterEach(() => cleanup())

  it('chưa đăng nhập thì RequireAuth chuyển về /login và nhớ đường dẫn đang muốn vào', async () => {
    renderAt('/worklist', (
      <>
        <Route path="/worklist" element={<RequireAuth><div>trang bí mật</div></RequireAuth>} />
        <Route path="/login" element={<WhereAmI />} />
      </>
    ))
    expect((await screen.findByTestId('where')).textContent).toBe('/login|/worklist')
    expect(screen.queryByText('trang bí mật')).toBeNull()
  })

  it('đã đăng nhập thì RequireAuth hiển thị nội dung', async () => {
    renderWithProviders(<RequireAuth><div>trang bí mật</div></RequireAuth>, { username: 'ktv' })
    expect(await screen.findByText('trang bí mật')).toBeTruthy()
  })

  it('RequireAdmin cho ADMIN vào', async () => {
    renderWithProviders(<RequireAdmin><div>vùng quản trị</div></RequireAdmin>, { username: 'admin' })
    expect(await screen.findByText('vùng quản trị')).toBeTruthy()
  })

  it('RequireAdmin đẩy tài khoản không phải ADMIN về /worklist', async () => {
    renderWithProviders(<RequireAdmin><div>vùng quản trị</div></RequireAdmin>, {
      username: 'bscdha', route: '/admin', path: '/admin',
    })
    expect(await screen.findByTestId('navigated-away')).toBeTruthy()
    expect(screen.queryByText('vùng quản trị')).toBeNull()
  })
})

describe('LoginPage', () => {
  beforeEach(() => { resetMockState(); setAccessToken(null) })
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  const routes = (
    <>
      <Route path="/login" element={<LoginPage />} />
      <Route path="*" element={<WhereAmI />} />
    </>
  )

  it('hiển thị đủ 7 tài khoản demo, bấm một tài khoản thì điền sẵn tên + mật khẩu demo', () => {
    renderAt('/login', routes)
    const demo = screen.getByText('Tài khoản demo').parentElement!
    const buttons = demo.querySelectorAll('button')
    expect(buttons.length).toBe(7)
    expect(screen.getByText(/Đang chạy mock server/)).toBeTruthy()

    fireEvent.click(screen.getByText(/bsduyet2 ·/))
    expect((screen.getByLabelText('Tên đăng nhập') as HTMLInputElement).value).toBe('bsduyet2')
    expect((screen.getByLabelText('Mật khẩu') as HTMLInputElement).value).toBe(DEMO_PASSWORD)
  })

  it('bấm tài khoản demo thì xóa thông báo lỗi cũ', async () => {
    renderAt('/login', routes)
    fillAndSubmit('ktv', 'sai')
    expect(await screen.findByText('Tên đăng nhập hoặc mật khẩu không đúng.', {}, { timeout: 3000 })).toBeTruthy()
    fireEvent.click(screen.getByText(/^ktv ·/))
    expect(screen.queryByText('Tên đăng nhập hoặc mật khẩu không đúng.')).toBeNull()
  })

  it('đăng nhập xong quay lại đúng trang đã muốn vào trước đó', async () => {
    renderAt('/login', routes, { from: '/worklist?tab=DONE' })
    fillAndSubmit('ktv')
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/worklist|'), { timeout: 3000 })
  })

  it('người không phải ADMIN muốn vào /admin thì sau đăng nhập về /worklist', async () => {
    renderAt('/login', routes, { from: '/admin/users' })
    fillAndSubmit('bslamsang')
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/worklist|'), { timeout: 3000 })
  })

  it('ADMIN muốn vào /admin/users thì sau đăng nhập vào đúng /admin/users', async () => {
    renderAt('/login', routes, { from: '/admin/users' })
    fillAndSubmit('admin')
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/admin/users|'), { timeout: 3000 })
  })

  it('lỗi không phải ApiError (mất mạng) thì báo không gọi được máy chủ, nút bật lại', async () => {
    vi.spyOn(api, 'request').mockRejectedValueOnce(new TypeError('Failed to fetch'))
    renderAt('/login', routes)
    fillAndSubmit('ktv')
    expect(await screen.findByText(/Không gọi được máy chủ/)).toBeTruthy()
    const btn = screen.getByRole('button', { name: /^đăng nhập$/i }) as HTMLButtonElement
    expect(btn.disabled).toBe(false)
  })

  it('trong lúc chờ máy chủ thì nút hiện "Đang đăng nhập…" và bị khóa', async () => {
    renderAt('/login', routes)
    fillAndSubmit('ktv')
    const busy = screen.getByRole('button', { name: 'Đang đăng nhập…' }) as HTMLButtonElement
    expect(busy.disabled).toBe(true)
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/worklist|'), { timeout: 3000 })
  })

  it('đã đăng nhập mà mở lại /login thì tự chuyển về cổng làm việc theo vai trò', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<WhereAmI />} />
      </Routes>,
      { username: 'admin', route: '/login' },
    )
    await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/admin|'), { timeout: 3000 })
  })

  it('ô ghi nhớ đăng nhập bật sẵn và bỏ tick được', () => {
    renderAt('/login', routes)
    const box = screen.getByText('Ghi nhớ đăng nhập').closest('label')!.querySelector('input')!
    expect(box.checked).toBe(true)
    fireEvent.click(box)
    expect(box.checked).toBe(false)
  })
})
