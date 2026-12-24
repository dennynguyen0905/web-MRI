import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AppUser, WorklistRow } from '@/shared/lib/types'
import { ToastProvider } from '@/shared/ui/Toast'
import { UploadImagesModal } from './UploadImagesModal'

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

/** File DICOM tối thiểu: preamble 128 byte + `DICM`. */
const dicomFile = (name: string): File => {
  const bytes = new Uint8Array(132 + 16)
  bytes.set([0x44, 0x49, 0x43, 0x4d], 128)
  return new File([bytes], name, { lastModified: 1_700_000_000_000 })
}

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
