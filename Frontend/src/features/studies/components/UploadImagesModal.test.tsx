import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCurrentUser } from '@/features/auth/hooks/useAuth'
import { fetchStudy } from '@/features/worklist/api/worklistApi'
import { api } from '@/shared/api/client'
import { ApiError, type HttpUploadRequest } from '@/shared/api/http'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { AppUser, WorklistRow } from '@/shared/lib/types'
import { ToastProvider } from '@/shared/ui/Toast'
import { renderWithProviders, type SeedUsername } from '@/test/renderWithProviders'
import { UploadImagesModal, messageForUpload } from './UploadImagesModal'

/*
 * Hồi quy lỗi "chọn cả thư mục lớn thì danh sách kẹt ở 'Đang đọc header…' rồi trình duyệt đứng hình":
 *   1. `fresh` từng được điền trong hàm cập nhật của `setEntries` → React hoãn chạy → không file nào
 *      được đọc header (kẹt vĩnh viễn);
 *   2. mỗi file một lần `setEntries(map)` + vẽ lại cả bảng → O(N²) → treo với vài nghìn file.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const technician: AppUser = {
  id: 3, username: 'ktv', fullName: 'KTV. Kỹ Thuật (demo)', email: '', departmentId: 1, roles: ['TECHNICIAN'],
}

/** Chỉ dựng những trường modal thật sự đọc. */
const row = {
  study: { id: 11, accessionNumber: 'ACC-TEST-1', studyInstanceUid: null, scheduledAt: '2026-01-01T00:00:00' },
  order: { orderingDoctorName: 'BS. Test' },
  patient: {
    patientCode: 'BN0000001', fullName: 'Bệnh Nhân Thử', dateOfBirth: '1990-01-01', dobPrecision: 'FULL', gender: 'M',
  },
  service: { name: 'MRI sọ não' },
  device: { name: 'Máy MRI 1.5T 01' },
} as unknown as WorklistRow

/** File văn bản như `README.md`, `package.json`… trong một thư mục dự án (không phải DICOM). */
const textFiles = (count: number, salt = 0): File[] =>
  Array.from({ length: count }, (_, i) => new File([`nội dung ${i}`], `${salt}_${i}_README.md`, {
    lastModified: 1_700_000_000_000 + salt * 1_000_000 + i,
  }))

const inFolder = (file: File, relativePath: string): File => {
  Object.defineProperty(file, 'webkitRelativePath', { value: relativePath })
  return file
}

describe('UploadImagesModal — chọn nhiều file', () => {
  let host: HTMLDivElement
  let root: Root

  beforeEach(async () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
    await act(async () => {
      root.render(
        <ToastProvider>
          <UploadImagesModal open onClose={() => {}} row={row} user={technician} onUploaded={() => {}} />
        </ToastProvider>,
      )
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const dropZone = () => document.querySelector<HTMLElement>('.border-dashed')!

  const drop = async (files: File[]) => {
    const event = new Event('drop', { bubbles: true, cancelable: true }) as Event & { dataTransfer?: unknown }
    event.dataTransfer = { files }
    await act(async () => { dropZone().dispatchEvent(event) })
  }

  /** Chờ tới khi không còn dòng "Đang đọc header…" (hoặc hết thời gian). */
  const untilSettled = async (timeoutMs = 5000) => {
    const start = Date.now()
    while (document.body.textContent?.includes('Đang đọc header') && Date.now() - start < timeoutMs) {
      await act(async () => { await new Promise(r => setTimeout(r, 20)) })
    }
  }

  it('không kẹt ở "Đang đọc header…" — mọi file được đọc xong, cả khi chọn nhiều lần liên tiếp', async () => {
    for (const salt of [1, 2, 3]) {
      await drop(textFiles(50, salt))
      await untilSettled()
      expect(document.body.textContent).not.toContain('Đang đọc header')
    }
    expect(document.body.textContent).toContain('File đã chọn (150)')
    expect(document.body.textContent).toContain('Không phải file DICOM')
  })

  it('nhận file DICOM hợp lệ cùng lúc với file lạ', async () => {
    await drop([dicomFile('IM_0001'), ...textFiles(5, 9)])
    await untilSettled()
    expect(document.body.textContent).toContain('DICOM hợp lệ')
    expect(document.body.textContent).toContain('1 ảnh DICOM sẽ gửi')
    expect(document.body.textContent).toContain('5 file bị loại')
  })

  it('1.500 file: xử lý xong trong thời gian hợp lý và chỉ vẽ 200 dòng', async () => {
    const started = Date.now()
    await drop(textFiles(1500, 5))
    await untilSettled(15000)
    const elapsed = Date.now() - started

    expect(document.body.textContent).not.toContain('Đang đọc header')
    expect(document.body.textContent).toContain('File đã chọn (1500)')
    expect(document.querySelectorAll('tbody tr').length).toBeLessThanOrEqual(201) // 200 dòng + dòng tóm tắt
    expect(document.body.textContent).toContain('còn 1300 file nữa')
    // Bản cũ (cập nhật từng file, vẽ lại cả bảng) mất hàng chục giây ở mức này.
    expect(elapsed).toBeLessThan(10000)
  }, 30000)

  it('chặn khi chọn quá nhiều file và nhắc chọn đúng thư mục', async () => {
    await drop(textFiles(5001, 7))
    expect(document.body.textContent).toContain('vượt giới hạn')
    expect(document.body.textContent).not.toContain('File đã chọn')
  })

  it('bỏ qua file trong node_modules / .git khi chọn cả thư mục dự án', async () => {
    const files = [
      inFolder(dicomFile('IM_0001'), 'ca-01/series-1/IM_0001'),
      inFolder(new File(['x'], 'index.js', { lastModified: 1 }), 'ca-01/node_modules/pkg/index.js'),
      inFolder(new File(['x'], 'HEAD', { lastModified: 2 }), 'ca-01/.git/HEAD'),
    ]
    await drop(files)
    await untilSettled()
    expect(document.body.textContent).toContain('File đã chọn (1)')
    expect(document.body.textContent).toContain('1 ảnh DICOM sẽ gửi')
  })

  it('chọn lại đúng file đã có thì không thêm dòng trùng', async () => {
    const files = textFiles(10, 4)
    await drop(files)
    await untilSettled()
    await drop(files)
    await untilSettled()
    expect(document.body.textContent).toContain('File đã chọn (10)')
  })
})

/*
 * "Tải ảnh lên PACS": chọn/kéo–thả file, đọc header DICOM ngay trong trình duyệt để cảnh báo
 * (lẫn ca, lẫn bệnh nhân, sai modality, vượt dung lượng), tự chuyển NIfTI → DICOM, rồi gửi qua
 * `POST /studies/{id}/images` (mock). **Mọi file đều dựng giả trong bộ nhớ** — UID dưới nhánh thử
 * nghiệm `1.2.826.0.1.3680043`, không có dữ liệu bệnh nhân thật (`AGENTS.md` mục 3).
 */

const UID_A = '1.2.826.0.1.3680043.10.1338.901.1'
const UID_B = '1.2.826.0.1.3680043.10.1338.902.1'

type El = [group: number, element: number, vr: string, value: string]

function dicomBytes(elements: El[]): Uint8Array {
  const chunks: number[] = []
  const pushU16 = (v: number) => { chunks.push(v & 0xff, (v >> 8) & 0xff) }
  const pushAscii = (text: string) => { for (const ch of text) chunks.push(ch.charCodeAt(0)) }
  const pushElement = ([group, element, vr, value]: El) => {
    const padded = value.length % 2 === 0 ? value : `${value}\0`
    pushU16(group); pushU16(element); pushAscii(vr); pushU16(padded.length); pushAscii(padded)
  }
  for (let i = 0; i < 128; i++) chunks.push(0)
  pushAscii('DICM')
  pushElement([0x0002, 0x0010, 'UI', '1.2.840.10008.1.2.1'])
  for (const el of elements) pushElement(el)
  return new Uint8Array(chunks)
}

function dicomFile(name: string, opts: { uid?: string; modality?: string; patientId?: string; series?: string; instance?: string } = {}): File {
  const els: El[] = [
    [0x0008, 0x0060, 'CS', opts.modality ?? 'MR'],
    [0x0010, 0x0020, 'LO', opts.patientId ?? 'BN-TEST-01'],
    [0x0020, 0x000d, 'UI', opts.uid ?? UID_A],
    [0x0020, 0x000e, 'UI', `${opts.uid ?? UID_A}.${opts.series ?? '1'}`],
    [0x0020, 0x0011, 'IS', opts.series ?? '1'],
    [0x0020, 0x0013, 'IS', opts.instance ?? '1'],
  ]
  return new File([dicomBytes(els).buffer as ArrayBuffer], name, { type: 'application/dicom' })
}

/** NIfTI-1 một file (`n+1`) 4×4×2 int16, dữ liệu bịa. */
function niftiFile(name = 'brain_t1.nii'): File {
  const [nx, ny, nz] = [4, 4, 2]
  const header = new DataView(new ArrayBuffer(348))
  header.setInt32(0, 348, true)
  header.setInt16(40, 3, true)
  header.setInt16(42, nx, true)
  header.setInt16(44, ny, true)
  header.setInt16(46, nz, true)
  header.setInt16(48, 1, true)
  header.setInt16(70, 4, true)
  header.setInt16(72, 16, true)
  header.setFloat32(76, 1, true)
  header.setFloat32(80, 1, true)
  header.setFloat32(84, 1, true)
  header.setFloat32(88, 1, true)
  header.setFloat32(108, 352, true)
  for (let i = 0; i < 3; i++) header.setUint8(344 + i, 'n+1'.charCodeAt(i))
  const voxels = nx * ny * nz
  const full = new Uint8Array(352 + voxels * 2)
  full.set(new Uint8Array(header.buffer), 0)
  const body = new DataView(full.buffer, 352)
  for (let i = 0; i < voxels; i++) body.setInt16(i * 2, i * 10, true)
  return new File([full], name)
}

const plainFile = (name: string, size = 300) => new File([new Uint8Array(size).fill(0x41)], name)

function bigZip(name: string, size: number): File {
  const f = new File([new Uint8Array(10)], name)
  Object.defineProperty(f, 'size', { value: size })
  return f
}

async function loadRow(id: number): Promise<WorklistRow> {
  await api.request({ method: 'POST', path: '/auth/login', body: { username: 'admin', password: DEMO_PASSWORD } })
  return fetchStudy(id)
}

function Harness({ row, open, onClose, onUploaded }: {
  row: WorklistRow | null; open: boolean; onClose: () => void; onUploaded: () => void
}) {
  const user = useCurrentUser()
  return <UploadImagesModal open={open} onClose={onClose} row={row} user={user} onUploaded={onUploaded} />
}

async function renderModal(username: SeedUsername, row: WorklistRow | null, open = true) {
  const onClose = vi.fn()
  const onUploaded = vi.fn()
  renderWithProviders(<Harness row={row} open={open} onClose={onClose} onUploaded={onUploaded} />, { username })
  if (open && row) await screen.findByText('Tải ảnh lên PACS', { selector: 'div' }, { timeout: 3000 })
  return { onClose, onUploaded }
}

const fileInputs = () => [...document.querySelectorAll<HTMLInputElement>('input[type="file"]')]
const addFiles = (files: File[]) => fireEvent.change(fileInputs()[0], { target: { files } })
const submitButton = () => screen.getByRole('button', { name: /Tải lên PACS|Đang tải lên…/ }) as HTMLButtonElement

describe('UploadImagesModal', () => {
  beforeEach(() => resetMockState())
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('đóng hoặc không có ca thì không hiển thị', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row, false)
    await renderModal('ktv', null, true)
    await new Promise(r => setTimeout(r, 300))
    expect(screen.queryByText('Kéo file DICOM hoặc NIfTI vào đây, hoặc chọn từ máy')).toBeNull()
  })

  it('mở ra: hiện thông tin ca, chưa chọn file, nút tải lên khóa; ô chọn thư mục có webkitdirectory', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row)
    expect(screen.getByText(`${row.patient.patientCode} — ${row.patient.fullName}`)).toBeTruthy()
    expect(screen.getByText('Chưa có ảnh trong PACS')).toBeTruthy()
    expect(screen.getByText('Chưa chọn file nào')).toBeTruthy()
    expect(submitButton().disabled).toBe(true)
    expect(fileInputs()[1].hasAttribute('webkitdirectory')).toBe(true)
    expect(fileInputs()[1].hasAttribute('directory')).toBe(true)
  })

  it('BS CĐHA chỉ xem: báo thiếu quyền, nút chọn file khóa', async () => {
    const row = await loadRow(7)
    await renderModal('bscdha', row)
    expect(screen.getByText(/Bạn chỉ xem được màn này\./)).toBeTruthy()
    expect((screen.getByRole('button', { name: /Chọn file/ }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: /Chọn cả thư mục/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('phân loại file: DICOM hợp lệ, zip, ảnh PNG, file không có DICM, file rỗng', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row)
    addFiles([
      dicomFile('IM_0001.dcm', { series: '3', instance: '7' }),
      plainFile('chuoi.zip'),
      plainFile('anh.png'),
      plainFile('IM_RAC'),
      new File([], 'rong.dcm'),
    ])
    expect(await screen.findByText('DICOM hợp lệ', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText('File nén, PACS sẽ giải nén')).toBeTruthy()
    expect(screen.getByText(/Ảnh thường \(PNG\/JPEG\)/)).toBeTruthy()
    expect(await screen.findByText('Không phải file DICOM — thiếu dấu hiệu "DICM" ở đầu file')).toBeTruthy()
    expect(screen.getByText('File rỗng (0 byte)')).toBeTruthy()
    expect(screen.getByText('File đã chọn (5)')).toBeTruthy()
    expect(screen.getByText(/2 ảnh DICOM sẽ gửi/)).toBeTruthy()
    expect(screen.getByText(/3 file bị loại/)).toBeTruthy()
    expect(screen.getByText('3 / 7')).toBeTruthy()
    expect(screen.getByText('zip')).toBeTruthy()
    expect(screen.getByText(UID_A)).toBeTruthy()
    expect(screen.getByText('1 chuỗi ảnh')).toBeTruthy()
    expect(submitButton().disabled).toBe(false)
  })

  it('chọn trùng file thì bỏ qua; bỏ từng file và "Bỏ hết" làm rỗng danh sách', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row)
    const f = dicomFile('IM_0001.dcm')
    addFiles([f])
    await screen.findByText('DICOM hợp lệ', {}, { timeout: 3000 })
    addFiles([f, plainFile('chuoi.zip')])
    await screen.findByText('File đã chọn (2)', {}, { timeout: 3000 })
    addFiles([])
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ chuoi.zip' }))
    expect(screen.getByText('File đã chọn (1)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Bỏ hết/ }))
    expect(screen.queryByText(/File đã chọn/)).toBeNull()
    expect(screen.getByText('Chưa chọn file nào')).toBeTruthy()
  })

  it('cảnh báo lẫn ca, lẫn bệnh nhân và modality không phải MR', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row)
    addFiles([
      dicomFile('a.dcm', { uid: UID_A, patientId: 'BN-1' }),
      dicomFile('b.dcm', { uid: UID_B, patientId: 'BN-2', modality: 'CT' }),
    ])
    expect(await screen.findByText(/thuộc 2 StudyInstanceUID khác nhau/, {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText(/nhiều PatientID khác nhau/)).toBeTruthy()
    expect(screen.getByText('Modality trong file là CT, không phải MR (MRI).')).toBeTruthy()
    expect(screen.getByText('Cần kiểm lại (3)')).toBeTruthy()
    expect(screen.getByText('Không đọc được')).toBeTruthy()
  })

  it('UID trong file khác UID ca đã có trong RIS thì cảnh báo PACS sẽ lưu thành study khác', async () => {
    const row = await loadRow(5)
    await renderModal('ktv', row)
    addFiles([dicomFile('a.dcm', { uid: UID_A })])
    expect(await screen.findByText(/StudyInstanceUID trong file khác UID ca chụp đang có trong RIS/, {}, { timeout: 3000 })).toBeTruthy()
  })

  it('tổng dung lượng vượt giới hạn thì cảnh báo và khóa nút tải lên', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row)
    const gb = 1024 * 1024 * 1024
    addFiles([bigZip('a.zip', 0.9 * gb), bigZip('b.zip', 0.9 * gb), bigZip('c.zip', 0.9 * gb)])
    expect(await screen.findByText(/vượt .* — nên tải theo từng chuỗi\./, {}, { timeout: 3000 })).toBeTruthy()
    expect(submitButton().disabled).toBe(true)
  })

  it('KTV tải lên thành công: gọi mock, hiện kết quả PACS, báo toast, ca nhận UID từ file', async () => {
    const row = await loadRow(7)
    const { onUploaded } = await renderModal('ktv', row)
    addFiles([dicomFile('IM_0001.dcm')])
    await screen.findByText('DICOM hợp lệ', {}, { timeout: 3000 })
    fireEvent.click(submitButton())
    expect(await screen.findByText('Đã tải ảnh lên PACS', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText('PACS đã nhận ảnh')).toBeTruthy()
    expect(screen.getAllByText(/1 ảnh · 1 chuỗi/).length).toBeGreaterThan(0)
    expect(onUploaded).toHaveBeenCalledTimes(1)
    expect(mockDbForTests.studies.find(s => s.id === 7)!.study_instance_uid).toBe(UID_A)
    // Có kết quả rồi thì đóng không hỏi lại.
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(screen.queryByText('Thoát mà không tải lên?')).toBeNull()
  })

  it('PACS từ chối một số file thì báo warning và liệt kê file bị từ chối', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row)
    vi.spyOn(api, 'requestUpload').mockResolvedValueOnce({
      study_id: 7, study_instance_uid: null, instances_received: 1, series_received: 1,
      rejected: [{ filename: 'hong.dcm', reason: 'Hỏng dữ liệu' }], study_status: 'SCHEDULED',
    } as never)
    addFiles([dicomFile('IM_0001.dcm')])
    await screen.findByText('DICOM hợp lệ', {}, { timeout: 3000 })
    fireEvent.click(submitButton())
    expect(await screen.findByText('Đã gắn ảnh vào ca, một số file không được gắn', {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText('1 file không được gắn vào ca:')).toBeTruthy()
    expect(screen.getByText('hong.dcm — Hỏng dữ liệu')).toBeTruthy()
  })

  it('ca đã hủy: mock trả 409 STUDY_CANCELLED, hiện thông điệp theo mã', async () => {
    const row = await loadRow(12)
    const { onUploaded } = await renderModal('ktv', row)
    addFiles([dicomFile('IM_0001.dcm')])
    await screen.findByText('DICOM hợp lệ', {}, { timeout: 3000 })
    fireEvent.click(submitButton())
    expect((await screen.findAllByText('Ca chụp đã hủy nên PACS không nhận thêm ảnh.', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
    expect(screen.getByText('Không tải được ảnh lên')).toBeTruthy()
    expect(onUploaded).not.toHaveBeenCalled()
  })

  it('lỗi mạng (không phải ApiError) thì hiện thông điệp chung', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row)
    vi.spyOn(api, 'requestUpload').mockRejectedValueOnce(new TypeError('Failed to fetch'))
    addFiles([dicomFile('IM_0001.dcm')])
    await screen.findByText('DICOM hợp lệ', {}, { timeout: 3000 })
    fireEvent.click(submitButton())
    expect((await screen.findAllByText('Không gọi được máy chủ, thử lại.', {}, { timeout: 3000 })).length).toBeGreaterThan(0)
  })

  it('đang tải thì hiện tiến độ; bấm "Hủy tải lên" thì dừng, báo đã hủy nhưng không bật toast lỗi', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row)
    vi.spyOn(api, 'requestUpload').mockImplementation((req: HttpUploadRequest) => new Promise((_, reject) => {
      req.onProgress?.(0.4)
      req.signal?.addEventListener('abort', () => reject(new ApiError(0, 'UPLOAD_ABORTED', 'aborted')))
    }))
    addFiles([dicomFile('IM_0001.dcm')])
    await screen.findByText('DICOM hợp lệ', {}, { timeout: 3000 })
    fireEvent.click(submitButton())
    expect(await screen.findByRole('button', { name: 'Đang tải lên… 40%' })).toBeTruthy()
    expect(screen.getByText(/Đang gửi 1 file .* tới PACS — 40%/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Bỏ IM_0001.dcm' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Hủy tải lên/ }))
    expect(await screen.findByText(/Đã hủy tải ảnh lên\./, {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.queryByText('Không tải được ảnh lên')).toBeNull()
  })

  it('kéo file qua vùng chọn thì tô viền, rời ra thì bỏ tô viền', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row)
    const zone = screen.getByText('Kéo file DICOM hoặc NIfTI vào đây, hoặc chọn từ máy').parentElement!
    fireEvent.dragOver(zone)
    expect(zone.className).toContain('border-brand-500')
    fireEvent.dragLeave(zone)
    expect(zone.className).not.toContain('border-brand-500')
  })

  it('thả file vào vùng chọn thì thêm vào danh sách và đọc header', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row)
    const zone = screen.getByText('Kéo file DICOM hoặc NIfTI vào đây, hoặc chọn từ máy').parentElement!
    fireEvent.drop(zone, { dataTransfer: { files: [dicomFile('keo.dcm')] } })
    expect(await screen.findByText('keo.dcm', {}, { timeout: 3000 })).toBeTruthy()
    expect(await screen.findByText('DICOM hợp lệ', {}, { timeout: 3000 })).toBeTruthy()
  })

  it('thả file ngay sau dragOver (như trình duyệt thật) vẫn đọc được header', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row)
    const zone = screen.getByText('Kéo file DICOM hoặc NIfTI vào đây, hoặc chọn từ máy').parentElement!
    fireEvent.dragOver(zone)
    fireEvent.drop(zone, { dataTransfer: { files: [dicomFile('keo.dcm')] } })
    expect(await screen.findByText('DICOM hợp lệ', {}, { timeout: 3000 })).toBeTruthy()
  })

  it('chọn qua ô thư mục cũng thêm được file; nút chọn bấm vào ô input ẩn', async () => {
    const row = await loadRow(7)
    await renderModal('ktv', row)
    const clickFile = vi.spyOn(fileInputs()[0], 'click')
    const clickFolder = vi.spyOn(fileInputs()[1], 'click')
    fireEvent.click(screen.getByRole('button', { name: /Chọn file/ }))
    fireEvent.click(screen.getByRole('button', { name: /Chọn cả thư mục/ }))
    expect(clickFile).toHaveBeenCalled()
    expect(clickFolder).toHaveBeenCalled()
    fireEvent.change(fileInputs()[1], { target: { files: [dicomFile('thu-muc.dcm')] } })
    expect(await screen.findByText('thu-muc.dcm', {}, { timeout: 3000 })).toBeTruthy()
  })

  it('NIfTI tự chuyển sang DICOM: hiện số ảnh đã chuyển, cảnh báo ảnh dẫn xuất và tải lên được', async () => {
    const row = await loadRow(7)
    const { onUploaded } = await renderModal('ktv', row)
    addFiles([niftiFile()])
    expect(await screen.findByText(/Đã chuyển thành 2 ảnh DICOM/, {}, { timeout: 3000 })).toBeTruthy()
    expect(screen.getByText('NIfTI', { selector: 'td' })).toBeTruthy()
    expect(screen.getByText(/ImageType = DERIVED \/ SECONDARY/)).toBeTruthy()
    expect(screen.getByText(/2 ảnh DICOM sẽ gửi/)).toBeTruthy()
    fireEvent.click(submitButton())
    expect(await screen.findByText('Đã tải ảnh lên PACS', {}, { timeout: 3000 })).toBeTruthy()
    expect(onUploaded).toHaveBeenCalled()
  })

  it('NIfTI hỏng thì dòng đó bị loại kèm lý do và ghi log kỹ thuật', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const row = await loadRow(7)
    await renderModal('ktv', row)
    addFiles([plainFile('hong.nii', 100)])
    await waitFor(() => expect(screen.getByText('File đã chọn (1)')).toBeTruthy())
    await waitFor(() => expect(document.querySelector('tr.bg-\\[\\#fdf2f2\\]')).not.toBeNull(), { timeout: 3000 })
    expect(screen.getByText(/1 file bị loại/)).toBeTruthy()
    await waitFor(() => expect(errSpy.mock.calls.some(c => String(c[0]).includes('[nifti] đọc header thất bại: hong.nii'))).toBe(true))
  })

  it('đã chọn file mà bấm Đóng thì hỏi lại; xác nhận thì gọi onClose', async () => {
    const row = await loadRow(7)
    const { onClose } = await renderModal('ktv', row)
    addFiles([plainFile('chuoi.zip')])
    await screen.findByText('File nén, PACS sẽ giải nén', {}, { timeout: 3000 })
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(await screen.findByText('Thoát mà không tải lên?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục sửa' }))
    await waitFor(() => expect(screen.queryByText('Thoát mà không tải lên?')).toBeNull())
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Thoát' }))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('messageForUpload', () => {
  const msg = (code: string, message = 'gốc') => messageForUpload(new ApiError(400, code, message))

  it('mỗi mã lỗi backend có thông điệp nói đúng việc cần làm', () => {
    expect(msg('UPLOAD_ABORTED')).toMatch(/Đã hủy tải ảnh lên/)
    expect(msg('STUDY_NOT_FOUND')).toBe('Ca chụp không còn tồn tại — tải lại danh sách.')
    expect(msg('STUDY_CANCELLED')).toBe('Ca chụp đã hủy nên PACS không nhận thêm ảnh.')
    expect(msg('NO_VALID_DICOM')).toBe('Không có file DICOM hợp lệ nào trong lần tải này.')
    expect(msg('STUDY_UID_MISMATCH')).toMatch(/không khớp ca chụp này/)
    expect(msg('PACS_UNAVAILABLE')).toMatch(/Không kết nối được PACS/)
    expect(msg('HTTP_404')).toMatch(/không có endpoint POST \/studies\/\{id\}\/images/)
    expect(msg('HTTP_405')).toBe(msg('HTTP_404'))
    expect(msg('HTTP_413')).toMatch(/vượt giới hạn dung lượng/)
    expect(msg('KHAC', 'Thông điệp gốc')).toBe('Thông điệp gốc')
  })
})
