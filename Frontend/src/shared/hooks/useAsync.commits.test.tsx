import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/http'
import { useAsync, type AsyncState } from './useAsync'

/* Dựng hook trong jsdom, ghi lại state của MỌI lần render đã commit (ghi trong effect, nên các lần
 * render React bỏ đi không bị tính) — để bắt cả trường hợp lộ dữ liệu cũ chỉ trong một khung hình. */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

interface Deferred<T> {
  promise: Promise<T>
  resolve: (v: T) => void
  reject: (e: unknown) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

type Snapshot = AsyncState<string> & { id: number | null }
type Hook = AsyncState<string> & { reload: () => void }

describe('useAsync — từng lần commit', () => {
  let host: HTMLDivElement
  let root: Root
  let commits: Snapshot[]
  let latest: Hook
  let pending: Map<number, Deferred<string>>
  let signals: Map<number, AbortSignal>
  let calls: number[]

  function Probe({ id, enabled = true, reloadKey }: { id: number | null; enabled?: boolean; reloadKey?: number }) {
    const result = useAsync(
      signal => {
        const key = id!
        calls.push(key)
        signals.set(key, signal)
        const d = deferred<string>()
        pending.set(key, d)
        return d.promise
      },
      [id],
      { enabled: enabled && id != null, reloadKey },
    )
    latest = result
    const { data, loading, error } = result
    // Effect không deps: chạy sau mỗi lần commit (render bị React bỏ đi thì không chạy).
    useEffect(() => { commits.push({ id, data, loading, error }) })
    return null
  }

  const render = (props: { id: number | null; enabled?: boolean; reloadKey?: number }) => act(() => root.render(<Probe {...props} />))
  const settle = (id: number, value: string) => act(async () => { pending.get(id)!.resolve(value) })
  const fail = (id: number, err: unknown) => act(async () => { pending.get(id)!.reject(err) })

  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    commits = []
    pending = new Map()
    signals = new Map()
    calls = []
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.restoreAllMocks()
  })

  it('tải lần đầu: loading rồi ra dữ liệu', async () => {
    await render({ id: 1 })
    expect(commits[0]).toMatchObject({ data: null, loading: true, error: null })
    await settle(1, 'ca-1')
    expect(latest).toMatchObject({ data: 'ca-1', loading: false, error: null })
  })

  it('đổi deps: không lần commit nào hiện dữ liệu của deps cũ dưới deps mới', async () => {
    await render({ id: 1 })
    await settle(1, 'ca-1')
    commits = []

    await render({ id: 2 })
    // Mọi lần commit với id = 2 đều chưa có data và đang loading — kể cả lần render đầu tiên.
    const forTwo = commits.filter(c => c.id === 2)
    expect(forTwo.length).toBeGreaterThan(0)
    for (const c of forTwo) expect(c).toMatchObject({ data: null, loading: true })

    await settle(2, 'ca-2')
    expect(latest).toMatchObject({ data: 'ca-2', loading: false })
  })

  it('đổi deps: request cũ bị hủy, trả về muộn cũng không ghi đè dữ liệu mới', async () => {
    await render({ id: 1 })
    await render({ id: 2 })
    expect(signals.get(1)!.aborted).toBe(true)

    await settle(2, 'ca-2')
    await settle(1, 'ca-1-muon')
    expect(latest.data).toBe('ca-2')
  })

  it('reloadKey đổi: tải lại mà không lần commit nào mất dữ liệu; đổi cùng lúc với deps thì vẫn xóa', async () => {
    render({ id: 1, reloadKey: 0 })
    await settle(1, 'ca 1')
    commits.length = 0
    render({ id: 1, reloadKey: 1 })
    expect(calls).toEqual([1, 1])
    expect(latest.loading).toBe(true)
    await settle(1, 'ca 1 mới')
    expect(commits.map(c => c.data)).not.toContain(null)
    expect(latest.data).toBe('ca 1 mới')

    commits.length = 0
    render({ id: 2, reloadKey: 2 })
    expect(commits[0]).toMatchObject({ id: 2, data: null, loading: true })
  })

  it('reload: giữ dữ liệu đang hiện trong lúc tải lại, rồi thay bằng dữ liệu mới', async () => {
    await render({ id: 1 })
    await settle(1, 'lan-1')
    commits = []

    await act(() => latest.reload())
    expect(calls).toEqual([1, 1])
    for (const c of commits) expect(c.data).toBe('lan-1')
    expect(latest).toMatchObject({ data: 'lan-1', loading: true })

    await settle(1, 'lan-2')
    expect(latest).toMatchObject({ data: 'lan-2', loading: false })
  })

  it('lỗi ApiError: giữ nguyên lỗi từ máy chủ', async () => {
    await render({ id: 1 })
    const err = new ApiError(404, 'NOT_FOUND', 'Không tìm thấy')
    await fail(1, err)
    expect(latest).toMatchObject({ data: null, loading: false })
    expect(latest.error).toBe(err)
  })

  it('lỗi không phải ApiError: báo CLIENT_ERROR (không phải lỗi mạng) và ghi console', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await render({ id: 1 })
    await fail(1, new TypeError("Cannot read properties of undefined (reading 'id')"))
    expect(latest.error).toBeInstanceOf(ApiError)
    expect(latest.error!.code).toBe('CLIENT_ERROR')
    expect(latest.error!.status).toBe(0)
    expect(spy).toHaveBeenCalled()
  })

  it('enabled = false: không gọi API, không loading', async () => {
    await render({ id: 1, enabled: false })
    expect(calls).toEqual([])
    expect(latest).toMatchObject({ data: null, loading: false, error: null })
  })

  it('tắt enabled: bỏ dữ liệu; bật lại cùng deps thì tải lại từ đầu, không hiện dữ liệu cũ', async () => {
    await render({ id: 1 })
    await settle(1, 'ca-1')

    await render({ id: 1, enabled: false })
    expect(latest).toMatchObject({ data: null, loading: false })

    commits = []
    await render({ id: 1, enabled: true })
    for (const c of commits) expect(c).toMatchObject({ data: null, loading: true })
    expect(calls).toEqual([1, 1])
  })

  it('unmount: hủy request đang chạy', async () => {
    await render({ id: 1 })
    act(() => root.unmount())
    expect(signals.get(1)!.aborted).toBe(true)
    root = createRoot(host) // để afterEach unmount không lỗi
  })
})
