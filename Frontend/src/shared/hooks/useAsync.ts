import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/http'

export interface AsyncState<T> {
  data: T | null
  loading: boolean
  error: ApiError | null
}

/** Mốc của lần tải đang hiển thị: `deps` + `enabled` + số lần `reload` + `reloadKey` của nơi gọi. */
interface Seen {
  deps: unknown[]
  enabled: boolean
  nonce: number
  reloadKey: number
}

function sameDeps(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
}

/**
 * Chuẩn hóa lỗi về `ApiError`. Lỗi mạng đã được `http.ts` đổi sang `ApiError('NETWORK_ERROR')`, nên
 * thứ gì không phải `ApiError` tới được đây là lỗi lập trình phía trình duyệt (ví dụ mapper DTO
 * hỏng) — ghi ra console để còn debug, không báo nhầm thành "không gọi được máy chủ".
 */
function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err
  console.error('[useAsync] lỗi không phải ApiError:', err)
  return new ApiError(0, 'CLIENT_ERROR', 'Có lỗi khi xử lý dữ liệu trên trình duyệt.')
}

/**
 * Hook gọi API dùng chung. Nhóm chưa chốt TanStack Query (README 8.2–8.3) nên tạm dùng
 * hook tự viết — đủ cho worklist và các màn hiện có. Nếu sau này đưa TanStack Query vào,
 * chỉ các hook trong `features/<ten>/hooks` phải sửa, component không đụng tới.
 *
 * **Ràng buộc `deps`:** chỉ truyền giá trị nguyên thủy (số, chuỗi, boolean, null) hoặc giá trị đã
 * ổn định qua các lần render. `deps` được so sánh bằng `Object.is` như `useEffect`; một object hay
 * mảng tạo mới mỗi lần render (ví dụ `[filters]` với `filters = { ... }` dựng ngay trong component)
 * sẽ làm effect chạy lại sau mỗi render → gọi API liên tục. Cần phụ thuộc vào object thì truyền
 * khóa nguyên thủy đại diện (ví dụ `JSON.stringify(filters)`, xem `useWorklist`).
 *
 * **Không trả dữ liệu cũ khi `deps` đổi:** ngay trong lần render `deps` (hoặc `enabled`) đổi, `data`
 * về `null` và `loading = true` — không bao giờ hiện kết quả của ca/bệnh nhân trước dưới ca mới.
 * Riêng `reload()` và `reloadKey` (cùng `deps`) giữ nguyên `data` đang hiện trong lúc tải lại.
 *
 * **Số đếm "làm mới" thì truyền qua `reloadKey`, đừng nhét vào `deps`:** nằm trong `deps` thì mỗi lần
 * làm mới danh sách `data` về `null`, ca đang chọn mất theo, hộp thoại Báo cáo bị dựng lại và chữ bác sĩ
 * đang gõ mà chưa lưu bị xóa.
 *
 * `run` không cần nằm trong `deps`: hook luôn gọi bản `run` mới nhất.
 */
export function useAsync<T>(
  run: (signal: AbortSignal) => Promise<T>,
  deps: unknown[],
  options: { enabled?: boolean; reloadKey?: number } = {},
): AsyncState<T> & { reload: () => void } {
  const enabled = options.enabled ?? true
  const reloadKey = options.reloadKey ?? 0
  const [state, setState] = useState<AsyncState<T>>({ data: null, loading: enabled, error: null })
  const [nonce, setNonce] = useState(0)

  // Phát hiện `deps`/`enabled`/lần tải lại đổi **ngay lúc render** (mẫu "điều chỉnh state khi prop đổi"
  // của React), không đợi tới effect: nếu đợi effect thì có một lần render hiện `data` của `deps`
  // cũ với `loading = false`. React bỏ kết quả render này và render lại ngay với state mới.
  const [seen, setSeen] = useState<Seen>({ deps, enabled, nonce, reloadKey })
  if (seen.enabled !== enabled || seen.nonce !== nonce || seen.reloadKey !== reloadKey || !sameDeps(seen.deps, deps)) {
    const reloadOnly = enabled && seen.enabled && sameDeps(seen.deps, deps)
    setSeen({ deps, enabled, nonce, reloadKey })
    setState(s => ({ data: reloadOnly ? s.data : null, loading: enabled, error: null }))
  }

  // Giữ bản mới nhất của `run` mà không đưa nó vào deps: `run` là closure được tạo lại mỗi lần
  // render, đưa vào deps sẽ gọi API vô hạn. Cập nhật trong effect (không gán lúc render) để
  // không vi phạm luật "không đụng ref khi đang render" của React.
  const runRef = useRef(run)
  useEffect(() => {
    runRef.current = run
  })

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    let alive = true

    runRef.current(controller.signal)
      .then(data => {
        if (alive) setState({ data, loading: false, error: null })
      })
      .catch((err: unknown) => {
        if (!alive) return
        setState({ data: null, loading: false, error: toApiError(err) })
      })

    return () => {
      alive = false
      controller.abort()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled, nonce, reloadKey])

  const reload = useCallback(() => setNonce(n => n + 1), [])
  return { ...state, reload }
}
