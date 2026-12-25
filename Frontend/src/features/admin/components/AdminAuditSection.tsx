import { useCallback, useEffect, useState } from 'react'
import { saveBlob } from '@/features/printing/api/printApi'
import { ApiError } from '@/shared/api/http'
import { formatDateTime } from '@/shared/lib/format'
import type { AdminUser, AuditAction, AuditEntityType, AuditLogEntry, Page } from '@/shared/lib/types'
import { useToast } from '@/shared/ui/Toast'
import { Button, EmptyState, Input, Modal, Select, Tag } from '@/shared/ui/controls'
import { Download, Eye, FileText, Refresh } from '@/shared/ui/Icon'
import { fetchAuditLogs } from '../api/adminApi'

interface Props {
  users: AdminUser[]
}

const ACTIONS: AuditAction[] = [
  'LOGIN', 'LOGIN_FAILED', 'ACCESS_DENIED', 'CREATE', 'UPDATE', 'STATUS_CHANGE',
  'VIEW_IMAGE', 'UPLOAD_IMAGE', 'PRINT', 'EXPORT', 'READ', 'DELETE',
]

const ENTITIES: AuditEntityType[] = [
  'APP_USER', 'PATIENT', 'IMAGING_ORDER', 'STUDY', 'REPORT',
  'IDENTITY_CONFLICT', 'BED_ASSIGNMENT', 'CLINICAL_SNAPSHOT', 'AUDIT_LOG',
]

function actionTone(action: AuditAction): 'red' | 'green' | 'blue' | 'amber' | 'gray' {
  if (action === 'LOGIN_FAILED' || action === 'ACCESS_DENIED' || action === 'DELETE') return 'red'
  if (action === 'CREATE') return 'green'
  if (action === 'STATUS_CHANGE' || action === 'VIEW_IMAGE') return 'blue'
  if (action === 'UPDATE' || action === 'EXPORT' || action === 'PRINT') return 'amber'
  return 'gray'
}

function prettyJson(raw: string | null): string {
  if (!raw) return '—'
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

export function AdminAuditSection({ users }: Props) {
  const toast = useToast()
  const [actorUserId, setActorUserId] = useState('')
  const [action, setAction] = useState('')
  const [entityType, setEntityType] = useState('')
  const [patientId, setPatientId] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<Page<AuditLogEntry> | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detail, setDetail] = useState<AuditLogEntry | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetchAuditLogs({
        actorUserId: actorUserId ? Number(actorUserId) : null,
        action: (action || '') as AuditAction | '',
        entityType: (entityType || '') as AuditEntityType | '',
        patientId: patientId.trim() ? Number(patientId.trim()) : null,
        page,
        pageSize: 20,
      })
      setData(res)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [actorUserId, action, entityType, patientId, page])

  useEffect(() => {
    void load()
  }, [load])

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / 20))

  const exportCsv = () => {
    if (items.length === 0) {
      toast.warning('Không có dữ liệu để xuất')
      return
    }
    const esc = (v: unknown) => {
      const s = v == null ? '' : String(v)
      return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s
    }
    const headers = ['ID', 'Thời gian', 'Tài khoản', 'Hành động', 'Đối tượng', 'ID đối tượng', 'ID bệnh nhân', 'IP', 'Trước', 'Sau']
    const rows = items.map(e => [
      e.id, e.occurredAt, e.actorUsername, e.action, e.entityType,
      e.entityId ?? '', e.patientId ?? '', e.ipAddress ?? '', e.beforeValue ?? '', e.afterValue ?? '',
    ])
    const csv = `\uFEFF${[headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\r\n')}\r\n`
    saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `nhat-ky-kiem-toan_${new Date().toISOString().slice(0, 10)}.csv`)
    toast.success(`Đã xuất ${items.length} dòng nhật ký kiểm toán ra CSV`)
  }

  return (
    <div className="space-y-3">
      <div className="card overflow-hidden">
        <div className="grid gap-2 border-b border-line bg-[#fafbfc] p-3 sm:grid-cols-2 lg:grid-cols-6">
          <Select
            value={actorUserId}
            onChange={e => { setActorUserId(e.target.value); setPage(1) }}
            placeholder="Tất cả người thao tác"
            options={users.map(u => ({ value: String(u.id), label: `${u.username} — ${u.fullName}` }))}
          />
          <Select
            value={action}
            onChange={e => { setAction(e.target.value); setPage(1) }}
            placeholder="Tất cả hành động"
            options={ACTIONS.map(a => ({ value: a, label: a }))}
          />
          <Select
            value={entityType}
            onChange={e => { setEntityType(e.target.value); setPage(1) }}
            placeholder="Tất cả đối tượng"
            options={ENTITIES.map(t => ({ value: t, label: t }))}
          />
          <Input
            type="number"
            placeholder="Lọc theo ID bệnh nhân…"
            value={patientId}
            onChange={e => { setPatientId(e.target.value); setPage(1) }}
          />
          <Button variant="ghost" icon={<Refresh size={12} />} onClick={() => void load()} disabled={loading}>
            Làm mới
          </Button>
          <Button variant="outline" icon={<Download size={12} />} onClick={exportCsv}>
            Xuất CSV trang này
          </Button>
        </div>

        {error && (
          <div className="m-3 rounded-md border border-[#f7cfcf] bg-[#fdf2f2] px-3 py-2 text-[12px] text-[#9b1c1c]">
            {error}
          </div>
        )}

        {items.length === 0 && !loading ? (
          <EmptyState
            icon={<FileText size={16} />}
            title="Không có dòng nhật ký kiểm toán nào khớp bộ lọc"
            hint="Nhật ký kiểm toán (audit_log) là bảng chỉ ghi thêm (append-only) lưu toàn bộ truy cập và thay đổi dữ liệu."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-line bg-[#f8fafc] text-[11px] font-semibold uppercase text-ink-3">
                  <th className="px-3 py-2">Thời gian</th>
                  <th className="px-3 py-2">Người thao tác</th>
                  <th className="px-3 py-2">Hành động</th>
                  <th className="px-3 py-2">Đối tượng</th>
                  <th className="px-3 py-2">ID BN</th>
                  <th className="px-3 py-2">IP</th>
                  <th className="px-3 py-2 text-right">Chi tiết JSON</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map(entry => (
                  <tr key={entry.id} className="hover:bg-line-soft/50">
                    <td className="px-3 py-2 font-mono text-[11px] text-ink-3">{formatDateTime(entry.occurredAt)}</td>
                    <td className="px-3 py-2 font-semibold text-ink">{entry.actorUsername}</td>
                    <td className="px-3 py-2"><Tag tone={actionTone(entry.action)}>{entry.action}</Tag></td>
                    <td className="px-3 py-2 font-mono text-[11.5px] text-ink-2">
                      {entry.entityType}{entry.entityId != null ? ` #${entry.entityId}` : ''}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11.5px] text-ink-3">{entry.patientId ?? '—'}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-ink-4">{entry.ipAddress ?? '—'}</td>
                    <td className="px-3 py-2 text-right">
                      <Button variant="ghost" icon={<Eye size={12} />} onClick={() => setDetail(entry)}>
                        Xem trước/sau
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-line bg-[#fafbfc] px-3 py-2 text-[11.5px] text-ink-3">
          <span>Tổng cộng <strong>{total}</strong> bản ghi kiểm toán · Trang {page}/{totalPages}</span>
          <div className="flex gap-1.5">
            <Button variant="ghost" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>Trang trước</Button>
            <Button variant="ghost" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>Trang sau</Button>
          </div>
        </div>
      </div>

      {detail && (
        <Modal
          open
          onClose={() => setDetail(null)}
          title={`Chi tiết bản ghi kiểm toán #${detail.id}`}
          icon={<FileText size={15} className="text-brand-600" />}
          width={680}
          footer={<Button onClick={() => setDetail(null)}>Đóng</Button>}
        >
          <div className="space-y-3 text-[12px]">
            <div className="grid gap-2 rounded-md border border-line bg-[#fafbfc] p-3 sm:grid-cols-3">
              <div><span className="text-ink-4">Tài khoản:</span> <strong className="text-ink">{detail.actorUsername}</strong></div>
              <div><span className="text-ink-4">Hành động:</span> <Tag tone={actionTone(detail.action)}>{detail.action}</Tag></div>
              <div><span className="text-ink-4">IP:</span> <span className="font-mono text-ink-2">{detail.ipAddress ?? '—'}</span></div>
              <div><span className="text-ink-4">Đối tượng:</span> <span className="font-mono text-ink-2">{detail.entityType} #{detail.entityId ?? '—'}</span></div>
              <div><span className="text-ink-4">ID Bệnh nhân:</span> <span className="font-mono text-ink-2">{detail.patientId ?? '—'}</span></div>
              <div><span className="text-ink-4">Thời điểm:</span> <span className="font-mono text-ink-2">{formatDateTime(detail.occurredAt)}</span></div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase text-ink-3">Giá trị trước (before_value)</div>
                <pre className="max-h-64 overflow-auto rounded-md border border-line bg-[#f8fafc] p-2.5 font-mono text-[11px] text-ink-2">
                  {prettyJson(detail.beforeValue)}
                </pre>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-semibold uppercase text-ink-3">Giá trị sau (after_value)</div>
                <pre className="max-h-64 overflow-auto rounded-md border border-brand-200 bg-brand-50/40 p-2.5 font-mono text-[11px] text-ink">
                  {prettyJson(detail.afterValue)}
                </pre>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
