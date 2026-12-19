import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Warning } from '@/shared/ui/Icon'
import { Button } from '@/shared/ui/controls'

/**
 * Hộp thoại xác nhận nhỏ (tự viết, không dùng thư viện ngoài — AGENTS.md mục 4 Frontend).
 *
 * Dùng chủ yếu cho "đang sửa mà bấm thoát": đóng hộp thoại sửa bằng nút X, phím Esc hoặc bấm ra ngoài
 * mà không hỏi thì mất sạch phần vừa nhập. Nút an toàn ("Tiếp tục sửa") được focus sẵn nên bấm
 * Enter nhầm cũng không làm mất dữ liệu.
 *
 * `data-confirm-dialog` là dấu hiệu cho `Modal` biết đang có hộp xác nhận nổi lên trên nó: lúc đó
 * `Modal` bỏ qua Esc/Tab (nếu không, Esc sẽ đóng cả hộp thoại bên dưới và bẫy focus của nó sẽ giằng
 * focus khỏi hộp xác nhận). `z-[55]`: trên `Modal` (z-50), dưới Toast (z-60).
 */
export function ConfirmDialog({
  open, title, message, confirmLabel = 'Thoát', cancelLabel = 'Tiếp tục sửa', onConfirm, onCancel,
}: {
  open: boolean
  title: string
  message?: ReactNode
  /** Nút phá hủy (đóng, bỏ dữ liệu). */
  confirmLabel?: string
  /** Nút an toàn (ở lại), được focus mặc định. */
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open) return
    // Nút an toàn ("Tiếp tục sửa") là nút cuối: focus sẵn để Enter nhầm không làm mất dữ liệu.
    const buttons = panelRef.current?.querySelectorAll<HTMLElement>('button')
    buttons?.[buttons.length - 1]?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
        return
      }
      if (e.key !== 'Tab') return
      // Chỉ có hai nút: giữ Tab quay vòng trong hộp xác nhận.
      const buttons = panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])')
      if (!buttons || buttons.length === 0) return
      const first = buttons[0]
      const last = buttons[buttons.length - 1]
      const active = document.activeElement
      if (!e.shiftKey && active === last) { e.preventDefault(); first.focus() }
      else if (e.shiftKey && active === first) { e.preventDefault(); last.focus() }
      else if (!panelRef.current?.contains(active)) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null
  return (
    <div
      data-confirm-dialog
      className="fixed inset-0 z-[55] flex items-center justify-center bg-[rgba(16,24,40,.35)] p-4"
      role="presentation"
      onMouseDown={e => { if (e.target === e.currentTarget) onCancel() }}
    >
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-[min(400px,100%)] rounded-lg bg-white p-4 shadow-[0_20px_60px_rgba(16,24,40,.35)]"
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 shrink-0 text-[#b45309]" aria-hidden="true"><Warning size={16} /></span>
          <div className="min-w-0 flex-1">
            <div id={titleId} className="text-[13px] font-semibold text-ink">{title}</div>
            {message && <div className="mt-1 text-[12px] leading-relaxed text-ink-3">{message}</div>}
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="danger" onClick={onConfirm}>{confirmLabel}</Button>
          <Button onClick={onCancel}>{cancelLabel}</Button>
        </div>
      </div>
    </div>
  )
}

/**
 * Chặn đóng hộp thoại khi đang có thay đổi chưa lưu.
 *
 * Dùng: `const guard = useConfirmClose(open, dirty, onClose)`; truyền `guard.requestClose` cho
 * `Modal.onClose` và cho nút "Hủy"/"Đóng"; đặt `{guard.dialog}` cạnh `Modal`. Sau khi **lưu thành công**
 * thì gọi thẳng `onClose` (không qua `requestClose`) để không hỏi lại.
 *
 * Không có thay đổi (`dirty = false`) thì `requestClose` đóng ngay, không hiện hộp xác nhận.
 */
export function useConfirmClose(
  open: boolean,
  dirty: boolean,
  onClose: () => void,
  text?: { title?: string; message?: ReactNode; confirmLabel?: string; cancelLabel?: string },
) {
  const [asking, setAsking] = useState(false)

  // Hộp thoại bị đóng từ bên ngoài (ví dụ chuyển ca) thì bỏ câu hỏi, đừng để nó bật lại ở lần mở sau.
  // Dùng mẫu "điều chỉnh state khi prop đổi" của React (so với giá trị render trước) thay vì effect.
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (!open) setAsking(false)
  }

  const requestClose = useCallback(() => {
    if (dirty) setAsking(true)
    else onClose()
  }, [dirty, onClose])

  const cancel = useCallback(() => setAsking(false), [])
  const confirm = useCallback(() => {
    setAsking(false)
    onClose()
  }, [onClose])

  const dialog = (
    <ConfirmDialog
      open={open && asking}
      title={text?.title ?? 'Thoát mà không lưu?'}
      message={text?.message ?? 'Bạn đang sửa dở. Thoát bây giờ thì các thay đổi chưa lưu sẽ mất.'}
      confirmLabel={text?.confirmLabel}
      cancelLabel={text?.cancelLabel}
      onConfirm={confirm}
      onCancel={cancel}
    />
  )

  return { requestClose, dialog }
}
