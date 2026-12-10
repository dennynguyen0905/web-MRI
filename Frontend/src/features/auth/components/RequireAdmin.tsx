import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { isAdminUser } from '@/shared/lib/auth'
import { useAuth } from '../hooks/useAuth'

/**
 * Chặn tài khoản không có vai trò ADMIN truy cập vùng `/admin`.
 * Đây chỉ là lớp điều hướng giao diện — mọi API `/admin/**` và `/audit-logs` đều khóa ở Backend.
 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  if (!isAdminUser(user)) {
    return <Navigate to="/worklist" replace />
  }
  return <>{children}</>
}
