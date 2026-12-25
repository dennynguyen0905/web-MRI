/* eslint-disable react-refresh/only-export-components -- file chỉ dùng trong test, không qua fast refresh */
/*
 * Hàm dựng giao diện dùng chung cho test component/trang (jsdom + mock server trong trình duyệt).
 *
 * - `renderWithProviders(ui, { username })`: bọc `ui` trong Router + Toast + Auth, đăng nhập sẵn bằng
 *   tài khoản seed (mật khẩu demo) rồi mới hiển thị `ui`. Dùng cho modal, panel, trang lẻ.
 * - `renderApp(path)`: dựng nguyên `<App />` (BrowserRouter thật) ở `path` — dùng khi muốn đi qua
 *   màn đăng nhập và định tuyến theo vai trò.
 *
 * Mỗi test nên gọi `resetMockState()` trong `beforeEach` để dữ liệu seed không bị test trước làm bẩn.
 * Thư mục `src/test/` bị loại khỏi số đo độ phủ (vitest.config.ts).
 */
import { render, screen, type RenderResult } from '@testing-library/react'
import { useEffect, type ReactElement, type ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import App from '@/app/App'
import { AuthProvider, useAuth } from '@/features/auth/hooks/useAuth'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import { setAccessToken } from '@/shared/api/session'
import { ToastProvider } from '@/shared/ui/Toast'

/** Tài khoản có sẵn trong seed mock (V7/V8). */
export type SeedUsername = 'admin' | 'bslamsang' | 'ktv' | 'bscdha' | 'bscdha2' | 'bsduyet' | 'bsduyet2'

function AutoLogin({ username, children }: { username: SeedUsername; children: ReactNode }) {
  const { user, signIn } = useAuth()
  useEffect(() => {
    void signIn(username, DEMO_PASSWORD)
  }, [signIn, username])
  return user ? <>{children}</> : null
}

export interface ProviderOptions {
  /** Đăng nhập trước bằng tài khoản seed này. Bỏ trống: không đăng nhập. */
  username?: SeedUsername
  /** Đường dẫn ban đầu của MemoryRouter (mặc định `/`). */
  route?: string
  /** Mẫu đường dẫn gắn `ui` (mặc định `*`) — đặt khi `ui` đọc `useParams`/`useSearchParams`. */
  path?: string
}

export function renderWithProviders(ui: ReactElement, opts: ProviderOptions = {}): RenderResult {
  const { username, route = '/', path = '*' } = opts
  const content = username ? <AutoLogin username={username}>{ui}</AutoLogin> : ui
  return render(
    <MemoryRouter initialEntries={[route]}>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path={path} element={content} />
            {path !== '*' && <Route path="*" element={<div data-testid="navigated-away" />} />}
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  )
}

/** Dựng nguyên ứng dụng ở `path` (mặc định `/login`). */
export function renderApp(path = '/login'): RenderResult {
  setAccessToken(null)
  window.history.pushState({}, '', path)
  return render(<App />)
}

/** Chờ tới khi `ui` đã hiển thị sau bước tự đăng nhập. */
export async function waitForLoggedIn(text: string | RegExp): Promise<HTMLElement> {
  return screen.findByText(text, {}, { timeout: 3000 })
}
