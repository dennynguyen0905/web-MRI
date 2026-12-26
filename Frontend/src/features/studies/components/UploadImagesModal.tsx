import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError } from '@/shared/api/http'
import { can, deniedReason } from '@/shared/lib/auth'
import {
  EMPTY_HEADER, MAGIC_BYTES, hasDicmMagic, readDicomHeader, readFileHead, type DicomHeader,
} from '@/shared/lib/dicom'
import {
  IMAGE_UPLOAD_ACCEPT, MAX_FILES_PER_PICK, MAX_TOTAL_BYTES, formatBytes, isArchive, isIgnoredPath,
  isNifti, rejectReason,
} from '@/shared/lib/dicomFiles'
import { NiftiError, readNiftiVolume, type NiftiHeader } from '@/shared/lib/nifti'
import { convertNiftiToDicom, type ConversionResult } from '@/shared/lib/niftiToDicom'
import type { AppUser, WorklistRow } from '@/shared/lib/types'
import { Button, Modal, cx } from '@/shared/ui/controls'
import { useConfirmClose } from '@/shared/ui/ConfirmDialog'
import { useToast } from '@/shared/ui/Toast'
import { Check, Folder, Image, Trash, Upload, Warning, X } from '@/shared/ui/Icon'
import { reportClientError } from '../api/clientLogApi'
import { uploadStudyImages, type StudyImageUploadResult } from '../api/imageUploadApi'

/** Modality mong đợi của một ca MRI; khác giá trị này thì cảnh báo nhưng vẫn cho tải lên. */
const EXPECTED_MODALITY = 'MR'

/**
 * Vòng đời một dòng trong danh sách file:
 *
 * ```
 *                   ┌─ DICOM / .zip ─────────────────────────▶ READY
 * (chọn file) ─ READING ─ NIfTI ─▶ CONVERTING (tự động) ─▶ CONVERTED
 *                   └─ còn lại ──────────────────────────────▶ REJECTED
 * ```
 *
 * `READY` và `CONVERTED` là hai trạng thái gửi được lên PACS. Convert NIfTI chạy ngay khi đọc
 * xong header, không chờ người dùng bấm; lỗi (nếu có) ghi `console.error` và đưa dòng đó về
 * `REJECTED`, không chặn người dùng bằng hộp thoại.
 */
type EntryState = 'READING' | 'READY' | 'REJECTED' | 'CONVERTING' | 'CONVERTED'

interface Entry {
  key: string
  file: File
  state: EntryState
  header: DicomHeader
  /** Lý do bị loại; chỉ có khi `state === 'REJECTED'`. */
  reason: string | null
  /** File nén: PACS tự giải nén, trình duyệt không đọc được header bên trong. */
  archive: boolean
  /** Header NIfTI đọc được, để hiện kích thước thể tích trước khi chuyển. */
  nifti: NiftiHeader | null
  /** Kết quả chuyển NIfTI → DICOM; các file trong đây mới là thứ được gửi lên. */
  converted: ConversionResult | null
  /** Tiến độ chuyển đổi, `0`…`1`. */
  convertProgress: number
}

const keyOf = (file: File) => `${file.name}#${file.size}#${file.lastModified}`

/** Số file đọc header song song, và cũng là số file gộp thành một lần cập nhật state. */
const HEADER_BATCH = 64

/** Bảng chỉ vẽ ngần này dòng đầu; vẽ hàng nghìn `<tr>` là thứ làm trình duyệt đứng hình. */
const VISIBLE_ROWS = 200

const yieldToBrowser = () => new Promise<void>(resolve => setTimeout(resolve, 0))

const makeEntry = (file: File): Entry => {
  const reason = rejectReason(file)
  return {
    key: keyOf(file),
    file,
    state: reason ? 'REJECTED' : 'READING',
    header: { ...EMPTY_HEADER },
    reason,
    archive: isArchive(file.name),
    nifti: null,
    converted: null,
    convertProgress: 0,
  }
}

/** Áp nhiều thay đổi theo `key` trong **một** lần duyệt danh sách (một lần `setEntries`). */
const applyPatches = (current: Entry[], patches: Map<string, Partial<Entry>>): Entry[] =>
  current.map(e => {
    const patch = patches.get(e.key)
    return patch ? { ...e, ...patch } : e
  })

/** Đọc magic + header một file không có phần mở rộng NIfTI/zip; không ném lỗi. */
async function inspectDicomFile(file: File): Promise<Partial<Entry>> {
  const head = await readFileHead(file, MAGIC_BYTES).catch(() => null)
  if (!head || !hasDicmMagic(head)) {
    return { state: 'REJECTED', reason: 'Không phải file DICOM — thiếu dấu hiệu "DICM" ở đầu file' }
  }
  return { state: 'READY', header: await readDicomHeader(file) }
}

/** File thật sự được gửi lên PACS từ một dòng: DICOM gốc, hoặc bộ DICOM đã chuyển từ NIfTI. */
const filesOf = (entry: Entry): File[] =>
  (entry.state === 'CONVERTED' && entry.converted ? entry.converted.files : [entry.file])

const bytesOf = (entry: Entry): number =>
  filesOf(entry).reduce((sum, f) => sum + f.size, 0)

/**
 * "Tải ảnh lên PACS" (nút ở panel bên phải) — đưa file DICOM của một ca chụp MRI vào PACS.
 *
 * Giữ nguyên các nguyên tắc bất biến (`README` mục 0):
 *   - RIS **không lưu** ảnh: file đi qua backend rồi vào PACS, RIS chỉ giữ `study_instance_uid`;
 *   - đường bình thường vẫn là **máy chụp gửi thẳng vào PACS** (C-STORE). Màn này là đường phụ cho
 *     trường hợp máy không nối được PACS, nhận đĩa/USB từ nơi khác, hoặc dữ liệu demo của đồ án —
 *     nói rõ trên đầu hộp thoại để không ai hiểu sai thành luồng chính;
 *   - tải ảnh lên **không** tự chuyển trạng thái: người dùng vẫn phải bấm "Đánh dấu đã có ảnh" (T2).
 */
export function UploadImagesModal({ open, onClose, row, user, onUploaded }: {
  open: boolean
  onClose: () => void
  row: WorklistRow | null
  user: AppUser
  onUploaded: () => void
}) {
  const toast = useToast()
  const [entries, setEntries] = useState<Entry[]>([])
  /**
   * Bản sao danh sách để `addFiles` tính "file mới" **đồng bộ**. Không được tính trong hàm cập nhật
   * của `setEntries`: React có thể hoãn chạy hàm đó, khi ấy danh sách file cần đọc header rỗng và mọi
   * dòng kẹt ở "Đang đọc header…" mãi mãi.
   */
  const entriesRef = useRef<Entry[]>([])
  useEffect(() => { entriesRef.current = entries }, [entries])
  const [dragOver, setDragOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<StudyImageUploadResult | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement | null>(null)
  const attachFolderInput = useCallback((el: HTMLInputElement | null) => {
    folderInput.current = el
    withDirectoryAttributes(el)
  }, [])
  const abort = useRef<AbortController | null>(null)

  // Chỉ KTV được đặt `study_instance_uid` (`doc/06-rbac-matrix.md` mục 5) nên cũng chỉ vai trò này
  // được đẩy ảnh; backend kiểm lại và trả 403.
  const allowed = can(user, 'study.markReceived')

  const studyId = row?.study.id ?? null
  /** Dòng gửi được: DICOM/zip hợp lệ và NIfTI đã chuyển xong. */
  const ready = useMemo(
    () => entries.filter(e => e.state === 'READY' || e.state === 'CONVERTED'),
    [entries],
  )
  const rejectedEntries = useMemo(() => entries.filter(e => e.state === 'REJECTED'), [entries])
  const converting = entries.some(e => e.state === 'CONVERTING')
  const parsing = entries.some(e => e.state === 'READING')
  const totalBytes = ready.reduce((sum, e) => sum + bytesOf(e), 0)
  /** Số file DICOM thật sẽ gửi (một NIfTI sinh ra hàng trăm file). */
  const uploadFiles = useMemo(() => ready.flatMap(filesOf), [ready])

  /*
   * Dọn khi đổi ca — chỉ dọn khi `studyId` thật sự đổi, **không** khi người dùng chỉ đóng/mở lại
   * modal cho cùng một ca: việc convert NIfTI chạy nền (`convertEntry`) phải sống sót qua việc
   * đóng hộp thoại, nếu không danh sách bị xoá thì kết quả convert xong cũng không còn ai dùng.
   */
  const [syncedKey, setSyncedKey] = useState<number | null>(null)
  if (studyId !== syncedKey) {
    setSyncedKey(studyId)
    if (studyId !== null) {
      setEntries([])
      setError(null)
      setResult(null)
      setProgress(0)
      setBusy(false)
      setDragOver(false)
    }
  }

  // Hủy lần tải đang chạy nếu component bị tháo (ví dụ người dùng đăng xuất giữa lúc tải).
  useEffect(() => () => abort.current?.abort(), [])

  /* ------------------------------------------------------------- Chọn file */

  /**
   * Chuyển một file NIfTI thành bộ ảnh DICOM — `addFiles` gọi hàm này tự động ngay khi đọc xong
   * header NIfTI, không chờ người dùng bấm nút. Lỗi (nếu có) ghi `console.error` và gửi về máy chủ
   * (`reportClientError`), không chặn người dùng bằng hộp thoại — dòng đó chuyển về `REJECTED` với
   * lý do ngắn gọn trong bảng.
   *
   * Danh tính (bệnh nhân, Accession Number, StudyInstanceUID) lấy từ **hồ sơ RIS của ca đang chọn**,
   * không lấy từ file — NIfTI không có các tag đó, và đó mới là thứ nối study trong PACS về ca chụp
   * (`doc/07-pacs-dicom.md` mục 5.3, 7.4).
   */
  const convertEntry = useCallback(async (key: string, file: File, target: WorklistRow) => {
    setError(null)
    setEntries(current => current.map(e => (e.key === key
      ? { ...e, state: 'CONVERTING', convertProgress: 0 }
      : e)))

    try {
      const volume = await readNiftiVolume(file)
      const converted = await convertNiftiToDicom({
        volume,
        sourceFileName: file.name,
        identity: {
          patientCode: target.patient.patientCode,
          patientFullName: target.patient.fullName,
          dateOfBirth: target.patient.dateOfBirth,
          dobPrecision: target.patient.dobPrecision,
          gender: target.patient.gender,
          accessionNumber: target.study.accessionNumber,
          studyInstanceUid: target.study.studyInstanceUid,
          orderingDoctorName: target.order.orderingDoctorName,
          serviceName: target.service.name,
          studyDateTime: target.study.scheduledAt,
        },
        onProgress: ratio => setEntries(current => current.map(e => (e.key === key
          ? { ...e, convertProgress: ratio }
          : e))),
      })
      setEntries(current => current.map(e => (e.key === key
        ? { ...e, state: 'CONVERTED', converted, convertProgress: 1 }
        : e)))
    } catch (err) {
      const message = err instanceof NiftiError
        ? err.message
        : err instanceof RangeError
          // Thể tích quá lớn cho bộ nhớ của tab — nói đúng việc cần làm.
          ? 'Hết bộ nhớ khi chuyển đổi — thể tích quá lớn cho tab này. Thử tách file hoặc dùng máy nhiều RAM hơn.'
          : 'Không chuyển được file NIfTI sang DICOM.'
      console.error(`[nifti->dicom] chuyển đổi thất bại: ${file.name}`, err)
      void reportClientError({
        source: 'nifti-to-dicom',
        message: `Chuyển đổi thất bại: ${file.name}`,
        detail: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
        studyId: target.study.id,
      })
      setEntries(current => current.map(e => (e.key === key
        ? { ...e, state: 'REJECTED', reason: message }
        : e)))
    }
  }, [])

  const addFiles = useCallback(async (picked: File[]) => {
    if (picked.length === 0) return
    setResult(null)

    // Bỏ file trong `node_modules`, `.git`… khi người dùng lỡ chọn cả thư mục cha của dự án.
    const incoming = picked.filter(file => !isIgnoredPath(file))
    if (incoming.length > MAX_FILES_PER_PICK) {
      setError(
        `Đã chọn ${incoming.length.toLocaleString('vi-VN')} file — vượt giới hạn `
        + `${MAX_FILES_PER_PICK.toLocaleString('vi-VN')} file một lần. Hãy chọn đúng thư mục chứa ảnh của ca này.`,
      )
      return
    }
    setError(null)
    if (incoming.length === 0) return

    // Bỏ file đã có trong danh sách (kéo–thả hai lần, hoặc thư mục lồng nhau). Tính **đồng bộ** từ
    // `entriesRef`, không đặt trong hàm cập nhật của `setEntries` (xem chú thích ở `entriesRef`).
    const seen = new Set(entriesRef.current.map(e => e.key))
    const added: Entry[] = []
    for (const file of incoming) {
      const key = keyOf(file)
      if (seen.has(key)) continue
      seen.add(key)
      added.push(makeEntry(file))
    }
    if (added.length === 0) return
    entriesRef.current = [...entriesRef.current, ...added]
    setEntries(current => {
      // Chặn trùng `key` nếu hai lần chọn chồng lên nhau trước khi React kịp vẽ.
      const have = new Set(current.map(e => e.key))
      const extra = added.filter(e => !have.has(e.key))
      return extra.length === 0 ? current : [...current, ...extra]
    })

    const pending = added.filter(e => e.state === 'READING').map(e => e.file)
    const archives = pending.filter(file => isArchive(file.name))
    const niftiFiles = pending.filter(file => isNifti(file.name))
    const plain = pending.filter(file => !isArchive(file.name) && !isNifti(file.name))

    if (archives.length > 0) {
      const patches = new Map<string, Partial<Entry>>(archives.map(f => [keyOf(f), { state: 'READY' }]))
      setEntries(current => applyPatches(current, patches))
    }

    /*
     * Đọc header (chỉ ~256 KB đầu file, không đọc pixel data) **theo lô**: mỗi lô `HEADER_BATCH` file
     * đọc song song rồi cập nhật state đúng một lần. Cập nhật từng file một (như bản cũ) tốn
     * O(N²) — mỗi lần là một lượt duyệt N dòng cộng một lần vẽ lại cả bảng — nên với vài nghìn file
     * trang đứng hình ("Page Unresponsive").
     */
    for (let i = 0; i < plain.length; i += HEADER_BATCH) {
      const chunk = plain.slice(i, i + HEADER_BATCH)
      const results = await Promise.all(chunk.map(inspectDicomFile))
      const patches = new Map<string, Partial<Entry>>(chunk.map((f, j) => [keyOf(f), results[j]]))
      setEntries(current => applyPatches(current, patches))
      await yieldToBrowser()
    }

    for (const file of niftiFiles) {
      const key = keyOf(file)

      /*
       * NIfTI: đọc file để lấy header (xem chú thích bên dưới) rồi tự chuyển sang DICOM ngay —
       * người dùng không cần biết bước này, không phải bấm gì. Lỗi (nếu có) ghi console và gửi về
       * máy chủ, không chặn bằng hộp thoại (một thể tích BraTS ra hơn 150 file, việc chuyển đổi
       * chạy qua `convertEntry` ở trên).
       */
      try {
        // `.nii.gz` phải giải nén mới đọc được header, nên dùng luôn hàm đọc cả thể tích;
        // với `.nii` thì chỉ tốn một lần đọc file.
        const volume = await readNiftiVolume(file)
        setEntries(current => current.map(e => (e.key === key
          ? { ...e, nifti: volume.header }
          : e)))
        if (row) void convertEntry(key, file, row)
      } catch (err) {
        const message = err instanceof NiftiError
          ? err.message
          : 'Không đọc được file NIfTI này.'
        console.error(`[nifti] đọc header thất bại: ${file.name}`, err)
        void reportClientError({
          source: 'nifti-read-header',
          message: `Đọc header thất bại: ${file.name}`,
          detail: err instanceof Error ? `${err.name}: ${err.message}` : String(err),
          studyId: row?.study.id,
        })
        setEntries(current => current.map(e => (e.key === key
          ? { ...e, state: 'REJECTED', reason: message }
          : e)))
      }
    }
  }, [row, convertEntry])

  const removeEntry = (key: string) => setEntries(current => current.filter(e => e.key !== key))

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault()
    setDragOver(false)
    if (busy) return
    void addFiles(Array.from(event.dataTransfer.files))
  }

  /* -------------------------------------------------------- Kiểm tra trước */

  /** UID khác nhau trong cùng lần chọn = chọn lẫn file của ca khác. */
  const distinctStudyUids = useMemo(
    () => Array.from(new Set(
      ready
        .map(e => (e.state === 'CONVERTED' ? e.converted?.studyInstanceUid : e.header.studyInstanceUid))
        .filter((v): v is string => !!v),
    )),
    [ready],
  )
  const distinctSeries = useMemo(
    () => new Set([
      ...ready.map(e => e.header.seriesInstanceUid).filter(Boolean),
      ...ready.flatMap(e => e.converted?.series.map(x => x.seriesInstanceUid) ?? []),
    ]).size,
    [ready],
  )
  const distinctPatientIds = useMemo(
    () => new Set(ready.map(e => e.header.patientId).filter(Boolean)).size,
    [ready],
  )
  const nonMrModalities = useMemo(
    () => Array.from(new Set(
      ready.map(e => e.header.modality).filter((m): m is string => !!m && m !== EXPECTED_MODALITY),
    )),
    [ready],
  )

  const existingUid = row?.study.studyInstanceUid ?? null
  const uidFromFiles = distinctStudyUids.length === 1 ? distinctStudyUids[0] : null

  const warnings = useMemo(() => {
    const list: string[] = []
    if (distinctStudyUids.length > 1) {
      list.push(
        `Các file đang chọn thuộc ${distinctStudyUids.length} StudyInstanceUID khác nhau `
        + '— rất có thể lẫn file của ca chụp khác. Hãy tách ra tải từng ca.',
      )
    }
    if (distinctPatientIds > 1) {
      list.push('Các file đang chọn có nhiều PatientID khác nhau — kiểm tra lại trước khi tải lên.')
    }
    if (existingUid && uidFromFiles && existingUid !== uidFromFiles) {
      list.push(
        'StudyInstanceUID trong file khác UID ca chụp đang có trong RIS — PACS sẽ lưu thành một study '
        + 'khác và nút "Xem ảnh chụp" vẫn mở study cũ.',
      )
    }
    if (nonMrModalities.length > 0) {
      list.push(`Modality trong file là ${nonMrModalities.join(', ')}, không phải ${EXPECTED_MODALITY} (MRI).`)
    }
    if (totalBytes > MAX_TOTAL_BYTES) {
      list.push(`Tổng dung lượng ${formatBytes(totalBytes)} vượt ${formatBytes(MAX_TOTAL_BYTES)} — nên tải theo từng chuỗi.`)
    }
    // Cảnh báo riêng của bộ chuyển đổi (thiếu ma trận hướng, ngày sinh không đủ chính xác…).
    for (const entry of ready) {
      for (const w of entry.converted?.warnings ?? []) list.push(`${entry.file.name}: ${w}`)
    }
    if (ready.some(e => e.state === 'CONVERTED')) {
      list.push(
        'Ảnh chuyển từ NIfTI được đánh dấu ImageType = DERIVED / SECONDARY và mang danh tính bệnh nhân lấy từ RIS '
        + '(NIfTI không có tag định danh) — đây là ảnh dẫn xuất, không phải ảnh gốc từ máy chụp.',
      )
    }
    return list
  }, [distinctStudyUids, distinctPatientIds, existingUid, uidFromFiles, nonMrModalities, totalBytes, ready])

  const blocked = totalBytes > MAX_TOTAL_BYTES || converting

  /* ----------------------------------------------------------------- Lưu */

  const guard = useConfirmClose(open, entries.length > 0 && !result, () => {
    abort.current?.abort()
    onClose()
  }, {
    title: 'Thoát mà không tải lên?',
    message: 'Danh sách file đang chọn sẽ bị bỏ. Ảnh chưa được đưa vào PACS.',
  })

  const submit = async () => {
    if (!row || ready.length === 0) return
    setBusy(true)
    setError(null)
    setProgress(0)
    const controller = new AbortController()
    abort.current = controller
    try {
      const uploaded = await uploadStudyImages(row.study.id, uploadFiles, {
        expectedStudyInstanceUid: uidFromFiles,
        onProgress: setProgress,
        signal: controller.signal,
        onPartial: onUploaded,
      })
      setResult(uploaded)
      onUploaded()
      if (uploaded.instancesReceived === 0) {
        // Mọi file đều lệch định danh với ca (đã vào PACS nhưng không gắn vào ca, backend ghi lệch dữ liệu).
        toast.warning('Chưa có ảnh nào được gắn vào ca này', [
          `${uploaded.rejected.length} file không được gắn vào ca — xem chi tiết trong hộp thoại.`,
        ])
        return
      }
      const lines = [
        `${uploaded.instancesReceived} ảnh · ${uploaded.seriesReceived} chuỗi`,
        uploaded.studyInstanceUid ? `StudyInstanceUID: ${uploaded.studyInstanceUid}` : '',
        'Bấm "Đánh dấu đã có ảnh" để chuyển ca sang trạng thái Chưa đọc.',
      ].filter(Boolean)
      if (uploaded.rejected.length > 0) {
        toast.warning('Đã gắn ảnh vào ca, một số file không được gắn', [
          ...lines,
          `${uploaded.rejected.length} file không được gắn`,
        ])
      } else {
        toast.success('Đã tải ảnh lên PACS', lines)
      }
    } catch (err) {
      const message = err instanceof ApiError ? messageForUpload(err) : 'Không gọi được máy chủ, thử lại.'
      setError(message)
      if (!(err instanceof ApiError && err.code === 'UPLOAD_ABORTED')) {
        toast.error('Không tải được ảnh lên', [message])
      }
    } finally {
      abort.current = null
      setBusy(false)
    }
  }

  if (!open || !row) return null

  return (
    <>
      <Modal
        open={open}
        onClose={guard.requestClose}
        title="Tải ảnh lên PACS"
        icon={<Upload size={14} className="text-brand-600" />}
        width={760}
        footer={
          <>
            <span className="mr-auto text-[11px] text-ink-4">
              {ready.length === 0
                ? 'Chưa chọn file nào'
                : `${uploadFiles.length} ảnh DICOM sẽ gửi · ${formatBytes(totalBytes)}`}
              {parsing && ` · đang đọc header ${entries.filter(e => e.state === 'READING').length} file…`}
              {converting && ' · đang chuyển NIfTI sang DICOM…'}
              {rejectedEntries.length > 0 && ` · ${rejectedEntries.length} file bị loại`}
            </span>
            {busy ? (
              <Button variant="danger" icon={<X size={12} />} onClick={() => abort.current?.abort()}>
                Hủy tải lên
              </Button>
            ) : (
              <Button variant="ghost" onClick={guard.requestClose}>Đóng</Button>
            )}
            <Button
              icon={<Upload size={12} />}
              disabled={busy || parsing || blocked || ready.length === 0 || !allowed}
              title={
                !allowed
                  ? deniedReason('study.markReceived')
                  : converting
                    ? 'Đang chuyển NIfTI sang DICOM, chờ xong rồi tải lên'
                    : undefined
              }
              onClick={() => void submit()}
            >
              {busy ? `Đang tải lên… ${Math.round(progress * 100)}%` : 'Tải lên PACS'}
            </Button>
          </>
        }
      >
        {/* Nói rõ đây là đường phụ, không phải luồng chính (R-01, R-02). */}
        <div className="mb-3 rounded-md border border-brand-100 bg-brand-50 px-2.5 py-2 text-[11.5px] leading-relaxed text-[#1e3a6b]">
          Đường bình thường là <b>máy chụp gửi ảnh thẳng vào PACS</b>. Màn này dùng khi máy không nối
          được PACS, khi nhận đĩa/USB từ nơi khác, hoặc cho dữ liệu demo. RIS <b>không lưu</b> ảnh:
          file đi qua máy chủ rồi vào PACS, RIS chỉ giữ lại <code>StudyInstanceUID</code>.
        </div>

        {!allowed && (
          <div className="mb-3 flex items-start gap-1.5 rounded-md border border-[#f6e0b5] bg-[#fdf9ef] px-2.5 py-2 text-[11.5px] text-[#92400e]">
            <Warning size={13} className="mt-px shrink-0" />
            Bạn chỉ xem được màn này. {deniedReason('study.markReceived')}.
          </div>
        )}

        <div className="mb-3 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2 rounded-md border border-line bg-[#fafbfc] px-2.5 py-2 text-[11.5px]">
          <Line label="Bệnh nhân" value={`${row.patient.patientCode} — ${row.patient.fullName}`} />
          <Line label="Mã hồ sơ" value={row.study.accessionNumber} />
          <Line label="Chỉ định" value={row.service.name} />
          <Line label="Máy chụp" value={row.device?.name ?? '—'} />
          <Line label="UID hiện có" value={existingUid ?? 'Chưa có ảnh trong PACS'} />
          <Line label="UID trong file" value={uidFromFiles ?? (ready.length === 0 ? '—' : 'Không đọc được')} />
        </div>

        {/* Vùng kéo–thả */}
        <div
          onDragOver={e => { e.preventDefault(); if (!busy) setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={cx(
            'flex flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-5 text-center transition-colors',
            dragOver ? 'border-brand-500 bg-brand-50' : 'border-line bg-white',
            busy && 'opacity-60',
          )}
        >
          <Image size={22} className="text-brand-500" />
          <div className="text-[12.5px] font-semibold text-ink-2">
            Kéo file DICOM hoặc NIfTI vào đây, hoặc chọn từ máy
          </div>
          <div className="max-w-[500px] text-[11px] leading-relaxed text-ink-4">
            Nhận file DICOM (<code>.dcm</code>, <code>.dicom</code>, <code>.ima</code>, hoặc file
            không có phần mở rộng do máy chụp xuất ra), file nén <code>.zip</code> chứa cả một chuỗi,
            và <b>NIfTI</b> (<code>.nii</code>, <code>.nii.gz</code> — định dạng của các bộ ảnh MRI
            nghiên cứu như BraTS): NIfTI sẽ được <b>tự động chuyển sang DICOM ngay trong trình
            duyệt</b> khi vừa chọn, vì PACS cần tag định danh để nối study về ca chụp. Không nhận ANALYZE,
            MINC, PAR/REC, PNG/JPEG — đổi sang NIfTI hoặc DICOM trước (bằng <code>dcm2niix</code>,
            3D Slicer…).
          </div>
          <div className="mt-1 flex gap-2">
            <Button
              variant="outline"
              icon={<Upload size={12} />}
              disabled={busy || !allowed}
              onClick={() => fileInput.current?.click()}
            >
              Chọn file
            </Button>
            <Button
              variant="outline"
              icon={<Folder size={12} />}
              disabled={busy || !allowed}
              onClick={() => folderInput.current?.click()}
            >
              Chọn cả thư mục
            </Button>
            {entries.length > 0 && !busy && !converting && (
              <Button variant="ghost" icon={<Trash size={12} />} onClick={() => setEntries([])}>
                Bỏ hết
              </Button>
            )}
          </div>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={IMAGE_UPLOAD_ACCEPT}
            className="hidden"
            onChange={e => {
              void addFiles(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
          {/*
            `webkitdirectory` là cách duy nhất hiện nay để chọn cả thư mục chuỗi ảnh; thuộc tính này
            chưa vào chuẩn nên React không có kiểu sẵn — đặt tay qua callback ref `attachFolderInput`.
          */}
          <input
            ref={attachFolderInput}
            type="file"
            multiple
            className="hidden"
            onChange={e => {
              void addFiles(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
        </div>

        {busy && (
          <div className="mt-3">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-brand-600 transition-[width] duration-150"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
            <div className="mt-1 text-[11px] text-ink-4">
              Đang gửi {uploadFiles.length} file ({formatBytes(totalBytes)}) tới PACS — {Math.round(progress * 100)}%
            </div>
          </div>
        )}

        {warnings.length > 0 && !result && (
          <div className="mt-3 rounded-md border border-[#f6e0b5] bg-[#fdf9ef] px-2.5 py-2 text-[11.5px] text-[#92400e]">
            <div className="mb-1 flex items-center gap-1.5 font-semibold">
              <Warning size={13} /> Cần kiểm lại ({warnings.length})
            </div>
            <ul className="list-disc space-y-0.5 pl-4">
              {warnings.map(w => <li key={w}>{w}</li>)}
            </ul>
          </div>
        )}

        {entries.length > 0 && (
          <div className="mt-3 overflow-hidden rounded-md border border-line">
            <div className="flex items-center gap-2 bg-[#e7eefb] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#1e3a6b]">
              <span className="flex-1">File đã chọn ({entries.length})</span>
              {distinctSeries > 0 && <span className="font-normal">{distinctSeries} chuỗi ảnh</span>}
            </div>
            <div className="max-h-[220px] overflow-y-auto">
              <table className="w-full border-collapse text-[11.5px]">
                <thead>
                  <tr className="sticky top-0 bg-white text-left text-[11px] font-semibold text-ink-4">
                    <th className="border-b border-line-soft px-2.5 py-1.5">Tên file</th>
                    <th className="w-[72px] border-b border-line-soft px-2.5 py-1.5">Dung lượng</th>
                    <th className="w-[62px] border-b border-line-soft px-2.5 py-1.5">Modality</th>
                    <th className="w-[108px] border-b border-line-soft px-2.5 py-1.5">Chuỗi / Ảnh</th>
                    <th className="border-b border-line-soft px-2.5 py-1.5">Trạng thái</th>
                    <th className="w-[28px] border-b border-line-soft px-2.5 py-1.5" />
                  </tr>
                </thead>
                <tbody>
                  {entries.slice(0, VISIBLE_ROWS).map(e => (
                    <tr key={e.key} className={e.state === 'REJECTED' ? 'bg-[#fdf2f2]' : 'bg-white'}>
                      <td className="border-b border-line-soft px-2.5 py-1.5 text-ink-2">
                        <span className="block max-w-[240px] truncate" title={e.file.name}>{e.file.name}</span>
                      </td>
                      <td className="border-b border-line-soft px-2.5 py-1.5 tabular-nums text-ink-3">
                        {e.state === 'CONVERTED'
                          ? formatBytes(bytesOf(e))
                          : formatBytes(e.file.size)}
                      </td>
                      <td className="border-b border-line-soft px-2.5 py-1.5 text-ink-3">
                        {e.archive ? 'zip' : e.nifti ? 'NIfTI' : e.header.modality ?? '—'}
                      </td>
                      <td className="border-b border-line-soft px-2.5 py-1.5 tabular-nums text-ink-3">
                        {e.converted
                          ? `${e.converted.series.length} / ${e.converted.files.length}`
                          : e.nifti
                            ? `${e.nifti.volumeCount} / ${e.nifti.size[2] * e.nifti.volumeCount}`
                            : e.archive
                              ? '—'
                              : `${e.header.seriesNumber ?? '—'} / ${e.header.instanceNumber ?? '—'}`}
                      </td>
                      <td className="border-b border-line-soft px-2.5 py-1.5">
                        {e.state === 'READING' && <span className="text-ink-4">Đang đọc header…</span>}
                        {e.state === 'READY' && (
                          <span className="inline-flex items-center gap-1 text-[#057a55]">
                            <Check size={12} />
                            {e.archive ? 'File nén, PACS sẽ giải nén' : 'DICOM hợp lệ'}
                          </span>
                        )}
                        {e.state === 'CONVERTING' && (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            {e.nifti && (
                              <span className="text-ink-4">
                                NIfTI {e.nifti.size.join('×')}
                                {e.nifti.volumeCount > 1 && `×${e.nifti.volumeCount}`}
                                {' · '}{e.nifti.datatypeName}
                              </span>
                            )}
                            <div className="h-1 w-[90px] overflow-hidden rounded-full bg-line">
                              <div
                                className="h-full rounded-full bg-brand-600"
                                style={{ width: `${Math.round(e.convertProgress * 100)}%` }}
                              />
                            </div>
                            <span className="tabular-nums text-ink-4">
                              Đang chuyển sang DICOM… {Math.round(e.convertProgress * 100)}%
                            </span>
                          </div>
                        )}
                        {e.state === 'CONVERTED' && e.converted && (
                          <span className="inline-flex items-center gap-1 text-[#057a55]">
                            <Check size={12} />
                            Đã chuyển thành {e.converted.files.length} ảnh DICOM
                            {e.converted.series.length > 1 && ` (${e.converted.series.length} chuỗi)`}
                          </span>
                        )}
                        {e.state === 'REJECTED' && (
                          <span className="inline-flex items-start gap-1 text-[#c81e1e]">
                            <Warning size={12} className="mt-px shrink-0" />
                            <span>{e.reason}</span>
                          </span>
                        )}
                      </td>
                      <td className="border-b border-line-soft px-1 py-1.5 text-right">
                        {!busy && e.state !== 'CONVERTING' && (
                          <button
                            onClick={() => removeEntry(e.key)}
                            title="Bỏ file này khỏi danh sách"
                            aria-label={`Bỏ ${e.file.name}`}
                            className="focus-ring rounded p-0.5 text-ink-4 transition-colors hover:bg-line-soft hover:text-ink"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {entries.length > VISIBLE_ROWS && (
                    <tr>
                      <td colSpan={6} className="bg-[#fafbfc] px-2.5 py-1.5 text-center text-[11px] text-ink-4">
                        Đang hiện {VISIBLE_ROWS} file đầu — còn {entries.length - VISIBLE_ROWS} file nữa
                        không hiện ở bảng nhưng vẫn được kiểm tra và tính vào tổng.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {result && (
          <div
            className={cx(
              'mt-3 rounded-md border px-2.5 py-2 text-[11.5px]',
              result.instancesReceived > 0
                ? 'border-[#c7e9da] bg-[#e6f5ef] text-[#057a55]'
                : 'border-[#fde3b4] bg-[#fffbeb] text-[#92400e]',
            )}
          >
            <div className="mb-1 flex items-center gap-1.5 font-semibold">
              {result.instancesReceived > 0
                ? <><Check size={13} /> PACS đã nhận ảnh</>
                : <><Warning size={13} /> Chưa có ảnh nào được gắn vào ca này</>}
            </div>
            {result.instancesReceived > 0 && (
              <ul className="space-y-0.5">
                <li>{result.instancesReceived} ảnh · {result.seriesReceived} chuỗi</li>
                {result.studyInstanceUid && (
                  <li className="break-all">StudyInstanceUID: <code>{result.studyInstanceUid}</code></li>
                )}
                <li>
                  Ca chụp vẫn ở trạng thái hiện tại — bấm <b>"Đánh dấu đã có ảnh"</b> ở panel bên phải
                  để chuyển sang <b>Chưa đọc</b> (bước T2).
                </li>
              </ul>
            )}
            {result.rejected.length > 0 && (
              <div
                className={cx(
                  'text-[#92400e]',
                  result.instancesReceived > 0 && 'mt-1.5 border-t border-[#c7e9da] pt-1.5',
                )}
              >
                <div className="font-semibold">{result.rejected.length} file không được gắn vào ca:</div>
                <ul className="list-disc pl-4">
                  {result.rejected.map(r => <li key={r.filename}>{r.filename} — {r.reason}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="mt-3 flex items-start gap-1.5 rounded-md border border-[#f7cfcf] bg-[#fdf2f2] px-2.5 py-2 text-[11.5px] text-[#c81e1e]">
            <Warning size={13} className="mt-px shrink-0" />
            {error}
          </div>
        )}
      </Modal>
      {guard.dialog}
    </>
  )
}

/* ------------------------------------------------------------------ Nội bộ */

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <span className="w-[92px] shrink-0 text-ink-4">{label}</span>
      <span className="min-w-0 flex-1 break-all text-ink-2" title={value}>{value}</span>
    </div>
  )
}

/**
 * Callback ref cho ô chọn thư mục: đặt `webkitdirectory`/`directory` bằng DOM (chưa vào chuẩn HTML nên
 * kiểu của React không nhận, còn `{...{ webkitdirectory: '' }}` thì ESLint báo prop không hợp lệ).
 * Dùng callback ref thay cho `useEffect` chạy một lần: thuộc tính được gắn MỖI KHI phần tử được gắn vào
 * DOM, kể cả khi React dựng lại thẻ `<input>` — nếu không, nút "Chọn cả thư mục" lặng lẽ thành chọn file lẻ.
 */
function withDirectoryAttributes(el: HTMLInputElement | null): void {
  if (!el) return
  el.setAttribute('webkitdirectory', '')
  el.setAttribute('directory', '')
}

/** Thông điệp lỗi theo mã backend trả về, nói đúng việc người dùng cần làm. */
export function messageForUpload(err: ApiError): string {
  switch (err.code) {
    case 'UPLOAD_ABORTED':
      return 'Đã hủy tải ảnh lên. PACS có thể đã nhận một phần — kiểm tra lại bằng nút "Xem ảnh chụp".'
    case 'STUDY_NOT_FOUND':
      return 'Ca chụp không còn tồn tại — tải lại danh sách.'
    case 'STUDY_CANCELLED':
      return 'Ca chụp đã hủy nên PACS không nhận thêm ảnh.'
    case 'NO_VALID_DICOM':
      return 'Không có file DICOM hợp lệ nào trong lần tải này.'
    case 'STUDY_UID_MISMATCH':
      return 'Tag định danh trong file không khớp ca chụp này — kiểm tra lại đúng bệnh nhân và ca chụp.'
    case 'PACS_UNAVAILABLE':
      return 'Không kết nối được PACS. Thử lại sau hoặc báo kỹ thuật viên hệ thống.'
    case 'HTTP_404':
    case 'HTTP_405':
      return 'Máy chủ không có endpoint POST /studies/{id}/images — backend có thể đang chạy bản cũ, hãy dựng lại backend.'
    case 'HTTP_413':
      return 'File vượt giới hạn dung lượng của máy chủ — tải theo từng chuỗi nhỏ hơn.'
    default:
      return err.message
  }
}
