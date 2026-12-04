import type { AiService } from './aiService'
import type { AiAnalysis, AiEligibility } from '@/types/aiAnalysis'
import pendingFixture from './fixtures/pending.json'
import readyFixture from './fixtures/ready.json'
import failedFixture from './fixtures/failed.json'
import timeoutFixture from './fixtures/timeout.json'

const SIMULATED_LATENCY_MS = 300
/** Thời gian "chạy AI" giả lập sau khi bấm nút — chỉ để demo thanh tiến độ, không phải số đo thật. */
export const SIMULATED_RUN_MS = 6000

const FIXTURES: Record<string, AiAnalysis> = {
  [pendingFixture.study_instance_uid]: pendingFixture as AiAnalysis,
  [readyFixture.study_instance_uid]: readyFixture as AiAnalysis,
  [failedFixture.study_instance_uid]: failedFixture as AiAnalysis,
  [timeoutFixture.study_instance_uid]: timeoutFixture as AiAnalysis,
}

/**
 * `study_instance_uid` demo cho mỗi trong 5 `ai_status` — dùng ở DemoApp.tsx để lắp đủ 5 trạng
 * thái. `NOT_TRIGGERED` không có fixture (đúng ngữ nghĩa "chưa có lượt xử lý AI nào") nên bất kỳ
 * UID không nằm trong FIXTURES đều trả `null`.
 */
export const DEMO_STUDY_UIDS = {
  NOT_TRIGGERED: '1.2.826.0.1.3680043.8.498.90000000',
  PENDING: pendingFixture.study_instance_uid,
  READY: readyFixture.study_instance_uid,
  FAILED: failedFixture.study_instance_uid,
  TIMEOUT: timeoutFixture.study_instance_uid,
} as const

/**
 * Đọc từ fixture JSON tĩnh. Từ khi có `HttpAiClient` (suy luận GPU cục bộ) lớp này chỉ còn để demo
 * 5 trạng thái và chạy test không cần GPU. Bấm "Chạy phân tích AI" sẽ giả lập một lượt chạy
 * `SIMULATED_RUN_MS` ms rồi trả fixture READY — KHÔNG chạy model nào.
 */
export class MockAiClient implements AiService {
  /** uid → lúc bắt đầu chạy giả lập. */
  private readonly runs = new Map<string, number>()

  constructor(private readonly now: () => number = Date.now) {}

  async getAnalysis(studyInstanceUid: string, signal?: AbortSignal): Promise<AiAnalysis | null> {
    await delay(SIMULATED_LATENCY_MS, signal)
    const startedAt = this.runs.get(studyInstanceUid)
    if (startedAt !== undefined) {
      const elapsed = this.now() - startedAt
      if (elapsed >= SIMULATED_RUN_MS) {
        return { ...readyFixture, study_instance_uid: studyInstanceUid } as AiAnalysis
      }
      return this.pendingAt(studyInstanceUid, elapsed / SIMULATED_RUN_MS)
    }
    return FIXTURES[studyInstanceUid] ?? null
  }

  async getEligibility(_studyInstanceUid: string, signal?: AbortSignal): Promise<AiEligibility> {
    await delay(SIMULATED_LATENCY_MS, signal)
    return { eligible: true, reason: null }
  }

  async triggerAnalysis(studyInstanceUid: string, opts: { force?: boolean; signal?: AbortSignal } = {}): Promise<AiAnalysis> {
    await delay(SIMULATED_LATENCY_MS, opts.signal)
    this.runs.set(studyInstanceUid, this.now())
    return this.pendingAt(studyInstanceUid, 0)
  }

  private pendingAt(uid: string, ratio: number): AiAnalysis {
    return {
      ...pendingFixture,
      study_instance_uid: uid,
      progress: { step: 'mo_phong', ratio, message: 'Đang giả lập chạy AI (không có model thật)…' },
    } as AiAnalysis
  }
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const id = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(id)
      reject(new DOMException('Aborted', 'AbortError'))
    })
  })
}
