import { useCallback, useEffect, useMemo, useState } from 'react'
import { AiPanel } from './components/AiPanel'
import { MockAiClient, DEMO_STUDY_UIDS } from './services/mockAiClient'
import { HttpAiClient, type AiHealth, type AiStudyListItem } from './services/httpAiClient'
import { createWindowOpenerRisBridge, type RisBridge } from './integration/risBridge'

/**
 * Khung minh hoạ NGOÀI OHIF thật (vì gói này là component độc lập — xem README.md). Chỉ dùng để
 * chạy `npm run dev` xem trước AI Panel; không phải một phần giao nộp vào OHIF.
 *
 * Hai nguồn dữ liệu:
 *  - "Mô phỏng": 5 trạng thái từ fixture JSON qua `MockAiClient` (không cần GPU/PACS).
 *  - "AI cục bộ (GPU)": `HttpAiClient` gọi `inference-server/` — lấy ca từ Orthanc thật, chạy model
 *    trên GPU của máy này, ghi DICOM SEG ngược vào PACS.
 */
const CASES: { key: keyof typeof DEMO_STUDY_UIDS; label: string }[] = [
  { key: 'NOT_TRIGGERED', label: '1. Chưa xử lý' },
  { key: 'PENDING', label: '2. Đang phân tích' },
  { key: 'READY', label: '3. Có gợi ý AI' },
  { key: 'FAILED', label: '4. AI lỗi' },
  { key: 'TIMEOUT', label: '5. Không phản hồi' },
]

type Source = 'fixture' | 'local'

export function DemoApp() {
  const [source, setSource] = useState<Source>('fixture')
  const [caseKey, setCaseKey] = useState<keyof typeof DEMO_STUDY_UIDS>('NOT_TRIGGERED')
  const [previouslyReviewed, setPreviouslyReviewed] = useState(false)
  const [log, setLog] = useState<string[]>([])

  const mockClient = useMemo(() => new MockAiClient(), [])
  const httpClient = useMemo(() => new HttpAiClient(), [])
  const [localUid, setLocalUid] = useState<string | null>(null)
  const [studies, setStudies] = useState<AiStudyListItem[] | null>(null)
  const [health, setHealth] = useState<AiHealth | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  const loadLocal = useCallback(async () => {
    setLocalError(null)
    try {
      const [h, s] = await Promise.all([httpClient.health(), httpClient.listStudies()])
      setHealth(h)
      setStudies(s)
      setLocalUid(cur => cur ?? s.find(x => x.eligible)?.study_instance_uid ?? s[0]?.study_instance_uid ?? null)
    } catch {
      setHealth(null)
      setStudies(null)
      setLocalError('Không nối được dịch vụ AI cục bộ. Bật bằng inference-server/run.ps1.')
    }
  }, [httpClient])

  useEffect(() => {
    if (source === 'local') void loadLocal()
  }, [source, loadLocal])

  // Bọc RisBridge thật để hiện lại kết quả handoff/audit ra "Nhật ký tích hợp" bên dưới — minh
  // hoạ đúng hành vi thật (thử postMessage → window.opener null trong demo này → rơi về
  // clipboard fallback, xem integration/risBridge.ts) mà không cần một tab RIS thật.
  const risBridge: RisBridge = useMemo(() => {
    const base = createWindowOpenerRisBridge(window.location.origin)
    return {
      async sendDraftToReportForm(payload) {
        const result = await base.sendDraftToReportForm(payload)
        setLog(l => [...l, `[handoff] action=${payload.action} channel=${result.channel} → ${result.message}`])
        return result
      },
      logAiAction(action, detail) {
        const result = base.logAiAction(action, detail)
        setLog(l => [...l, `[audit] ${action} study_instance_uid=${detail.study_instance_uid} channel=${result.channel} → ${result.message}`])
        return result
      },
    }
  }, [])

  const studyInstanceUid = source === 'fixture' ? DEMO_STUDY_UIDS[caseKey] : localUid
  const aiService = source === 'fixture' ? mockClient : httpClient

  return (
    <div className="demo-shell">
      <div className="demo-main">
        <div className="hint">
          Khung xem ảnh và thanh công cụ OHIF thật KHÔNG thuộc phạm vi code của nhiệm vụ này
          (doc/11-ai-design.md mục 5 — "không vẽ lại viewer OHIF"). Vùng này chỉ để lấy chỗ nhìn
          AI Panel tách biệt khỏi khung tối của toàn trang, giống vùng viewport thật.
        </div>
      </div>
      <div className="demo-side">
        <div className="demo-switch">
          <span className="lbl">Nguồn dữ liệu (chỉ để xem trước — không phải UI thật)</span>
          <button className={source === 'fixture' ? 'active' : ''} onClick={() => setSource('fixture')}>
            Mô phỏng (fixture, không cần GPU)
          </button>
          <button className={source === 'local' ? 'active' : ''} onClick={() => setSource('local')}>
            AI cục bộ — chạy model trên GPU
          </button>
        </div>

        {source === 'fixture' ? (
          <div className="demo-switch">
            <span className="lbl">Demo trạng thái</span>
            {CASES.map(c => (
              <button key={c.key} className={c.key === caseKey ? 'active' : ''} onClick={() => setCaseKey(c.key)}>
                {c.label}
              </button>
            ))}
            <label>
              <input
                type="checkbox"
                checked={previouslyReviewed}
                onChange={e => setPreviouslyReviewed(e.target.checked)}
              />
              Giả lập T9 (ca đã đọc trước — chỉ áp dụng cho "Có gợi ý AI")
            </label>
          </div>
        ) : (
          <div className="demo-switch">
            <span className="lbl">
              {health
                ? `${health.cuda_available ? `GPU: ${health.gpu} (${health.gpu_memory_gb} GB)` : 'KHÔNG thấy GPU — sẽ chạy CPU'} · PACS ${health.pacs_reachable ? 'nối được' : 'KHÔNG nối được'} · model ${health.model_found ? (health.model_loaded ? 'đã nạp' : 'sẵn sàng') : 'THIẾU file .pt'}`
                : (localError ?? 'Đang kết nối dịch vụ AI…')}
            </span>
            {studies?.length === 0 && <span className="lbl">PACS chưa có ca nào.</span>}
            {studies?.map(s => (
              <button
                key={s.study_instance_uid}
                className={s.study_instance_uid === localUid ? 'active' : ''}
                onClick={() => setLocalUid(s.study_instance_uid)}
                title={s.reason ?? undefined}
              >
                {s.description || s.study_instance_uid.slice(-12)} · {s.eligible ? 'đủ 4 chuỗi' : 'không chạy được'} · {s.ai_status}
              </button>
            ))}
            <button onClick={() => void loadLocal()}>↻ Tải lại danh sách ca</button>
          </div>
        )}

        {studyInstanceUid ? (
          <AiPanel
            key={`${source}:${studyInstanceUid}`}
            studyInstanceUid={studyInstanceUid}
            aiService={aiService}
            risBridge={risBridge}
            previouslyReviewed={source === 'fixture' && caseKey === 'READY' && previouslyReviewed}
          />
        ) : (
          <div className="demo-switch">
            <span className="lbl">Chọn một ca ở trên để mở AI Panel.</span>
          </div>
        )}

        <div className="demo-log">
          <div className="lbl">Nhật ký tích hợp (handoff + audit)</div>
          {log.length === 0 ? '— chưa có hành động nào —' : log.join('\n')}
        </div>
      </div>
    </div>
  )
}
