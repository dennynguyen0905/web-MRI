import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, buildQueryString, createHttpClient, type HttpClientOptions } from './http'

/**
 * `http.ts` là client thật của chế độ `live`. Test gọi thẳng `createHttpClient` với `fetch` /
 * `XMLHttpRequest` giả để khóa: URL + query, header (token, Content-Type), cách đọc phản hồi
 * (JSON, 204, blob + tên file) và cách đổi phản hồi lỗi sang `ApiError`.
 */

type FetchMock = ReturnType<typeof vi.fn>

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
}

function makeClient(overrides: Partial<HttpClientOptions> = {}) {
  const onUnauthenticated = vi.fn()
  const client = createHttpClient({
    baseUrl: '/api/v1',
    getAccessToken: () => 'tok-123',
    onUnauthenticated,
    ...overrides,
  })
  return { client, onUnauthenticated }
}

/**
 * Đọc nội dung blob ở mọi phiên bản Node. `Response.blob()` trả Blob của Node ở Node 22 (CI): có `text()`,
 * nhưng `FileReader` của jsdom từ chối. Ở Node 24 nó trả Blob của jsdom: ngược lại, chỉ `FileReader` đọc được.
 */
function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') return blob.text()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })
}

/** Chờ promise bị từ chối và trả lỗi dạng `ApiError` để kiểm từng trường. */
async function caught(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p
  } catch (e) {
    return e as ApiError
  }
  throw new Error('Mong đợi lỗi nhưng promise thành công')
}

function lastFetchCall(fetchMock: FetchMock): [string, RequestInit] {
  const call = fetchMock.mock.calls[fetchMock.mock.calls.length - 1]
  return [call[0] as string, call[1] as RequestInit]
}

describe('buildQueryString', () => {
  it('không có query hoặc query rỗng thì trả chuỗi rỗng', () => {
    expect(buildQueryString(undefined)).toBe('')
    expect(buildQueryString({})).toBe('')
    expect(buildQueryString({ a: null, b: undefined, c: '' })).toBe('')
  })

  it('bỏ giá trị rỗng, lặp lại tên tham số cho mảng (style=form, explode=true)', () => {
    const qs = buildQueryString({
      tab: 'PENDING',
      page: 2,
      urgent: false,
      status: ['UNREAD', 'READING'],
      empty: '',
      missing: undefined,
    })
    expect(qs).toBe('?tab=PENDING&page=2&urgent=false&status=UNREAD&status=READING')
  })

  it('mã hóa ký tự đặc biệt trong giá trị', () => {
    expect(buildQueryString({ full_name: 'Nguyễn A&B' })).toBe(`?full_name=${new URLSearchParams({ x: 'Nguyễn A&B' }).toString().slice(2)}`)
  })
})

describe('ApiError', () => {
  it('giữ status/code/details và phân biệt 401 với 403', () => {
    const e401 = new ApiError(401, 'UNAUTHENTICATED', 'Hết phiên')
    expect(e401).toBeInstanceOf(Error)
    expect(e401.name).toBe('ApiError')
    expect(e401.message).toBe('Hết phiên')
    expect(e401.details).toEqual([])
    expect(e401.isUnauthenticated).toBe(true)
    expect(e401.isForbidden).toBe(false)

    const e403 = new ApiError(403, 'FORBIDDEN', 'Sai quyền', [{ field: 'x', issue: 'y' }])
    expect(e403.isForbidden).toBe(true)
    expect(e403.isUnauthenticated).toBe(false)
    expect(e403.details).toEqual([{ field: 'x', issue: 'y' }])
  })
})

describe('createHttpClient — request', () => {
  let fetchMock: FetchMock

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('GET ghép baseUrl + path + query, gửi token Bearer, đọc JSON', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ items: [1, 2] }))
    const { client } = makeClient()

    const data = await client.request<{ items: number[] }>({
      method: 'GET',
      path: '/studies',
      query: { tab: 'DONE', status: ['READ', 'APPROVED'] },
    })

    expect(data).toEqual({ items: [1, 2] })
    const [url, init] = lastFetchCall(fetchMock)
    expect(url).toBe('/api/v1/studies?tab=DONE&status=READ&status=APPROVED')
    expect(init.method).toBe('GET')
    expect(init.credentials).toBe('include')
    expect(init.body).toBeUndefined()
    const headers = init.headers as Record<string, string>
    expect(headers.Accept).toBe('application/json')
    expect(headers.Authorization).toBe('Bearer tok-123')
    expect(headers['Content-Type']).toBeUndefined()
  })

  it('có body thì gửi JSON kèm Content-Type; chưa đăng nhập thì không có Authorization', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 7 }, { status: 201 }))
    const { client } = makeClient({ getAccessToken: () => null })

    const data = await client.request({ method: 'POST', path: '/patients', body: { full_name: 'A' } })

    expect(data).toEqual({ id: 7 })
    const [, init] = lastFetchCall(fetchMock)
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{"full_name":"A"}')
    const headers = init.headers as Record<string, string>
    expect(headers['Content-Type']).toBe('application/json')
    expect(headers.Authorization).toBeUndefined()
  })

  it('body là null vẫn được gửi (khác undefined)', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}))
    const { client } = makeClient()
    await client.request({ method: 'PUT', path: '/x', body: null })
    const [, init] = lastFetchCall(fetchMock)
    expect(init.body).toBe('null')
  })

  it('204 No Content trả undefined, không gọi json()', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    const { client } = makeClient()
    await expect(client.request({ method: 'DELETE', path: '/studies/1' })).resolves.toBeUndefined()
  })

  it('truyền AbortSignal xuống fetch; fetch bị hủy thì lỗi AbortError lan ra nguyên vẹn', async () => {
    const controller = new AbortController()
    fetchMock.mockImplementation((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    }))
    const { client } = makeClient()

    const p = client.request({ method: 'GET', path: '/slow', signal: controller.signal })
    const [, init] = lastFetchCall(fetchMock)
    expect(init.signal).toBe(controller.signal)
    controller.abort()
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('lỗi mạng (fetch reject) → ApiError NETWORK_ERROR tiếng Việt, không lộ "Failed to fetch", không gọi onUnauthenticated', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const { client, onUnauthenticated } = makeClient()
    const err = await caught(client.request({ method: 'GET', path: '/x' }))
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 0, code: 'NETWORK_ERROR', message: 'Không gọi được máy chủ.' })
    expect(onUnauthenticated).not.toHaveBeenCalled()
  })

  it('phản hồi lỗi có thân Error của openapi → ApiError đúng code/message/details', async () => {
    fetchMock.mockResolvedValue(jsonResponse(
      { code: 'VALIDATION_ERROR', message: 'Thiếu họ tên', details: [{ field: 'full_name', issue: 'required' }] },
      { status: 400, statusText: 'Bad Request' },
    ))
    const { client, onUnauthenticated } = makeClient()

    const err = await caught(client.request({ method: 'POST', path: '/patients', body: {} }))
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(400)
    expect(err.code).toBe('VALIDATION_ERROR')
    expect(err.message).toBe('Thiếu họ tên')
    expect(err.details).toEqual([{ field: 'full_name', issue: 'required' }])
    expect(onUnauthenticated).not.toHaveBeenCalled()
  })

  it('thân lỗi JSON thiếu trường thì dùng mặc định HTTP_<status> và statusText; details không phải mảng thì bỏ', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ details: 'oops' }, { status: 409, statusText: 'Conflict' }))
    const { client } = makeClient()
    const err = await caught(client.request({ method: 'GET', path: '/x' }))
    expect(err.code).toBe('HTTP_409')
    expect(err.message).toBe('Conflict')
    expect(err.details).toEqual([])
  })

  it('thân lỗi không phải JSON (HTML của nginx) vẫn ra ApiError với thông điệp mặc định', async () => {
    fetchMock.mockResolvedValue(new Response('<html>413</html>', { status: 413, statusText: '' }))
    const { client } = makeClient()
    const err = await caught(client.request({ method: 'POST', path: '/upload', body: {} }))
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(413)
    expect(err.code).toBe('HTTP_413')
    expect(err.message).toBe('Yêu cầu không thành công')
  })

  it('thân lỗi JSON là null / số thì giữ mặc định', async () => {
    fetchMock.mockResolvedValue(new Response('null', { status: 500, statusText: 'Server Error' }))
    const { client } = makeClient()
    const err = await caught(client.request({ method: 'GET', path: '/x' }))
    expect(err.code).toBe('HTTP_500')
    expect(err.message).toBe('Server Error')
  })

  it('đọc thân lỗi thất bại thì vẫn ra ApiError', async () => {
    const broken = {
      ok: false,
      status: 502,
      statusText: 'Bad Gateway',
      text: () => Promise.reject(new Error('stream lỗi')),
    }
    fetchMock.mockResolvedValue(broken)
    const { client } = makeClient()
    const err = await caught(client.request({ method: 'GET', path: '/x' }))
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(502)
    expect(err.message).toBe('Bad Gateway')
  })

  it('401 gọi onUnauthenticated rồi mới ném ApiError.isUnauthenticated', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ code: 'UNAUTHENTICATED', message: 'Hết phiên' }, { status: 401 }))
    const { client, onUnauthenticated } = makeClient()
    const err = await caught(client.request({ method: 'GET', path: '/auth/me' }))
    expect(onUnauthenticated).toHaveBeenCalledTimes(1)
    expect(err.isUnauthenticated).toBe(true)
  })

  it('403 không gọi onUnauthenticated (sai quyền không đăng xuất)', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ code: 'FORBIDDEN', message: 'Không đủ quyền' }, { status: 403 }))
    const { client, onUnauthenticated } = makeClient()
    const err = await caught(client.request({ method: 'GET', path: '/x' }))
    expect(err.isForbidden).toBe(true)
    expect(onUnauthenticated).not.toHaveBeenCalled()
  })

  it('401 mà không đăng ký onUnauthenticated thì không vỡ', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, { status: 401 }))
    const client = createHttpClient({ baseUrl: '', getAccessToken: () => null })
    await expect(client.request({ method: 'GET', path: '/x' })).rejects.toBeInstanceOf(ApiError)
  })
})

describe('createHttpClient — requestBlob', () => {
  let fetchMock: FetchMock

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function pdfResponse(disposition?: string): Response {
    const headers: Record<string, string> = { 'Content-Type': 'application/pdf' }
    if (disposition) headers['Content-Disposition'] = disposition
    return new Response('%PDF-1.4', { status: 200, headers })
  }

  it('gửi Accept PDF và trả blob kèm tên file dạng filename="..."', async () => {
    fetchMock.mockResolvedValue(pdfResponse('attachment; filename="phieu-123.pdf"'))
    const { client } = makeClient()

    const { blob, filename } = await client.requestBlob({ method: 'GET', path: '/studies/1/print' })

    expect(filename).toBe('phieu-123.pdf')
    expect(await readBlobText(blob)).toBe('%PDF-1.4')
    const [, init] = lastFetchCall(fetchMock)
    expect((init.headers as Record<string, string>).Accept).toBe('application/pdf, application/octet-stream')
  })

  it("ưu tiên filename*=UTF-8'' (tên có dấu) và giải mã URL", async () => {
    fetchMock.mockResolvedValue(pdfResponse(
      `attachment; filename="fallback.pdf"; filename*=UTF-8''${encodeURIComponent('phiếu chỉ định.pdf')}`,
    ))
    const { client } = makeClient()
    const { filename } = await client.requestBlob({ method: 'GET', path: '/x' })
    expect(filename).toBe('phiếu chỉ định.pdf')
  })

  it('filename không có ngoặc kép vẫn đọc được', async () => {
    fetchMock.mockResolvedValue(pdfResponse('attachment; filename=report.pdf'))
    const { client } = makeClient()
    expect((await client.requestBlob({ method: 'GET', path: '/x' })).filename).toBe('report.pdf')
  })

  it('không có Content-Disposition hoặc không có filename thì dùng tên mặc định', async () => {
    fetchMock.mockResolvedValueOnce(pdfResponse())
    fetchMock.mockResolvedValueOnce(pdfResponse('inline'))
    const { client } = makeClient()
    expect((await client.requestBlob({ method: 'GET', path: '/x' })).filename).toBe('tai-ve.pdf')
    expect((await client.requestBlob({ method: 'GET', path: '/x' })).filename).toBe('tai-ve.pdf')
  })

  it('lỗi khi tải file cũng thành ApiError', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ code: 'NOT_FOUND', message: 'Không có ca' }, { status: 404 }))
    const { client } = makeClient()
    await expect(client.requestBlob({ method: 'GET', path: '/x' })).rejects.toMatchObject({
      status: 404, code: 'NOT_FOUND',
    })
  })
})

/* --------------------------------------------------- XMLHttpRequest giả */

class FakeXhr {
  static last: FakeXhr | null = null
  method = ''
  url = ''
  async: boolean | undefined
  withCredentials = false
  headers: Record<string, string> = {}
  status = 0
  statusText = ''
  responseText: string | null = ''
  sent: unknown = undefined
  aborted = false
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = {
    onprogress: null,
  }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  ontimeout: (() => void) | null = null

  constructor() {
    FakeXhr.last = this
  }

  open(method: string, url: string, async?: boolean) {
    this.method = method
    this.url = url
    this.async = async
  }

  setRequestHeader(name: string, value: string) {
    this.headers[name] = value
  }

  send(body: unknown) {
    this.sent = body
  }

  abort() {
    this.aborted = true
    this.onabort?.()
  }

  respond(status: number, responseText: string | null, statusText = '') {
    this.status = status
    this.statusText = statusText
    this.responseText = responseText
    this.onload?.()
  }
}

describe('createHttpClient — requestUpload (XMLHttpRequest)', () => {
  beforeEach(() => {
    FakeXhr.last = null
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const xhr = () => {
    if (!FakeXhr.last) throw new Error('chưa tạo XHR')
    return FakeXhr.last
  }

  it('mở đúng URL, gửi kèm cookie + token, KHÔNG đặt Content-Type, gửi nguyên FormData', async () => {
    const { client } = makeClient()
    const form = new FormData()
    form.append('file', new Blob(['x']), 'a.dcm')

    const p = client.requestUpload<{ ok: boolean }>({
      method: 'POST', path: '/studies/5/images', query: { replace: true }, form,
    })
    const x = xhr()
    expect(x.method).toBe('POST')
    expect(x.url).toBe('/api/v1/studies/5/images?replace=true')
    expect(x.async).toBe(true)
    expect(x.withCredentials).toBe(true)
    expect(x.headers.Accept).toBe('application/json')
    expect(x.headers.Authorization).toBe('Bearer tok-123')
    expect(x.headers['Content-Type']).toBeUndefined()
    expect(x.sent).toBe(form)

    x.respond(200, '{"ok":true}')
    await expect(p).resolves.toEqual({ ok: true })
  })

  it('không có token thì không gửi Authorization', async () => {
    const { client } = makeClient({ getAccessToken: () => null })
    const p = client.requestUpload({ method: 'PUT', path: '/u', form: new FormData() })
    expect(xhr().headers.Authorization).toBeUndefined()
    xhr().respond(204, '')
    await expect(p).resolves.toBeUndefined()
  })

  it('báo tiến độ theo loaded/total, bỏ qua khi không tính được, và kết thúc ở 1', async () => {
    const { client } = makeClient()
    const onProgress = vi.fn()
    const p = client.requestUpload({ method: 'POST', path: '/u', form: new FormData(), onProgress })
    const x = xhr()
    x.upload.onprogress?.({ lengthComputable: true, loaded: 25, total: 100 })
    x.upload.onprogress?.({ lengthComputable: false, loaded: 50, total: 0 })
    x.upload.onprogress?.({ lengthComputable: true, loaded: 0, total: 0 })
    x.upload.onprogress?.({ lengthComputable: true, loaded: 75, total: 100 })
    x.respond(200, '{}')
    await p
    expect(onProgress.mock.calls.map(c => c[0])).toEqual([0.25, 0.75, 1])
  })

  it('2xx với thân rỗng trả undefined', async () => {
    const { client } = makeClient()
    const p = client.requestUpload({ method: 'POST', path: '/u', form: new FormData() })
    xhr().respond(200, '')
    await expect(p).resolves.toBeUndefined()
  })

  it('2xx nhưng thân không phải JSON → ApiError BAD_RESPONSE', async () => {
    const { client } = makeClient()
    const p = client.requestUpload({ method: 'POST', path: '/u', form: new FormData() })
    xhr().respond(201, 'not json')
    await expect(p).rejects.toMatchObject({ status: 201, code: 'BAD_RESPONSE' })
  })

  it('lỗi 4xx/5xx đổi sang ApiError giống đường fetch', async () => {
    const { client, onUnauthenticated } = makeClient()
    const p = client.requestUpload({ method: 'POST', path: '/u', form: new FormData() })
    xhr().respond(422, '{"code":"NOT_DICOM","message":"File không phải DICOM"}', 'Unprocessable')
    await expect(p).rejects.toMatchObject({ status: 422, code: 'NOT_DICOM', message: 'File không phải DICOM' })
    expect(onUnauthenticated).not.toHaveBeenCalled()
  })

  it('lỗi với responseText null vẫn dùng thông điệp mặc định từ statusText', async () => {
    const { client } = makeClient()
    const p = client.requestUpload({ method: 'POST', path: '/u', form: new FormData() })
    xhr().respond(500, null, 'Internal')
    await expect(p).rejects.toMatchObject({ status: 500, code: 'HTTP_500', message: 'Internal' })
  })

  it('401 khi tải lên gọi onUnauthenticated', async () => {
    const { client, onUnauthenticated } = makeClient()
    const p = client.requestUpload({ method: 'POST', path: '/u', form: new FormData() })
    xhr().respond(401, '')
    await expect(p).rejects.toMatchObject({ status: 401 })
    expect(onUnauthenticated).toHaveBeenCalledTimes(1)
  })

  it('lỗi mạng → NETWORK_ERROR; quá thời gian → UPLOAD_TIMEOUT', async () => {
    const { client } = makeClient()
    const p1 = client.requestUpload({ method: 'POST', path: '/u', form: new FormData() })
    xhr().onerror?.()
    await expect(p1).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' })

    const p2 = client.requestUpload({ method: 'POST', path: '/u', form: new FormData() })
    xhr().ontimeout?.()
    await expect(p2).rejects.toMatchObject({ status: 0, code: 'UPLOAD_TIMEOUT' })
  })

  it('AbortSignal hủy XHR → UPLOAD_ABORTED, và gỡ bộ lắng nghe sau khi xong', async () => {
    const { client } = makeClient()
    const controller = new AbortController()
    const removeSpy = vi.spyOn(controller.signal, 'removeEventListener')
    const p = client.requestUpload({ method: 'POST', path: '/u', form: new FormData(), signal: controller.signal })
    const x = xhr()
    controller.abort()
    expect(x.aborted).toBe(true)
    await expect(p).rejects.toMatchObject({ code: 'UPLOAD_ABORTED' })
    expect(removeSpy).toHaveBeenCalledWith('abort', expect.any(Function))
  })

  it('thành công thì gỡ bộ lắng nghe abort, hủy sau đó không làm gì', async () => {
    const { client } = makeClient()
    const controller = new AbortController()
    const p = client.requestUpload({ method: 'POST', path: '/u', form: new FormData(), signal: controller.signal })
    const x = xhr()
    x.respond(200, '{"n":1}')
    await expect(p).resolves.toEqual({ n: 1 })
    controller.abort()
    expect(x.aborted).toBe(false)
  })
})
