/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `live` (mặc định) hoặc `mock`; riêng Vitest luôn dùng mock. */
  readonly VITE_API_MODE?: string
  /** Mặc định `/api/v1`, cùng origin — xem `shared/api/client.ts`. */
  readonly VITE_API_BASE_URL?: string
  /** Mặc định access token được giữ trong `sessionStorage` (sống qua lần tải lại trang); đặt `false` để chỉ giữ trong bộ nhớ (nợ kỹ thuật, xem `shared/api/session.ts`). */
  readonly VITE_PERSIST_SESSION?: string
  /** Base URL dự phòng của trình xem ảnh (mặc định `http://127.0.0.1:8899`); chạy `live` thì link mở ảnh (IN-23) do backend trả về. */
  readonly VITE_OHIF_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
