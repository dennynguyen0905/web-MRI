import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, Warning, X } from '@/shared/ui/Icon'
import { cx } from '@/shared/ui/controls'

/**
 * Thông báo nổi ở **góc trên bên phải** màn hình.
 *
 * Vì sao cần: trước đây hộp thoại "THÊM CA CHỤP" báo thiếu trường bằng một dòng chữ 11px màu
 * `ink-4` nằm nép ở chân hộp thoại ("Còn thiếu: …") rồi **khóa luôn nút "Tạo mới"**. Người dùng
 * bấm không được mà không hiểu vì sao, còn dòng chữ thì quá mờ để nhận ra. Nay nút luôn bấm
 * được, và khi thiếu dữ liệu thì lý do hiện ra ở đây — to, có màu, không thể bỏ sót.
 *
 * Tự viết, không dùng thư viện ngoài (AGENTS.md mục 4 — Frontend).
 */

export type ToastTone = 'error' | 'warning' | 'success' | 'info'

export interface ToastInput {
  tone?: ToastTone
  title: string
  /** Các dòng chi tiết, ví dụ danh sách trường còn thiếu. */
  lines?: string[]
  /** Thời gian tự tắt (ms). `0` = không tự tắt. */
  duration?: number
}

interface ToastItem extends Required<Omit<ToastInput, 'lines'>> {
  id: number
  lines: string[]
}

export interface ToastApi {
  show: (t: ToastInput) => void
  error: (title: string, lines?: string[]) => void
  warning: (title: string, lines?: string[]) => void
  success: (title: string, lines?: string[]) => void
  info: (title: string, lines?: string[]) => void
  dismiss: (id: number) => void
}

const ToastContext = createContext<ToastApi | null>(null)

/** Mặc định: lỗi để lâu hơn vì người dùng cần đọc danh sách trường thiếu. */
const DEFAULT_DURATION: Record<ToastTone, number> = {
  error: 8000,
  warning: 7000,
  success: 4000,
  info: 5000,
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0)
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const dismiss = useCallback((id: number) => {
    const t = timers.current.get(id)
    if (t) { clearTimeout(t); timers.current.delete(id) }
    setItems(list => list.filter(i => i.id !== id))
  }, [])

  const show = useCallback((input: ToastInput) => {
    const tone = input.tone ?? 'info'
    const id = ++seq.current
    const duration = input.duration ?? DEFAULT_DURATION[tone]
    setItems(list => [...list, { id, tone, title: input.title, lines: input.lines ?? [], duration }])
    if (duration > 0) {
      timers.current.set(id, setTimeout(() => dismiss(id), duration))
    }
  }, [dismiss])

  // Dọn hẹn giờ khi provider bị gỡ, tránh setState trên component đã unmount.
  useEffect(() => {
    const map = timers.current
    return () => { map.forEach(clearTimeout); map.clear() }
  }, [])

  const api = useMemo<ToastApi>(() => ({
    show,
    dismiss,
    error: (title, lines) => show({ tone: 'error', title, lines }),
    warning: (title, lines) => show({ tone: 'warning', title, lines }),
    success: (title, lines) => show({ tone: 'success', title, lines }),
    info: (title, lines) => show({ tone: 'info', title, lines }),
  }), [show, dismiss])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastViewport items={items} onDismiss={dismiss} />
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast phải nằm trong <ToastProvider>.')
  return ctx
}

/* ------------------------------------------------------------------ Giao diện */

/** `z-[60]` để nổi trên hộp thoại (`Modal` dùng `z-50`). */
function ToastViewport({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: number) => void }) {
  if (items.length === 0) return null
  return (
    <div
      data-testid="toast-viewport"
      className="pointer-events-none fixed right-3 top-3 z-[60] flex w-[min(380px,calc(100vw-1.5rem))] flex-col gap-2 desktop:right-4 desktop:top-4"
    >
      {items.map(t => <ToastCard key={t.id} item={t} onDismiss={onDismiss} />)}
    </div>
  )
}

const TONE: Record<ToastTone, { box: string; icon: string; title: string; label: string }> = {
  error: {
    box: 'border-[#f5c2c2] bg-[#fdf2f2]',
    icon: 'text-[#c81e1e]',
    title: 'text-[#9b1c1c]',
    label: 'Lỗi',
  },
  warning: {
    box: 'border-[#f6e0b5] bg-[#fdf9ef]',
    icon: 'text-[#b45309]',
    title: 'text-[#92400e]',
    label: 'Cảnh báo',
  },
  success: {
    box: 'border-[#b7e4cd] bg-[#f3faf7]',
    icon: 'text-[#057a55]',
    title: 'text-[#03543f]',
    label: 'Thành công',
  },
  info: {
    box: 'border-brand-200 bg-brand-50',
    icon: 'text-brand-700',
    title: 'text-brand-800',
    label: 'Thông báo',
  },
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const tone = TONE[item.tone]
  const isAlert = item.tone === 'error' || item.tone === 'warning'
  return (
    <div
      data-testid="toast"
      data-tone={item.tone}
      role={isAlert ? 'alert' : 'status'}
      className={cx(
        'pointer-events-auto flex items-start gap-2 rounded-lg border px-3 py-2.5',
        'shadow-[0_10px_30px_rgba(16,24,40,.18)]',
        tone.box,
      )}
    >
      <span className={cx('mt-px shrink-0', tone.icon)} aria-hidden="true">
        {item.tone === 'success' ? <Check size={15} /> : <Warning size={15} />}
      </span>
      <div className="min-w-0 flex-1">
        <span className="sr-only">{tone.label}: </span>
        <div className={cx('text-[12.5px] font-semibold leading-snug', tone.title)}>{item.title}</div>
        {item.lines.length > 0 && (
          <ul className="mt-1 space-y-0.5">
            {item.lines.map((line, i) => (
              <li key={i} className="text-[11.5px] leading-snug text-ink-2">• {line}</li>
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Đóng thông báo"
        title="Đóng thông báo"
        className="focus-ring -mr-1 -mt-0.5 shrink-0 rounded p-1 text-ink-4 transition-colors hover:bg-white/70 hover:text-ink"
      >
        <X size={13} />
      </button>
    </div>
  )
}
