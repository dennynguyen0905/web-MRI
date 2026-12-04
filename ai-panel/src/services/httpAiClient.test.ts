import { afterEach, describe, expect, it, vi } from 'vitest'
import { HttpAiClient } from './httpAiClient'
import { AiRequestRejectedError, AiServiceUnavailableError } from './aiService'
import { MockAiClient, SIMULATED_RUN_MS } from './mockAiClient'

const UID = '1.2.826.0.1.3680043.8.498.1'
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => vi.unstubAllGlobals())

describe('HttpAiClient', () => {
  it('404 = NOT_TRIGGERED → null, không throw', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(404, { detail: 'NOT_TRIGGERED' })))
    expect(await new HttpAiClient('http://x').getAnalysis(UID)).toBeNull()
  })

  it('không có phản hồi (offline/CORS) → AiServiceUnavailableError, KHÁC NOT_TRIGGERED', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(new HttpAiClient('http://x').getAnalysis(UID)).rejects.toBeInstanceOf(AiServiceUnavailableError)
  })

  it('5xx → AiServiceUnavailableError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(500, {})))
    await expect(new HttpAiClient('http://x').getAnalysis(UID)).rejects.toBeInstanceOf(AiServiceUnavailableError)
  })

  it('POST gọi đúng URL, nuốt dấu / cuối của base, thêm ?force=true khi chạy lại', async () => {
    const f = vi.fn().mockResolvedValue(json(202, { study_instance_uid: UID, status: 'PENDING', findings: [] }))
    vi.stubGlobal('fetch', f)
    const r = await new HttpAiClient('http://x/').triggerAnalysis(UID, { force: true })
    expect(r.status).toBe('PENDING')
    expect(f.mock.calls[0][0]).toBe(`http://x/api/ai/studies/${UID}/analysis?force=true`)
    expect(f.mock.calls[0][1]).toMatchObject({ method: 'POST' })
  })

  it('422 → AiRequestRejectedError mang câu tiếng Việt của server', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(422, { detail: 'Ca này thiếu chuỗi T2 FLAIR.' })))
    const p = new HttpAiClient('http://x').triggerAnalysis(UID)
    await expect(p).rejects.toBeInstanceOf(AiRequestRejectedError)
    await expect(p).rejects.toThrow('Ca này thiếu chuỗi T2 FLAIR.')
  })

  it('409 (đã có lượt đang chạy) → trả bản ghi hiện tại, không báo lỗi', async () => {
    const cur = { study_instance_uid: UID, status: 'PENDING', findings: [] }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json(409, { detail: 'busy' })).mockResolvedValueOnce(json(200, cur)))
    expect((await new HttpAiClient('http://x').triggerAnalysis(UID)).status).toBe('PENDING')
  })
})

describe('MockAiClient — chạy giả lập', () => {
  it('bấm chạy → PENDING có tiến độ tăng dần → READY sau SIMULATED_RUN_MS', async () => {
    let t = 1_000_000
    const c = new MockAiClient(() => t)
    expect(await c.getAnalysis(UID)).toBeNull()
    expect((await c.triggerAnalysis(UID)).status).toBe('PENDING')
    t += SIMULATED_RUN_MS / 2
    const mid = await c.getAnalysis(UID)
    expect(mid?.status).toBe('PENDING')
    expect(mid?.progress?.ratio).toBeCloseTo(0.5)
    t += SIMULATED_RUN_MS
    const done = await c.getAnalysis(UID)
    expect(done?.status).toBe('READY')
    expect(done?.study_instance_uid).toBe(UID)
  })
})
