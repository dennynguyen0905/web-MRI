import { act, cleanup, fireEvent, renderHook, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider, useToast, type ToastApi } from './Toast'

let api: ToastApi

const wrapper = ({ children }: { children: ReactNode }) => <ToastProvider>{children}</ToastProvider>

/** Dựng provider thật rồi lấy API qua `useToast` (không gán biến ngoài trong lúc render). */
function setup() {
  const utils = renderHook(() => useToast(), { wrapper })
  api = utils.result.current
  return utils
}

const toasts = () => screen.queryAllByTestId('toast')

describe('Toast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('không có thông báo thì không render vùng hiển thị', () => {
    setup()
    expect(screen.queryByTestId('toast-viewport')).toBeNull()
  })

  it('error hiện tiêu đề + danh sách dòng, role alert, nhãn đọc màn hình "Lỗi"', () => {
    setup()
    act(() => api.error('Còn thiếu thông tin', ['Họ tên', 'Ngày sinh']))
    const [t] = toasts()
    expect(t.getAttribute('data-tone')).toBe('error')
    expect(t.getAttribute('role')).toBe('alert')
    expect(t.textContent).toContain('Lỗi:')
    expect(t.textContent).toContain('Còn thiếu thông tin')
    expect(Array.from(t.querySelectorAll('li')).map(li => li.textContent)).toEqual(['• Họ tên', '• Ngày sinh'])
  })

  it('warning là alert; success/info là status; không có dòng thì không có danh sách', () => {
    setup()
    act(() => {
      api.warning('Cảnh báo A')
      api.success('Đã lưu')
      api.info('Thông tin B')
    })
    const list = toasts()
    expect(list.map(t => [t.getAttribute('data-tone'), t.getAttribute('role')])).toEqual([
      ['warning', 'alert'], ['success', 'status'], ['info', 'status'],
    ])
    expect(list[1].textContent).toContain('Thành công:')
    expect(list[2].textContent).toContain('Thông báo:')
    expect(list[0].textContent).toContain('Cảnh báo:')
    expect(list[1].querySelector('ul')).toBeNull()
  })

  it('show mặc định tone info; tự tắt theo thời lượng mặc định của từng tone', () => {
    setup()
    act(() => {
      api.show({ title: 'Mặc định' })
      api.success('Thành công')
      api.error('Lỗi')
    })
    expect(toasts().map(t => t.getAttribute('data-tone'))).toEqual(['info', 'success', 'error'])

    act(() => { vi.advanceTimersByTime(4000) })
    expect(screen.queryByText('Thành công')).toBeNull()
    expect(screen.getByText('Mặc định')).toBeTruthy()

    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.queryByText('Mặc định')).toBeNull()
    expect(screen.getByText('Lỗi')).toBeTruthy()

    act(() => { vi.advanceTimersByTime(3000) })
    expect(toasts()).toHaveLength(0)
    expect(screen.queryByTestId('toast-viewport')).toBeNull()
  })

  it('duration tùy chỉnh; duration = 0 thì không tự tắt', () => {
    setup()
    act(() => {
      api.show({ tone: 'warning', title: 'Ngắn', duration: 100 })
      api.show({ tone: 'error', title: 'Giữ mãi', duration: 0 })
    })
    act(() => { vi.advanceTimersByTime(100) })
    expect(screen.queryByText('Ngắn')).toBeNull()
    act(() => { vi.advanceTimersByTime(60_000) })
    expect(screen.getByText('Giữ mãi')).toBeTruthy()
  })

  it('bấm nút đóng gỡ đúng thông báo đó và hủy hẹn giờ của nó', () => {
    setup()
    act(() => {
      api.info('Một')
      api.info('Hai')
    })
    const closeButtons = screen.getAllByRole('button', { name: 'Đóng thông báo' })
    fireEvent.click(closeButtons[0])
    expect(screen.queryByText('Một')).toBeNull()
    expect(screen.getByText('Hai')).toBeTruthy()
    // Hẹn giờ của "Một" đã bị hủy; chạy hết giờ vẫn không lỗi và "Hai" cũng tự tắt.
    act(() => { vi.advanceTimersByTime(5000) })
    expect(toasts()).toHaveLength(0)
  })

  it('dismiss theo id (kể cả thông báo không có hẹn giờ) qua API', () => {
    setup()
    act(() => api.show({ title: 'Ghim', duration: 0 }))
    expect(toasts()).toHaveLength(1)
    // id tăng dần từ 1 trong mỗi provider.
    act(() => api.dismiss(1))
    expect(toasts()).toHaveLength(0)
  })

  it('gỡ provider thì dọn hẹn giờ, không gọi setState sau unmount', () => {
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout')
    const { unmount } = setup()
    act(() => api.error('x'))
    unmount()
    expect(clearSpy).toHaveBeenCalled()
    expect(() => vi.advanceTimersByTime(10_000)).not.toThrow()
    clearSpy.mockRestore()
  })

  it('useToast ngoài provider thì ném lỗi rõ ràng', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => renderHook(() => useToast())).toThrow('useToast phải nằm trong <ToastProvider>.')
    spy.mockRestore()
  })

  it('API ổn định giữa các lần render', () => {
    const { result, rerender } = renderHook(() => useToast(), { wrapper })
    const first = result.current
    rerender()
    expect(result.current).toBe(first)
  })
})
