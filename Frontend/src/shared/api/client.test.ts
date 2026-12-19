import { afterEach, describe, expect, it, vi } from 'vitest'
import { API_BASE_URL, API_MODE, api, isMockMode } from './client'

describe('client', () => {
  it('khi chạy vitest luôn dùng mock server, base URL mặc định cùng origin', () => {
    expect(API_MODE).toBe('mock')
    expect(isMockMode).toBe(true)
    expect(API_BASE_URL).toBe(import.meta.env.VITE_API_BASE_URL ?? '/api/v1')
    expect(typeof api.request).toBe('function')
    expect(typeof api.requestBlob).toBe('function')
    expect(typeof api.requestUpload).toBe('function')
  })
})

describe('client — chọn chế độ theo biến môi trường', () => {
  async function loadClient(env: Record<string, string>) {
    vi.resetModules()
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v)
    return import('./client')
  }

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('ngoài test mặc định chạy live: gọi fetch thật tới base URL cấu hình, 401 báo về session', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)
    const c = await loadClient({ MODE: 'production', VITE_API_MODE: '', VITE_API_BASE_URL: '/backend/api' })
    expect(c.API_MODE).toBe('live')
    expect(c.isMockMode).toBe(false)
    expect(c.API_BASE_URL).toBe('/backend/api')

    const session = await import('./session')
    const onUnauth = vi.fn()
    session.setUnauthenticatedHandler(onUnauth)
    session.setAccessToken('tk')

    await expect(c.api.request({ method: 'GET', path: '/auth/me' })).rejects.toMatchObject({ status: 401 })
    expect(fetchMock.mock.calls[0][0]).toBe('/backend/api/auth/me')
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tk' })
    expect(onUnauth).toHaveBeenCalledTimes(1)
  })

  it('VITE_API_MODE=mock thì dùng mock server cả khi không phải test', async () => {
    const c = await loadClient({ MODE: 'development', VITE_API_MODE: 'mock' })
    expect(c.API_MODE).toBe('mock')
    expect(c.isMockMode).toBe(true)
  })
})
