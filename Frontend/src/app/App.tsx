import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { RequireAuth } from '@/features/auth/components/RequireAuth'
import { AuthProvider } from '@/features/auth/hooks/useAuth'
import { LoginPage } from '@/features/auth/pages/LoginPage'
import { ConflictsPage } from '@/features/conflicts/pages/ConflictsPage'
import { WorklistPage } from '@/features/worklist/pages/WorklistPage'
import { ToastProvider } from '@/shared/ui/Toast'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/worklist"
              element={<RequireAuth><WorklistPage /></RequireAuth>}
            />
            {/* Danh sách lệch dữ liệu HIS ↔ RIS (`conflict.resolve`) — màn tự kiểm quyền bên trong,
                không chặn ở route: vai trò khác vẫn vào được URL nhưng chỉ thấy thông báo thiếu quyền,
                và backend trả 403 cho mọi lời gọi (`doc/06` mục 1). */}
            <Route
              path="/conflicts"
              element={<RequireAuth><ConflictsPage /></RequireAuth>}
            />
            <Route path="/" element={<Navigate to="/worklist" replace />} />
            <Route path="*" element={<Navigate to="/worklist" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
