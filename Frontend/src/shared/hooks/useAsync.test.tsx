import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import { useAsync } from './useAsync'

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

afterEach(cleanup)

describe('useAsync', () => {
  it('bắt đầu ở trạng thái đang tải rồi trả dữ liệu', async () => {
    const run = vi.fn().mockResolvedValue([1, 2, 3])
    const { result } = renderHook(() => useAsync(run, []))
    expect(result.current.loading).toBe(true)
    expect(result.current.data).toBeNull()

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data).toEqual([1, 2, 3])
    expect(result.current.error).toBeNull()
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0][0]).toBeInstanceOf(AbortSignal)
  })

  it('giữ nguyên ApiError từ tầng API', async () => {
    const apiErr = new ApiError(403, 'FORBIDDEN', 'Không đủ quyền')
    const { result } = renderHook(() => useAsync(() => Promise.reject(apiErr), []))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBe(apiErr)
    expect(result.current.data).toBeNull()
  })

  it('lỗi thường thành ApiError NETWORK_ERROR kèm message gốc', async () => {
    const { result } = renderHook(() => useAsync(() => Promise.reject(new Error('mất mạng')), []))
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error).toBeInstanceOf(ApiError)
    expect(result.current.error?.status).toBe(0)
    expect(result.current.error?.code).toBe('NETWORK_ERROR')
    expect(result.current.error?.message).toBe('mất mạng')
  })

  it('lỗi không phải Error thì dùng câu báo mặc định', async () => {
    const { result } = renderHook(() => useAsync(() => Promise.reject('chuỗi lỗi'), []))
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error?.message).toBe('Không gọi được máy chủ.')
  })

  it('enabled = false thì không gọi API và không ở trạng thái tải', () => {
    const run = vi.fn().mockResolvedValue('x')
    const { result } = renderHook(() => useAsync(run, [], { enabled: false }))
    expect(run).not.toHaveBeenCalled()
    expect(result.current).toMatchObject({ data: null, loading: false, error: null })
  })

  it('reload gọi lại API và cập nhật dữ liệu mới', async () => {
    let n = 0
    const run = vi.fn(() => Promise.resolve(++n))
    const { result } = renderHook(() => useAsync(run, []))
    await waitFor(() => expect(result.current.data).toBe(1))

    act(() => result.current.reload())
    await waitFor(() => expect(result.current.data).toBe(2))
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('đổi deps thì hủy yêu cầu cũ; kết quả cũ về sau không ghi đè kết quả mới', async () => {
    const calls: { signal: AbortSignal; d: ReturnType<typeof deferred<string>> }[] = []
    const { result, rerender } = renderHook(({ id }: { id: number }) => useAsync(signal => {
      const d = deferred<string>()
      calls.push({ signal, d })
      return d.promise
    }, [id]), { initialProps: { id: 1 } })

    rerender({ id: 2 })
    expect(calls).toHaveLength(2)
    expect(calls[0].signal.aborted).toBe(true)
    expect(calls[1].signal.aborted).toBe(false)

    await act(async () => { calls[1].d.resolve('mới') })
    await act(async () => { calls[0].d.resolve('cũ') })
    expect(result.current.data).toBe('mới')
  })

  it('lỗi của yêu cầu cũ (đã bị hủy do đổi deps) bị bỏ qua, không hiện lỗi', async () => {
    const pending: ReturnType<typeof deferred<string>>[] = []
    const { result, rerender } = renderHook(({ id }: { id: number }) => useAsync(() => {
      const d = deferred<string>()
      pending.push(d)
      return d.promise
    }, [id]), { initialProps: { id: 1 } })

    rerender({ id: 2 })
    await act(async () => { pending[0].reject(new Error('aborted')) })
    expect(result.current.error).toBeNull()
    expect(result.current.loading).toBe(true)

    await act(async () => { pending[1].resolve('ok') })
    expect(result.current).toMatchObject({ data: 'ok', loading: false, error: null })
  })

  it('luôn gọi bản run mới nhất khi reload', async () => {
    const first = vi.fn().mockResolvedValue('a')
    const second = vi.fn().mockResolvedValue('b')
    const { result, rerender } = renderHook(({ run }) => useAsync(run, []), { initialProps: { run: first } })
    await waitFor(() => expect(result.current.data).toBe('a'))
    rerender({ run: second })
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.data).toBe('b'))
    expect(second).toHaveBeenCalledTimes(1)
  })
})
