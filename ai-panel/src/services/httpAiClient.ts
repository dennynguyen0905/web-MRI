import type { AiService } from './aiService'
import { AiRequestRejectedError, AiServiceUnavailableError } from './aiService'
import type { AiAnalysis, AiEligibility } from '@/types/aiAnalysis'

/**
 * Địa chỉ dịch vụ suy luận cục bộ (`inference-server/`, chạy GPU của máy này). Mặc định chỉ là
 * loopback — dịch vụ KHÔNG được mở ra mạng (AGENTS.md mục 3). Đổi bằng `VITE_AI_API_URL`.
 */
export const DEFAULT_AI_API_URL = 'http://127.0.0.1:8050'

export interface AiHealth {
  status: string
  cuda_available: boolean
  gpu: string | null
  gpu_memory_gb: number | null
  model_found: boolean
  model_loaded: boolean
  pacs_reachable: boolean
}

export interface AiStudyListItem {
  study_instance_uid: string
  description: string
  series_count: number
  eligible: boolean
  reason: string | null
  ai_status: string
}

/**
 * `AiService` thật: gọi AI Backend cục bộ qua `fetch` (AI Panel chạy trong trình duyệt/OHIF nên
 * không có cách nào khác). Chỉ đọc/ghi theo `StudyInstanceUID` — không gọi RIS, không gọi MySQL.
 */
export class HttpAiClient implements AiService {
  private readonly base: string

  constructor(baseUrl: string = import.meta.env.VITE_AI_API_URL ?? DEFAULT_AI_API_URL) {
    this.base = baseUrl.replace(/\/+$/, '')
  }

  async getAnalysis(uid: string, signal?: AbortSignal): Promise<AiAnalysis | null> {
    const res = await this.request(`/api/ai/studies/${encodeURIComponent(uid)}/analysis`, { signal })
    if (res.status === 404) return null // NOT_TRIGGERED: chưa có lượt xử lý nào
    if (!res.ok) throw new AiServiceUnavailableError(`Dịch vụ AI trả lỗi ${res.status}`)
    return (await res.json()) as AiAnalysis
  }

  async getEligibility(uid: string, signal?: AbortSignal): Promise<AiEligibility> {
    const res = await this.request(`/api/ai/studies/${encodeURIComponent(uid)}/eligibility`, { signal })
    if (!res.ok) throw new AiServiceUnavailableError(`Dịch vụ AI trả lỗi ${res.status}`)
    return (await res.json()) as AiEligibility
  }

  async triggerAnalysis(uid: string, opts: { force?: boolean; signal?: AbortSignal } = {}): Promise<AiAnalysis> {
    const q = opts.force ? '?force=true' : ''
    const res = await this.request(`/api/ai/studies/${encodeURIComponent(uid)}/analysis${q}`, {
      method: 'POST',
      signal: opts.signal,
    })
    if (res.status === 409) {
      // Đã có một lượt đang chạy cho ca này — không phải lỗi, chỉ là đọc lại trạng thái hiện tại.
      const cur = await this.getAnalysis(uid, opts.signal)
      if (cur) return cur
    }
    if (res.status === 422 || res.status === 409) throw new AiRequestRejectedError(await detailOf(res))
    if (!res.ok) throw new AiServiceUnavailableError(`Dịch vụ AI trả lỗi ${res.status}`)
    return (await res.json()) as AiAnalysis
  }

  // --- Ngoài `AiService`: chỉ DemoApp dùng để chọn ca và hiện trạng thái GPU -------------------

  async health(signal?: AbortSignal): Promise<AiHealth> {
    const res = await this.request('/health', { signal })
    if (!res.ok) throw new AiServiceUnavailableError(`Dịch vụ AI trả lỗi ${res.status}`)
    return (await res.json()) as AiHealth
  }

  async listStudies(signal?: AbortSignal): Promise<AiStudyListItem[]> {
    const res = await this.request('/api/ai/studies', { signal })
    if (!res.ok) throw new AiServiceUnavailableError(`Dịch vụ AI trả lỗi ${res.status}`)
    return (await res.json()) as AiStudyListItem[]
  }

  private async request(path: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(`${this.base}${path}`, init)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err
      // fetch chỉ throw TypeError khi không có phản hồi nào (offline, từ chối kết nối, CORS).
      throw new AiServiceUnavailableError()
    }
  }
}

async function detailOf(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: unknown }
    if (typeof body.detail === 'string') return body.detail
  } catch {
    /* thân phản hồi không phải JSON */
  }
  return 'AI không chạy được cho ca này.'
}
