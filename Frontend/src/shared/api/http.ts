/**
 * Lớp HTTP dùng chung. Component **không** gọi thẳng fetch/Axios — chỉ đi qua các hàm
 * trong `features/<ten>/api` rồi tới hook (`doc/15` mục 7).
 *
 * Hiện cài bằng `fetch` để không thêm dependency khi nhóm chưa chốt Axios hay
 * fetch/TanStack Query (README 8.2–8.3, câu hỏi còn mở). Muốn đổi sang Axios thì viết một
 * `HttpClient` khác trong file này và đổi `createHttpClient`, phần còn lại không phải sửa.
 */

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type QueryValue = string | number | boolean | null | undefined | (string | number)[]

export interface HttpRequest {
  method: HttpMethod
  path: string
  query?: Record<string, QueryValue>
  body?: unknown
  signal?: AbortSignal
}

/**
 * Yêu cầu tải file lên (`multipart/form-data`). Dùng cho đúng một việc: đẩy file DICOM qua RIS
 * vào PACS (R-02 — RIS **không giữ** file, chỉ chuyển tiếp).
 *
 * `Content-Type` **không** được tự đặt: trình duyệt phải tự sinh kèm `boundary`.
 */
export interface HttpUploadRequest {
  method: 'POST' | 'PUT'
  path: string
  query?: Record<string, QueryValue>
  form: FormData
  signal?: AbortSignal
  /** Tiến độ gửi lên, `0`…`1`; gọi nhiều lần trong lúc gửi. */
  onProgress?: (ratio: number) => void
}

export interface HttpClient {
  request<T>(req: HttpRequest): Promise<T>
  /** Dùng cho endpoint trả file (PDF phiếu in). */
  requestBlob(req: HttpRequest): Promise<{ blob: Blob; filename: string }>
  /** Dùng cho endpoint nhận file (tải ảnh DICOM lên PACS). */
  requestUpload<T>(req: HttpUploadRequest): Promise<T>
}

/** Lỗi đã chuẩn hóa theo schema `Error` của openapi. */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: { field?: string; issue?: string }[]

  constructor(status: number, code: string, message: string, details: { field?: string; issue?: string }[] = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }

  /** 401: chưa đăng nhập hoặc token hết hạn → quay về trang login (`doc/06` mục 8). */
  get isUnauthenticated() {
    return this.status === 401
  }

  /** 403: sai quyền → báo không đủ quyền, **không** đăng xuất (`doc/06` mục 8). */
  get isForbidden() {
    return this.status === 403
  }
}

export interface HttpClientOptions {
  baseUrl: string
  /** Lấy access token hiện tại; trả `null` khi chưa đăng nhập. */
  getAccessToken: () => string | null
  /** Gọi khi gặp 401, để tầng auth dọn phiên và chuyển về trang login. */
  onUnauthenticated?: () => void
}

export function buildQueryString(query: Record<string, QueryValue> | undefined): string {
  if (!query) return ''
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value == null || value === '') continue
    // openapi dùng style=form, explode=true: mảng lặp lại tên tham số.
    if (Array.isArray(value)) {
      for (const v of value) params.append(key, String(v))
    } else {
      params.append(key, String(value))
    }
  }
  const s = params.toString()
  return s ? `?${s}` : ''
}

function filenameFrom(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback
  const star = /filename\*=UTF-8''([^;]+)/i.exec(disposition)
  if (star) return decodeURIComponent(star[1])
  const plain = /filename="?([^";]+)"?/i.exec(disposition)
  return plain ? plain[1] : fallback
}

/**
 * Dựng `ApiError` từ thân phản hồi lỗi theo schema `Error` của openapi. Dùng chung cho `fetch`
 * và `XMLHttpRequest` (đường tải file) để hai đường cho ra cùng một loại lỗi.
 */
function apiErrorFrom(status: number, statusText: string, rawBody: string): ApiError {
  let code = `HTTP_${status}`
  let message = statusText || 'Yêu cầu không thành công'
  let details: { field?: string; issue?: string }[] = []
  try {
    const body = JSON.parse(rawBody)
    if (body && typeof body === 'object') {
      code = body.code ?? code
      message = body.message ?? message
      details = Array.isArray(body.details) ? body.details : []
    }
  } catch {
    // Phản hồi không phải JSON (ví dụ nginx trả HTML 413) — giữ nguyên thông điệp mặc định.
  }
  return new ApiError(status, code, message, details)
}

export function createHttpClient(options: HttpClientOptions): HttpClient {
  const { baseUrl, getAccessToken, onUnauthenticated } = options

  async function send(req: HttpRequest, accept: string): Promise<Response> {
    const token = getAccessToken()
    const headers: Record<string, string> = { Accept: accept }
    if (token) headers.Authorization = `Bearer ${token}`
    if (req.body !== undefined) headers['Content-Type'] = 'application/json'

    let res: Response
    try {
      res = await fetch(`${baseUrl}${req.path}${buildQueryString(req.query)}`, {
        method: req.method,
        headers,
        body: req.body === undefined ? undefined : JSON.stringify(req.body),
        signal: req.signal,
        credentials: 'include', // để refresh token dạng cookie HttpOnly đi kèm khi backend làm xong
      })
    } catch (err) {
      // Bên gọi tự hủy (AbortController) → giữ nguyên AbortError để bên gọi nhận ra và bỏ qua.
      if (req.signal?.aborted) throw err
      // `fetch` chỉ ném khi không tới được máy chủ (mất mạng, CORS, DNS…): chuẩn hóa giống đường
      // XHR tải ảnh, thay vì để lộ "Failed to fetch" tiếng Anh ra giao diện.
      throw new ApiError(0, 'NETWORK_ERROR', 'Không gọi được máy chủ.')
    }

    if (res.ok) return res

    if (res.status === 401) onUnauthenticated?.()

    throw apiErrorFrom(res.status, res.statusText, await res.text().catch(() => ''))
  }

  return {
    async request<T>(req: HttpRequest): Promise<T> {
      const res = await send(req, 'application/json')
      if (res.status === 204) return undefined as T
      return (await res.json()) as T
    },

    async requestBlob(req: HttpRequest) {
      const res = await send(req, 'application/pdf, application/octet-stream')
      return {
        blob: await res.blob(),
        filename: filenameFrom(res.headers.get('Content-Disposition'), 'tai-ve.pdf'),
      }
    },

    /*
     * Dùng `XMLHttpRequest` chứ không phải `fetch`: một chuỗi MRI nặng hàng trăm MB, cần
     * `upload.onprogress` để hiện thanh tiến độ. `fetch` vẫn chưa có tiến độ gửi lên ở mọi trình
     * duyệt (ReadableStream request body cần HTTP/2 và chưa phổ cập).
     */
    requestUpload<T>(req: HttpUploadRequest): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open(req.method, `${baseUrl}${req.path}${buildQueryString(req.query)}`, true)
        xhr.withCredentials = true
        xhr.setRequestHeader('Accept', 'application/json')
        const token = getAccessToken()
        if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
        // KHÔNG đặt Content-Type: trình duyệt tự thêm boundary của multipart.

        const onAbort = () => xhr.abort()
        req.signal?.addEventListener('abort', onAbort)
        const cleanup = () => req.signal?.removeEventListener('abort', onAbort)

        xhr.upload.onprogress = e => {
          if (e.lengthComputable && e.total > 0) req.onProgress?.(e.loaded / e.total)
        }

        xhr.onload = () => {
          cleanup()
          if (xhr.status >= 200 && xhr.status < 300) {
            req.onProgress?.(1)
            if (xhr.status === 204 || xhr.responseText === '') return resolve(undefined as T)
            try {
              resolve(JSON.parse(xhr.responseText) as T)
            } catch {
              reject(new ApiError(xhr.status, 'BAD_RESPONSE', 'Máy chủ trả về dữ liệu không đọc được.'))
            }
            return
          }
          if (xhr.status === 401) onUnauthenticated?.()
          reject(apiErrorFrom(xhr.status, xhr.statusText, xhr.responseText ?? ''))
        }

        xhr.onerror = () => {
          cleanup()
          reject(new ApiError(0, 'NETWORK_ERROR', 'Không gọi được máy chủ khi tải ảnh lên.'))
        }

        xhr.onabort = () => {
          cleanup()
          reject(new ApiError(0, 'UPLOAD_ABORTED', 'Đã hủy tải ảnh lên.'))
        }

        xhr.ontimeout = () => {
          cleanup()
          reject(new ApiError(0, 'UPLOAD_TIMEOUT', 'Tải ảnh lên quá lâu và bị ngắt.'))
        }

        xhr.send(req.form)
      })
    },
  }
}
