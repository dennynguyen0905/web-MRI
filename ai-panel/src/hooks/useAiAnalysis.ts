import { useCallback, useEffect, useRef, useState } from 'react'
import type { AiService } from '@/services/aiService'
import { AiRequestRejectedError, AiServiceUnavailableError } from '@/services/aiService'
import type { AiAnalysis, AiEligibility } from '@/types/aiAnalysis'

/** Chu kỳ hỏi lại tiến độ — CHỈ chạy sau khi chính bác sĩ bấm "Chạy phân tích AI" trong phiên này. */
export const POLL_INTERVAL_MS = 2000

export interface UseAiAnalysisResult {
  /** `undefined` = đang tải lần đầu, `null` = NOT_TRIGGERED, object = có bản ghi ai_analysis. */
  analysis: AiAnalysis | null | undefined
  loading: boolean
  /** Không nối được AI Backend (khác `FAILED`): panel hiện trạng thái riêng, không giả vờ "chưa xử lý". */
  unavailable: boolean
  /** Chỉ có khi `analysis === null` — ca đủ 4 chuỗi để chạy AI chưa. */
  eligibility: AiEligibility | null
  /** Đang gửi yêu cầu chạy AI. */
  triggering: boolean
  /** Lý do AI Backend từ chối yêu cầu chạy (câu tiếng Việt), nếu có. */
  triggerError: string | null
  /** Đang tự hỏi lại tiến độ mỗi POLL_INTERVAL_MS (chỉ sau khi bác sĩ bấm chạy trong phiên này). */
  watching: boolean
  /** Gọi lại trạng thái — nút "Làm mới" ở PENDING. */
  refresh: () => void
  /** Bác sĩ bấm "Chạy phân tích AI" / "Thử phân tích lại". */
  trigger: (opts?: { force?: boolean }) => Promise<void>
}

/** Lấy kết quả AI theo StudyInstanceUID đang mở trong OHIF (mục B của nhiệm vụ). */
export function useAiAnalysis(studyInstanceUid: string, aiService: AiService): UseAiAnalysisResult {
  const [analysis, setAnalysis] = useState<AiAnalysis | null | undefined>(undefined)
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [eligibility, setEligibility] = useState<AiEligibility | null>(null)
  const [triggering, setTriggering] = useState(false)
  const [triggerError, setTriggerError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)
  // true sau khi bác sĩ bấm chạy trong phiên này → được phép tự hỏi lại tiến độ.
  const [watching, setWatching] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const refresh = useCallback(() => setNonce(n => n + 1), [])

  // Đổi ca → xoá sạch trạng thái của ca cũ, kể cả cờ "đang theo dõi".
  useEffect(() => {
    setWatching(false)
    setTriggerError(null)
    setEligibility(null)
  }, [studyInstanceUid, aiService])

  useEffect(() => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    aiService
      .getAnalysis(studyInstanceUid, controller.signal)
      .then(async result => {
        if (controller.signal.aborted) return
        setUnavailable(false)
        setAnalysis(result)
        if (result === null) {
          const e = await aiService.getEligibility(studyInstanceUid, controller.signal)
          if (!controller.signal.aborted) setEligibility(e)
        } else {
          setEligibility(null)
        }
      })
      .catch(err => {
        if (controller.signal.aborted) return
        if (err instanceof AiServiceUnavailableError) {
          setUnavailable(true)
          setAnalysis(null)
          setEligibility(null)
          return
        }
        // Lỗi khác (tải/kết nối) — KHÔNG phải ai_status = FAILED (đó nằm trong `analysis.status`).
        console.error('useAiAnalysis: không tải được kết quả AI', err)
        setAnalysis(null)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [studyInstanceUid, aiService, nonce])

  // Tự hỏi lại tiến độ trong lúc PENDING — chỉ khi chính bác sĩ vừa bấm chạy (doc/11 mục 5.2.3
  // không muốn poll liên tục khi mở ca đã PENDING sẵn; ở đó vẫn dùng nút "Làm mới").
  const status = analysis?.status
  useEffect(() => {
    if (!watching) return
    if (status !== 'PENDING') {
      if (status !== undefined) setWatching(false) // xong (READY/FAILED/TIMEOUT) → thôi theo dõi
      return
    }
    const id = setTimeout(refresh, POLL_INTERVAL_MS)
    return () => clearTimeout(id)
  }, [watching, status, analysis, refresh])

  const trigger = useCallback(
    async (opts?: { force?: boolean }) => {
      setTriggering(true)
      setTriggerError(null)
      try {
        const started = await aiService.triggerAnalysis(studyInstanceUid, { force: opts?.force })
        setUnavailable(false)
        setAnalysis(started)
        setEligibility(null)
        setWatching(started.status === 'PENDING')
      } catch (err) {
        if (err instanceof AiRequestRejectedError) setTriggerError(err.message)
        else if (err instanceof AiServiceUnavailableError) setUnavailable(true)
        else {
          console.error('useAiAnalysis: không gửi được yêu cầu chạy AI', err)
          setTriggerError('Không gửi được yêu cầu chạy AI.')
        }
      } finally {
        setTriggering(false)
      }
    },
    [aiService, studyInstanceUid],
  )

  return { analysis, loading, unavailable, eligibility, triggering, triggerError, watching, refresh, trigger }
}
