import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useCallback, useState } from 'react'
import { flushSync } from 'react-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConfirmDialog, useConfirmClose } from './ConfirmDialog'
import { Modal } from './controls'

afterEach(cleanup)

describe('ConfirmDialog', () => {
  function setup(open = true) {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    const utils = render(
      <div>
        <button>ngoài</button>
        <ConfirmDialog open={open} title="Thoát?" message="Mất dữ liệu" onConfirm={onConfirm} onCancel={onCancel} />
      </div>,
    )
    return { onConfirm, onCancel, ...utils }
  }

  it('đóng thì không render', () => {
    setup(false)
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('role alertdialog, tiêu đề + thông điệp, nhãn mặc định, focus sẵn nút an toàn', () => {
    setup()
    const dialog = screen.getByRole('alertdialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe('Thoát?')
    expect(screen.getByText('Mất dữ liệu')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Tiếp tục sửa' }))
    expect(screen.getByRole('button', { name: 'Thoát' })).toBeTruthy()
  })

  it('không có message thì không có dòng mô tả; nhãn tùy chỉnh', () => {
    render(<ConfirmDialog open title="Xóa?" confirmLabel="Xóa" cancelLabel="Giữ" onConfirm={() => {}} onCancel={() => {}} />)
    expect(screen.getByRole('button', { name: 'Xóa' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Giữ' })).toBeTruthy()
    expect(screen.getByRole('alertdialog').querySelectorAll('.text-ink-3')).toHaveLength(0)
  })

  it('bấm nút gọi đúng callback; Esc = hủy; bấm lớp nền = hủy, bấm trong hộp thì không', async () => {
    const { onConfirm, onCancel } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Thoát' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: 'Tiếp tục sửa' }))
    expect(onCancel).toHaveBeenCalledTimes(1)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(2)

    fireEvent.mouseDown(screen.getByRole('alertdialog'))
    expect(onCancel).toHaveBeenCalledTimes(2)
    fireEvent.mouseDown(screen.getByRole('presentation'))
    expect(onCancel).toHaveBeenCalledTimes(3)

    fireEvent.keyDown(document, { key: 'x' })
    expect(onCancel).toHaveBeenCalledTimes(3)
  })

  it('Tab quay vòng giữa hai nút; focus ở ngoài thì kéo về nút đầu', () => {
    setup()
    const confirm = screen.getByRole('button', { name: 'Thoát' })
    const cancel = screen.getByRole('button', { name: 'Tiếp tục sửa' })

    fireEvent.keyDown(document, { key: 'Tab' }) // đang ở nút cuối
    expect(document.activeElement).toBe(confirm)
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(cancel)

    screen.getByRole('button', { name: 'ngoài' }).focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(confirm)
  })

  it('Tab từ nút đầu (không Shift) để trình duyệt tự đi tiếp', () => {
    setup()
    const confirm = screen.getByRole('button', { name: 'Thoát' })
    confirm.focus()
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
  })

  // Worklist tự làm mới trong lúc đang hỏi -> `onClose` từ trang cha đổi -> Modal đăng ký nghe phím lại, đứng SAU hộp xác
  // nhận. Trình duyệt cho React gỡ hộp xác nhận khỏi DOM giữa hai bộ nghe phím; jsdom thì không, nên dùng flushSync.
  it('trang cha vẽ lại khi đang hỏi: Esc vẫn chỉ hủy hộp xác nhận, không gọi đóng Modal', () => {
    function EditDialog({ onClose }: { onClose: () => void }) {
      const [asking, setAsking] = useState(true)
      const cancel = useCallback(() => flushSync(() => setAsking(false)), [])
      return (
        <>
          <Modal open onClose={onClose} title="Sửa">x</Modal>
          <ConfirmDialog open={asking} title="Thoát?" onConfirm={() => {}} onCancel={cancel} />
        </>
      )
    }
    const onCloseAfterRefresh = vi.fn()
    const { rerender } = render(<EditDialog onClose={() => {}} />)
    rerender(<EditDialog onClose={onCloseAfterRefresh} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onCloseAfterRefresh).not.toHaveBeenCalled()
  })

  it('nằm trên Modal: Esc chỉ hủy hộp xác nhận, không đóng Modal bên dưới', () => {
    const onModalClose = vi.fn()
    const onCancel = vi.fn()
    render(
      <>
        <Modal open onClose={onModalClose} title="Sửa">x</Modal>
        <ConfirmDialog open title="Thoát?" onConfirm={() => {}} onCancel={onCancel} />
      </>,
    )
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onModalClose).not.toHaveBeenCalled()
  })
})

describe('useConfirmClose', () => {
  it('không có thay đổi thì requestClose đóng ngay, không hỏi', () => {
    const onClose = vi.fn()
    const { result } = renderHook(() => useConfirmClose(true, false, onClose))
    act(() => result.current.requestClose())
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  function Harness({ open, dirty, onClose, text }: {
    open: boolean
    dirty: boolean
    onClose: () => void
    text?: Parameters<typeof useConfirmClose>[3]
  }) {
    const guard = useConfirmClose(open, dirty, onClose, text)
    return (
      <>
        <button onClick={guard.requestClose}>Đóng</button>
        {guard.dialog}
      </>
    )
  }

  it('đang sửa thì hỏi; "Tiếp tục sửa" ở lại, "Thoát" mới đóng', async () => {
    const onClose = vi.fn()
    render(<Harness open dirty onClose={onClose} />)
    expect(screen.queryByRole('alertdialog')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(screen.getByText('Thoát mà không lưu?')).toBeTruthy()
    expect(screen.getByText(/Bạn đang sửa dở/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Tiếp tục sửa' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    await userEvent.click(screen.getByRole('button', { name: 'Thoát' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('dùng được chữ tùy chỉnh', async () => {
    render(<Harness open dirty onClose={() => {}} text={{ title: 'Bỏ kết quả?', message: 'Chưa lưu', confirmLabel: 'Bỏ', cancelLabel: 'Ở lại' }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(screen.getByText('Bỏ kết quả?')).toBeTruthy()
    expect(screen.getByText('Chưa lưu')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Bỏ' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Ở lại' })).toBeTruthy()
  })

  it('hộp thoại bị đóng từ bên ngoài thì bỏ câu hỏi, mở lại không tự bật hộp xác nhận', async () => {
    const onClose = vi.fn()
    const { rerender } = render(<Harness open dirty onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(screen.getByRole('alertdialog')).toBeTruthy()

    rerender(<Harness open={false} dirty onClose={onClose} />)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    rerender(<Harness open dirty onClose={onClose} />)
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})
