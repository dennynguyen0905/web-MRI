import { useState } from 'react'
import { fetchNeuroViewHealth, isNeuroViewBlockedByHttps, type NeuroViewStatusResponse } from '@/features/studies/api/neuroviewApi'
import { useSystemConfig, type DoubleClickAction } from '@/shared/lib/systemConfig'
import { useToast } from '@/shared/ui/Toast'
import { Button, Checkbox, Input, Select, Tag } from '@/shared/ui/controls'
import { Check, Monitor, Refresh, Settings, Warning } from '@/shared/ui/Icon'

export function AdminSettingsSection() {
  const { config, update, reset } = useSystemConfig()
  const toast = useToast()

  const [defaultPageSize, setDefaultPageSize] = useState(String(config.defaultPageSize))
  const [doubleClickAction, setDoubleClickAction] = useState<DoubleClickAction>(config.doubleClickAction)
  const [autoRefreshSeconds, setAutoRefreshSeconds] = useState(String(config.autoRefreshSeconds))
  const [softLockWarnMinutes, setSoftLockWarnMinutes] = useState(String(config.softLockWarnMinutes))
  const [slaPendingHours, setSlaPendingHours] = useState(String(config.slaPendingHours))
  const [neuroviewBaseUrl, setNeuroviewBaseUrl] = useState(config.neuroviewBaseUrl)
  const [compactTable, setCompactTable] = useState(config.compactTable)

  const [probeBusy, setProbeBusy] = useState(false)
  const [probeResult, setProbeResult] = useState<NeuroViewStatusResponse | null>(null)
  const [probeError, setProbeError] = useState<string | null>(null)

  const save = () => {
    const saved = update({
      defaultPageSize: Number(defaultPageSize) as 10 | 20 | 50,
      doubleClickAction,
      autoRefreshSeconds: Number(autoRefreshSeconds) as 0 | 30 | 60 | 120,
      softLockWarnMinutes: Number(softLockWarnMinutes) || 30,
      slaPendingHours: Number(slaPendingHours) || 4,
      neuroviewBaseUrl: neuroviewBaseUrl.trim(),
      compactTable,
    })
    setNeuroviewBaseUrl(saved.neuroviewBaseUrl)
    toast.success('Đã lưu cấu hình hệ thống', ['Các tham số áp dụng ngay cho Worklist, SLA và kết nối NeuroView AI.'])
  }

  const restoreDefaults = () => {
    const def = reset()
    setDefaultPageSize(String(def.defaultPageSize))
    setDoubleClickAction(def.doubleClickAction)
    setAutoRefreshSeconds(String(def.autoRefreshSeconds))
    setSoftLockWarnMinutes(String(def.softLockWarnMinutes))
    setSlaPendingHours(String(def.slaPendingHours))
    setNeuroviewBaseUrl(def.neuroviewBaseUrl)
    setCompactTable(def.compactTable)
    toast.info('Đã khôi phục cấu hình hệ thống về mặc định')
  }

  const testNeuroView = async () => {
    update({ neuroviewBaseUrl: neuroviewBaseUrl.trim() })
    setProbeBusy(true)
    setProbeError(null)
    try {
      const res = await fetchNeuroViewHealth()
      setProbeResult(res)
      toast.success('Kết nối NeuroView AI thành công', [
        `${res.thietBi === 'cuda' ? 'GPU CUDA' : 'CPU'}: ${res.tenThietBi ?? 'Sẵn sàng'}${res.vramGb ? ` (${res.vramGb} GB VRAM)` : ''}`,
      ])
    } catch (err) {
      setProbeResult(null)
      setProbeError(err instanceof Error ? err.message : 'Không kết nối được NeuroView')
    } finally {
      setProbeBusy(false)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card space-y-4 p-4">
        <div className="flex items-center gap-2 border-b border-line pb-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-50 text-brand-600">
            <Settings size={15} />
          </span>
          <div>
            <h2 className="text-[13px] font-semibold text-ink">Tham số Vận hành Worklist & SLA</h2>
            <p className="text-[11px] text-ink-4">Thay thế hoàn toàn popover cấu hình tĩnh trước đây — lưu bền vững và áp dụng thực tế</p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 text-[12px]">
          <label className="block">
            <div className="mb-1 text-ink-3">Số dòng mặc định / trang Worklist</div>
            <Select
              value={defaultPageSize}
              onChange={e => setDefaultPageSize(e.target.value)}
              options={[
                { value: '10', label: '10 dòng / trang' },
                { value: '20', label: '20 dòng / trang (khuyến nghị)' },
                { value: '50', label: '50 dòng / trang' },
              ]}
            />
          </label>

          <label className="block">
            <div className="mb-1 text-ink-3">Hành vi khi Double-click dòng ca chụp</div>
            <Select
              value={doubleClickAction}
              onChange={e => setDoubleClickAction(e.target.value as DoubleClickAction)}
              options={[
                { value: 'REPORT', label: 'Mở hộp thoại Kết quả / Báo cáo' },
                { value: 'VIEWER', label: 'Mở thẳng Trình xem ảnh NeuroView' },
              ]}
            />
          </label>

          <label className="block">
            <div className="mb-1 text-ink-3">Tự động làm mới Worklist</div>
            <Select
              value={autoRefreshSeconds}
              onChange={e => setAutoRefreshSeconds(e.target.value)}
              options={[
                { value: '0', label: 'Tắt (làm mới thủ công)' },
                { value: '30', label: 'Mỗi 30 giây' },
                { value: '60', label: 'Mỗi 60 giây' },
                { value: '120', label: 'Mỗi 2 phút' },
              ]}
            />
          </label>

          <label className="block">
            <div className="mb-1 text-ink-3">Ngưỡng cảnh báo treo khóa mềm (phút)</div>
            <Input
              type="number"
              min={5}
              max={480}
              value={softLockWarnMinutes}
              onChange={e => setSoftLockWarnMinutes(e.target.value)}
            />
          </label>

          <label className="block">
            <div className="mb-1 text-ink-3">Ngưỡng SLA ca chờ chụp / chưa đọc (giờ)</div>
            <Input
              type="number"
              min={1}
              max={72}
              value={slaPendingHours}
              onChange={e => setSlaPendingHours(e.target.value)}
            />
          </label>

          <div className="flex items-end pb-1">
            <Checkbox
              checked={compactTable}
              onChange={setCompactTable}
              label="Hiển thị bảng mật độ gọn (Compact)"
            />
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-line pt-3">
          <Button variant="ghost" onClick={restoreDefaults}>Khôi phục mặc định</Button>
          <Button onClick={save}>Lưu cấu hình hệ thống</Button>
        </div>
      </div>

      <div className="card space-y-4 p-4">
        <div className="flex items-center gap-2 border-b border-line pb-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-50 text-brand-600">
            <Monitor size={15} />
          </span>
          <div>
            <h2 className="text-[13px] font-semibold text-ink">Cấu hình Kết nối NeuroView AI & DICOM Viewer</h2>
            <p className="text-[11px] text-ink-4">Cổng nạp ảnh MRI đa chuỗi xung và suy luận mô hình phân vùng u não 3D GPU cục bộ</p>
          </div>
        </div>

        <div className="space-y-3 text-[12px]">
          <label className="block">
            <div className="mb-1 text-ink-3">Địa chỉ máy chủ NeuroView (mặc định http://127.0.0.1:8899)</div>
            <Input
              value={neuroviewBaseUrl}
              placeholder="http://127.0.0.1:8899"
              onChange={e => setNeuroviewBaseUrl(e.target.value)}
            />
          </label>

          {isNeuroViewBlockedByHttps() && (
            <p className="text-[11.5px] text-ink-4">
              Trang đang mở bằng https nên việc kiểm tra đi qua backend RIS, tới địa chỉ đặt trên máy chủ chứ không phải địa chỉ ở ô trên.
            </p>
          )}

          <div className="flex items-center gap-2">
            <Button variant="outline" icon={<Refresh size={12} />} onClick={() => void testNeuroView()} disabled={probeBusy}>
              {probeBusy ? 'Đang kiểm tra kết nối…' : 'Kiểm tra kết nối & Phần cứng GPU'}
            </Button>
            <Button onClick={save}>Áp dụng URL</Button>
          </div>

          {probeResult && (
            <div className="rounded-md border border-[#b7e4cd] bg-[#f3faf7] p-3 text-[12px]">
              <div className="flex items-center gap-1.5 font-semibold text-[#03543f]">
                <Check size={14} /> Kết nối thành công tới NeuroView AI
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Tag tone="green">{probeResult.sanSang ? 'Mô hình SegResNet 3D sẵn sàng' : 'Chưa sẵn sàng'}</Tag>
                <Tag tone="blue">{probeResult.thietBi === 'cuda' ? 'CUDA GPU' : 'CPU'}</Tag>
                {probeResult.vramGb != null && <Tag tone="gray">{probeResult.vramGb} GB VRAM</Tag>}
              </div>
              {probeResult.tenThietBi && (
                <div className="mt-1 text-[11.5px] text-ink-2">Thiết bị: {probeResult.tenThietBi}</div>
              )}
            </div>
          )}

          {probeError && (
            <div className="flex items-start gap-2 rounded-md border border-[#f7cfcf] bg-[#fdf2f2] p-3 text-[11.5px] text-[#9b1c1c]">
              <Warning size={14} className="mt-0.5 shrink-0" />
              <div>{probeError}</div>
            </div>
          )}

          <div className="rounded-md border border-line bg-[#fafbfc] p-3 text-[11.5px] leading-relaxed text-ink-3">
            <strong className="text-ink-2">Kiến trúc tích hợp bảo toàn:</strong> Nút <em>Xem ảnh</em> trên RIS trỏ tới{' '}
            <code className="font-mono text-ink">/mo-ca?uid=&lt;StudyInstanceUID&gt;</code>; đường dẫn gốc{' '}
            <code className="font-mono text-ink">/</code> của NeuroView giữ nguyên <code>HomeRedirectRoute</code> gốc không thay đổi.
          </div>
        </div>
      </div>
    </div>
  )
}
