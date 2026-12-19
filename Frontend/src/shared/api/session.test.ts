import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getAccessToken, notifyUnauthenticated, sessionIsPersisted, setAccessToken, setUnauthenticatedHandler,
} from './session'

/**
 * Môi trường test (`MODE === 'test'`) không lưu token ra sessionStorage — token chỉ nằm trong bộ nhớ,
 * đúng đề xuất `doc/09` mục 1.2.
 */
describe('session', () => {
  afterEach(() => {
    setAccessToken(null)
    setUnauthenticatedHandler(() => {})
    sessionStorage.clear()
  })

  it('giữ token trong bộ nhớ, không ghi ra sessionStorage khi chạy test', () => {
    expect(sessionIsPersisted).toBe(false)
    expect(getAccessToken()).toBeNull()
    setAccessToken('abc')
    expect(getAccessToken()).toBe('abc')
    expect(sessionStorage.length).toBe(0)
    setAccessToken(null)
    expect(getAccessToken()).toBeNull()
  })

  it('notifyUnauthenticated gọi đúng hàm đã đăng ký gần nhất', () => {
    expect(() => notifyUnauthenticated()).not.toThrow()
    const first = vi.fn()
    const second = vi.fn()
    setUnauthenticatedHandler(first)
    setUnauthenticatedHandler(second)
    notifyUnauthenticated()
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })
})

/**
 * Ngoài môi trường test, mặc định giữ token trong sessionStorage (trừ khi `VITE_PERSIST_SESSION=false`).
 * Nạp lại module sau khi đổi biến môi trường để kiểm nhánh đó.
 */
describe('session — chế độ giữ phiên qua lần tải trang', () => {
  const STORAGE_KEY = 'vr-ris.access-token'

  async function loadSession(env: Record<string, string>) {
    vi.resetModules()
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
    return import('./session')
  }

  beforeEach(() => {
    sessionStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    vi.resetModules()
    sessionStorage.clear()
  })

  it('khôi phục token đã lưu, ghi khi đặt token và xóa khi đặt null', async () => {
    sessionStorage.setItem(STORAGE_KEY, 'cu')
    const s = await loadSession({ MODE: 'development', VITE_PERSIST_SESSION: 'true' })
    expect(s.sessionIsPersisted).toBe(true)
    expect(s.getAccessToken()).toBe('cu')

    s.setAccessToken('moi')
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe('moi')
    s.setAccessToken(null)
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(s.getAccessToken()).toBeNull()
  })

  it('VITE_PERSIST_SESSION=false thì không lưu dù không phải môi trường test', async () => {
    sessionStorage.setItem(STORAGE_KEY, 'cu')
    const s = await loadSession({ MODE: 'production', VITE_PERSIST_SESSION: 'false' })
    expect(s.sessionIsPersisted).toBe(false)
    expect(s.getAccessToken()).toBeNull()
  })

  it('trình duyệt chặn storage thì vẫn chạy với token trong bộ nhớ', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    const s = await loadSession({ MODE: 'development', VITE_PERSIST_SESSION: 'true' })
    expect(s.getAccessToken()).toBeNull()
    expect(() => s.setAccessToken('x')).not.toThrow()
    expect(s.getAccessToken()).toBe('x')
  })
})
