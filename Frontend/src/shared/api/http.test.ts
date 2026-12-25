import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, createHttpClient } from './http'

/* Đường `fetch` khi không tới được máy chủ: phải ra ApiError tiếng Việt như đường XHR tải ảnh. */

const client = createHttpClient({ baseUrl: 'http://ris.test', getAccessToken: () => null })

describe('createHttpClient — lỗi mạng', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('fetch ném (mất mạng) → ApiError NETWORK_ERROR, không lộ "Failed to fetch"', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const err = await client.request({ method: 'GET', path: '/studies' }).catch(e => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 0, code: 'NETWORK_ERROR', message: 'Không gọi được máy chủ.' })
  })

  it('bên gọi tự hủy → giữ nguyên AbortError', async () => {
    const controller = new AbortController()
    controller.abort()
    const abortErr = new DOMException('The operation was aborted.', 'AbortError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortErr))
    const err = await client.request({ method: 'GET', path: '/studies', signal: controller.signal }).catch(e => e)
    expect(err).toBe(abortErr)
  })
})
