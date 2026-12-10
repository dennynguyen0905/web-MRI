import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AdminPage } from '@/features/admin/pages/AdminPage'
import { RequireAdmin } from '@/features/auth/components/RequireAdmin'
import { RequireAuth } from '@/features/auth/components/RequireAuth'
import { AuthProvider, useAuth } from '@/features/auth/hooks/useAuth'
import { LoginPage } from '@/features/auth/pages/LoginPage'
import { ConflictsPage } from '@/features/conflicts/pages/ConflictsPage'
import { WorklistPage } from '@/features/worklist/pages/WorklistPage'
import { defaultRouteForUser } from '@/shared/lib/auth'
import { ToastProvider } from '@/shared/ui/Toast'

function HomeRedirect() {
  const { user, initializing } = useAuth()
  if (initializing) {
    return (
      <div className="flex h-full items-center justify-center text-[12px] text-ink-4">
        Đang kiểm tra phiên đăng nhập…
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to={defaultRouteForUser(user)} replace />
}

/** Gốc ứng dụng: định tuyến theo vai trò (/admin cho Quản trị hệ thống, /worklist cho lâm sàng). */
export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/admin"
              element={(
                <RequireAuth>
                  <RequireAdmin>
                    <AdminPage />
                  </RequireAdmin>
                </RequireAuth>
              )}
            />
            <Route path="/worklist" element={<RequireAuth><WorklistPage /></RequireAuth>} />
            {/* Danh sách lệch dữ liệu HIS ↔ RIS (`conflict.resolve`) — màn tự kiểm quyền bên trong,
                không chặn ở route: vai trò khác vẫn vào được URL nhưng chỉ thấy thông báo thiếu quyền,
                và backend trả 403 cho mọi lời gọi (`doc/06` mục 1). */}
            <Route
              path="/conflicts"
              element={<RequireAuth><ConflictsPage /></RequireAuth>}
            />
            <Route path="/" element={<HomeRedirect />} />
            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

export default App

