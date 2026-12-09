import { useEffect, useMemo, useRef, useState } from 'react'
import { ApiError } from '@/shared/api/http'
import { can, deniedReason } from '@/shared/lib/auth'
import type { AppUser, StudyStatus, WorklistRow } from '@/shared/lib/types'
import { StatusChip } from '@/shared/ui/StatusChip'
import { Button, Input, Modal, cx } from '@/shared/ui/controls'
import { useToast } from '@/shared/ui/Toast'
import { Check, ChevronUp, Folder, Refresh, Warning } from '@/shared/ui/Icon'
import {
  browseLocalFolders,
  fetchNeuroViewStatus,
  getNeuroViewBaseUrl,
  pollRisCaseIngest,
  startRisCaseIngest,
  surveyLocalCaseFolder,
  type LocalFolderItem,
  type LocalFolderShortcut,
  type NeuroViewStatusResponse,
  type SurveyCaseFolderResponse,
} from '../api/neuroviewApi'
import { transitionStudy, updateStudy } from '../api/studiesApi'

const SEQUENCE_ORDER: ('t1n' | 't1c' | 't2w' | 't2f')[] = ['t1n', 't1c', 't2w', 't2f']
const SEQUENCE_LABEL: Record<string, string> = {
  t1n: 'T1',
  t1c: 'T1 sau tiêm thuốc',
  t2w: 'T2',
  t2f: 'T2 FLAIR',
}

interface Props {
  open: boolean
  onClose: () => void
  row: WorklistRow | null
  user: AppUser
  onIngested: (nextStatus?: StudyStatus) => void
}

/**
 * Hộp thoại nghiệp vụ "Nạp ảnh chụp vào hồ sơ bệnh nhân" (phân quyền `study.markReceived`: KTV / Admin).
 *
 * Duyệt trực tiếp thư mục dữ liệu MRI trên máy local qua máy chủ NeuroView (`http://127.0.0.1:8899`),
 * chuẩn hóa 4 chuỗi xung vào kho hồ sơ, gán `study_instance_uid` thật vào ca chụp và tự động chuyển
 * `SCHEDULED -> UNREAD` (T2) để bác sĩ chẩn đoán hình ảnh mở xem ảnh mới ngay trên trang chính.
 */
export function IngestStudyImageModal({ open, onClose, row, user, onIngested }: Props) {
  const toast = useToast()
  const allowed = can(user, 'study.markReceived')

  const [currentDir, setCurrentDir] = useState('')
  const [parentDir, setParentDir] = useState('')
  const [pathInput, setPathInput] = useState('')
  const [filterText, setFilterText] = useState('')
  const [folders, setFolders] = useState<LocalFolderItem[]>([])
  const [shortcuts, setShortcuts] = useState<LocalFolderShortcut[]>([])
  const [dirMeta, setDirMeta] = useState<{ nii: number; dcm: number }>({ nii: 0, dcm: 0 })
  const [loadingDir, setLoadingDir] = useState(false)

  const [selectedPath, setSelectedPath] = useState('')
  const [surveying, setSurveying] = useState(false)
  const [survey, setSurvey] = useState<SurveyCaseFolderResponse | null>(null)
  const [nvStatus, setNvStatus] = useState<NeuroViewStatusResponse | null>(null)

  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ pct: number; text: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cancelledRef = useRef(false)
  const surveyReqIdRef = useRef(0)

  const runSurvey = async (targetPath: string) => {
    const clean = targetPath.trim()
    if (!clean) return
    const reqId = ++surveyReqIdRef.current
    setSelectedPath(clean)
    setSurveying(true)
    setSurvey(null)
    setError(null)
    try {
      const res = await surveyLocalCaseFolder(clean)
      if (surveyReqIdRef.current !== reqId) return
      setSurvey(res)
    } catch (err) {
      if (surveyReqIdRef.current !== reqId) return
      setError(err instanceof Error ? err.message : 'Không khảo sát được thư mục dữ liệu.')
    } finally {
      if (surveyReqIdRef.current === reqId) setSurveying(false)
    }
  }

  const loadDirectory = async (path = '', autoSurveyLeaf = false) => {
    setLoadingDir(true)
    setError(null)
    try {
      const res = await browseLocalFolders(path)
      setCurrentDir(res.hien_tai)
      setParentDir(res.cha || '')
      setPathInput(res.hien_tai)
      setFolders(res.thu_muc_con || [])
      if (res.goi_y?.length) setShortcuts(res.goi_y)
      const nii = res.so_tep_nii ?? 0
      const dcm = res.so_tep_dcm ?? 0
      setDirMeta({ nii, dcm })
      setFilterText('')
      if (autoSurveyLeaf && (nii >= 4 || dcm >= 10 || (res.thu_muc_con?.length ?? 0) <= 6)) {
        void runSurvey(res.hien_tai)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đọc được danh sách thư mục cục bộ.')
    } finally {
      setLoadingDir(false)
    }
  }

  useEffect(() => {
    if (!open || !row) return
    cancelledRef.current = false
    setSelectedPath('')
    setSurvey(null)
    setProgress(null)
    setError(null)
    setBusy(false)
    void fetchNeuroViewStatus().then(setNvStatus).catch(() => setNvStatus(null))
    void loadDirectory('')
    return () => {
      cancelledRef.current = true
    }
  }, [open, row?.study.id])

  const filteredFolders = useMemo(() => {
    const kw = filterText.trim().toLowerCase()
    if (!kw) return folders
    return folders.filter(f => f.ten.toLowerCase().includes(kw))
  }, [folders, filterText])

  if (!open || !row) return null

  const surveyReady = Boolean(
    survey
      && !survey.loi
      && (!survey.thieu || survey.thieu.length === 0)
      && survey.chon
      && Object.keys(survey.chon).length >= 4,
  )

  const handleIngest = async () => {
    if (!allowed || !surveyReady || !selectedPath) return
    setBusy(true)
    setError(null)
    setProgress({ pct: 5, text: 'Đang gửi yêu cầu nạp bộ ảnh sang máy chủ NeuroView…' })

    try {
      const started = await startRisCaseIngest({
        tho: selectedPath,
        accessionNumber: row.study.accessionNumber,
        studyId: row.study.id,
        patientCode: row.patient.patientCode,
        patientName: row.patient.fullName,
        studyDescription: row.service.name,
      })

      let doneResult = null
      for (;;) {
        if (cancelledRef.current) return
        await new Promise(resolve => setTimeout(resolve, 750))
        if (cancelledRef.current) return
        const st = await pollRisCaseIngest(started.ma)
        setProgress({
          pct: Math.min(96, Math.max(5, Math.round((st.tyLe || 0) * 100))),
          text: st.loiNhan || 'Đang xử lý ảnh DICOM…',
        })
        if (st.loi) {
          throw new Error(st.loi)
        }
        if (st.xong) {
          if (!st.ketQua?.study_instance_uid) {
            throw new Error('Máy chủ NeuroView không trả về StudyInstanceUID sau khi nạp ảnh.')
          }
          doneResult = st.ketQua
          break
        }
      }

      setProgress({ pct: 98, text: 'Đang gắn StudyInstanceUID vào hồ sơ bệnh nhân trên RIS…' })
      await updateStudy(row.study.id, { studyInstanceUid: doneResult.study_instance_uid })

      let nextStatus: StudyStatus | undefined
      if (row.study.status === 'SCHEDULED') {
        setProgress({ pct: 99, text: 'Đang chuyển trạng thái ca sang Chờ đọc (UNREAD)…' })
        const tr = await transitionStudy(row.study.id, 'UNREAD', null)
        nextStatus = tr.study.status
      }

      setProgress({ pct: 100, text: 'Hoàn tất nạp ảnh chụp vào hồ sơ bệnh nhân.' })
      toast.success('Đã nạp ảnh chụp vào hồ sơ bệnh nhân', [
        `${row.patient.fullName} (${row.patient.patientCode}) · ${doneResult.so_chuoi} chuỗi · ${doneResult.so_anh} ảnh`,
        nextStatus === 'UNREAD'
          ? 'Ca chụp đã chuyển sang Chờ đọc — bác sĩ CĐHA có thể bấm "Xem ảnh chụp" ngay.'
          : 'Đã cập nhật bộ ảnh mới — bác sĩ có thể bấm "Xem ảnh chụp" ngay.',
      ])
      onIngested(nextStatus)
      onClose()
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Nạp ảnh chụp thất bại.'
      if (err instanceof ApiError) {
        msg = err.isForbidden
          ? `Bạn không có quyền cập nhật ảnh cho hồ sơ này. ${err.message}`
          : err.message
      }
      setError(msg)
      setProgress(null)
      toast.error('Không nạp được ảnh chụp', [msg])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => { if (!busy) onClose() }}
      title="Nạp dữ liệu ảnh MRI vào hồ sơ bệnh nhân"
      icon={<Folder size={14} className="text-brand-600" />}
      width={680}
      footer={
        <>
          <div className="mr-auto text-[11px] text-ink-4">
            {nvStatus?.tenThietBi
              ? `Phần cứng AI cục bộ: ${nvStatus.tenThietBi}`
              : `Máy chủ NeuroView: ${getNeuroViewBaseUrl()}`}
          </div>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Hủy bỏ</Button>
          <Button
            variant="primary"
            icon={<Check size={12} />}
            disabled={!allowed || !surveyReady || busy || surveying}
            title={
              !allowed
                ? deniedReason('study.markReceived')
                : !surveyReady
                  ? 'Hãy chọn một thư mục có đủ 4 chuỗi xung MRI (T1, T1c, T2, FLAIR)'
                  : undefined
            }
            onClick={() => void handleIngest()}
          >
            {busy ? 'Đang nạp ảnh…' : 'Nạp vào hồ sơ bệnh nhân'}
          </Button>
        </>
      }
    >
      <div className="mb-3 rounded-md bg-line-soft px-3 py-2 text-[11.5px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-semibold text-ink">{row.patient.fullName}</span>
            <span className="text-ink-3">
              {row.patient.patientCode} · Mã phiếu {row.order.orderCode} · Mã hồ sơ {row.study.accessionNumber}
            </span>
          </div>
          <StatusChip status={row.study.status} />
        </div>
        <div className="mt-1 text-ink-3">
          Chỉ định: <span className="font-medium text-ink-2">{row.service.name}</span>
          {row.device?.name ? ` · ${row.device.name}` : ''}
        </div>
      </div>

      {!allowed && (
        <div className="mb-3 flex items-start gap-1.5 rounded-md border border-[#f7cfcf] bg-[#fdf2f2] px-2.5 py-2 text-[11.5px] text-[#c81e1e]">
          <Warning size={13} className="mt-px shrink-0" />
          <span>Tài khoản hiện tại không có quyền nạp ảnh chụp ({deniedReason('study.markReceived')}).</span>
        </div>
      )}

      {shortcuts.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-ink-4">Lối tắt cục bộ:</span>
          {shortcuts.map(sc => (
            <button
              key={sc.duong_dan}
              type="button"
              disabled={busy || loadingDir}
              onClick={() => void loadDirectory(sc.duong_dan)}
              className="focus-ring rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-700 transition-colors hover:bg-brand-100 disabled:opacity-50"
            >
              {sc.nhan}
            </button>
          ))}
        </div>
      )}

      <div className="mb-2 flex items-center gap-1.5">
        <Button
          variant="ghost"
          size="sm"
          icon={<ChevronUp size={12} />}
          disabled={!parentDir || loadingDir || busy}
          onClick={() => void loadDirectory(parentDir)}
          title="Lên thư mục cha"
        >
          Lên
        </Button>
        <div className="flex-1">
          <Input
            value={pathInput}
            disabled={busy}
            placeholder="Nhập hoặc dán đường dẫn thư mục ca chụp trên máy cục bộ…"
            onChange={e => setPathInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') void loadDirectory(pathInput.trim(), true)
            }}
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={loadingDir || busy || !pathInput.trim()}
          onClick={() => void loadDirectory(pathInput.trim(), true)}
        >
          Mở
        </Button>
        <Button
          variant="outline"
          size="sm"
          icon={<Refresh size={12} />}
          disabled={surveying || busy || !currentDir}
          title="Kiểm tra 4 chuỗi xung trong chính thư mục đang mở"
          onClick={() => void runSurvey(currentDir)}
        >
          Kiểm tra thư mục này
        </Button>
      </div>

      <div className="mb-2 flex items-center gap-2">
        <div className="flex-1">
          <Input
            withSearchIcon
            value={filterText}
            disabled={busy}
            placeholder="Lọc nhanh tên thư mục ca (ví dụ: 00005, 01748)…"
            onChange={e => setFilterText(e.target.value)}
          />
        </div>
        <span className="shrink-0 text-[11px] text-ink-4">
          {folders.length} thư mục con
          {dirMeta.nii > 0 ? ` · ${dirMeta.nii} tệp NIfTI` : ''}
          {dirMeta.dcm > 0 ? ` · ${dirMeta.dcm} tệp DICOM` : ''}
        </span>
      </div>

      <div className="mb-3 max-h-[195px] min-h-[120px] overflow-y-auto rounded-md border border-line bg-white p-1.5">
        {loadingDir ? (
          <div className="py-8 text-center text-[12px] text-ink-4">Đang đọc danh sách thư mục cục bộ…</div>
        ) : filteredFolders.length === 0 ? (
          <div className="py-6 text-center text-[11.5px] text-ink-4">
            Không có thư mục con khớp. Bấm <strong>Kiểm tra thư mục này</strong> nếu thư mục hiện tại chứa thẳng các tệp ảnh MRI.
          </div>
        ) : (
          <div className="space-y-1">
            {filteredFolders.map(item => {
              const active = selectedPath === item.duong_dan
              return (
                <button
                  key={item.duong_dan}
                  type="button"
                  disabled={busy}
                  onClick={() => void runSurvey(item.duong_dan)}
                  onDoubleClick={() => void loadDirectory(item.duong_dan, true)}
                  className={cx(
                    'flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-[12px] transition-colors',
                    active
                      ? 'border border-brand-300 bg-brand-50 font-semibold text-brand-800'
                      : 'border border-transparent text-ink-2 hover:bg-line-soft',
                  )}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <Folder size={13} className={active ? 'text-brand-600' : 'text-ink-4'} />
                    <span className="truncate">{item.ten}</span>
                  </span>
                  <span className="ml-2 shrink-0 text-[10.5px] font-normal text-ink-4">
                    Bấm để chọn · Nháy đúp để mở
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {surveying && (
        <div className="mb-3 rounded-md border border-brand-100 bg-brand-50 px-3 py-2 text-[11.5px] text-brand-700">
          Đang khảo sát chuỗi xung MRI trong <strong>{selectedPath}</strong>…
        </div>
      )}

      {!surveying && survey && (
        surveyReady ? (
          <div className="mb-3 rounded-md border border-[#b7e4c7] bg-[#f0fdf4] px-3 py-2 text-[11.5px] text-[#166534]">
            <div className="mb-1 flex items-center gap-1.5 font-semibold">
              <Check size={13} />
              Đủ 4 chuỗi xung MRI hợp lệ — sẵn sàng nạp vào hồ sơ
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-[#15803d]">
              {SEQUENCE_ORDER.map(mod => {
                const info = survey.chon?.[mod]
                if (!info) return null
                return (
                  <div key={mod} className="truncate" title={info.duong_dan}>
                    <strong>{info.ten_viet}:</strong> {info.thu_muc} ({info.so_anh} ảnh)
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          <div className="mb-3 flex items-start gap-1.5 rounded-md border border-[#f6e0b5] bg-[#fdf9ef] px-3 py-2 text-[11.5px] text-[#92400e]">
            <Warning size={13} className="mt-px shrink-0" />
            <div>
              {survey.loi
                ? survey.loi
                : `Thư mục chưa đủ 4 chuỗi xung MRI (thiếu: ${(survey.thieu || []).map(m => SEQUENCE_LABEL[m] ?? m).join(', ')}). Hãy nháy đúp vào thư mục con chứa ca chụp.`}
            </div>
          </div>
        )
      )}

      {progress && (
        <div className="mb-3 rounded-md border border-brand-200 bg-brand-50 px-3 py-2">
          <div className="mb-1 flex items-center justify-between text-[11.5px] font-medium text-brand-800">
            <span>{progress.text}</span>
            <span className="tabular-nums">{progress.pct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-brand-100">
            <div
              className="h-full rounded-full bg-brand-600 transition-all duration-300"
              style={{ width: `${progress.pct}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-1.5 rounded-md border border-[#f7cfcf] bg-[#fdf2f2] px-3 py-2 text-[11.5px] text-[#c81e1e]">
          <Warning size={13} className="mt-px shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </Modal>
  )
}
