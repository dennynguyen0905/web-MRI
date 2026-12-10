import { createHttpClient, type HttpClient } from './http'
import { createMockClient } from './mock/mockClient'
import { getAccessToken, notifyUnauthenticated } from './session'

/**
 * Base URL là đường dẫn tương đối cùng origin (`doc/14` mục 3.2): nginx của `ris-frontend`
 * proxy `/api/` sang backend nên không cần cấu hình CORS. Khi `npm run dev`, proxy trong
 * `vite.config.ts` thay vai trò nginx.
 */
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

/**
 * Mặc định chạy `live` nối trực tiếp Backend + MySQL thật khi chạy dev/production để mọi dữ liệu
 * (nạp ảnh chụp, chuyển trạng thái, quản trị) được lưu bền vững vào database.
 * Riêng môi trường kiểm thử đơn vị (`vitest`, `MODE === 'test'`) hoặc khi đặt tường minh
 * `VITE_API_MODE=mock` thì dùng mock server trong trình duyệt.
 */
const isTestEnv = import.meta.env.MODE === 'test'
export const API_MODE: 'mock' | 'live' =
  isTestEnv ? 'mock' : (import.meta.env.VITE_API_MODE === 'mock' ? 'mock' : 'live')

export const isMockMode = API_MODE === 'mock'

export const api: HttpClient = isMockMode
  ? createMockClient()
  : createHttpClient({
    baseUrl: API_BASE_URL,
    getAccessToken,
    onUnauthenticated: notifyUnauthenticated,
  })
