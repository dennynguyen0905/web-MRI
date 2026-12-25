import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchStudy } from '@/features/worklist/api/worklistApi'
import { api } from '@/shared/api/client'
import { mockDbForTests, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import type { AppUser, WorklistRow } from '@/shared/lib/types'
import { ToastProvider } from '@/shared/ui/Toast'
import { preparePrint } from '../lib/printSheet'
import { PrintModal } from './PrintModal'

/* Hộp thoại in thật trong jsdom với mock server; chỉ thay phần mở hộp thoại in của trình duyệt. */

const frame = { print: vi.fn(), dispose: vi.fn() }
vi.mock('../lib/printSheet', () => ({ preparePrint: vi.fn(async () => frame) }))

const user: AppUser = { id: 3, username: 'ktv', fullName: 'KTV (demo)', email: '', departmentId: null, roles: ['TECHNICIAN'] }

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(async () => { await new Promise(r => setTimeout(r, 900)) })

describe('PrintModal — khóa phần chẩn đoán hình ảnh', () => {
  let host: HTMLDivElement
  let root: Root
  let row: WorklistRow

  beforeEach(async () => {
    resetMockState()
    vi.clearAllMocks()
    await api.request({ method: 'POST', path: '/auth/login', body: { username: 'ktv', password: DEMO_PASSWORD } })
    row = await fetchStudy(1)
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const setReport = (status: 'DRAFT' | 'APPROVED') => {
    mockDbForTests.reports.find(r => r.study_id === 1)!.status = status
  }
  const open = async () => {
    await act(async () => {
      root.render(<ToastProvider><PrintModal open onClose={() => {}} row={row} user={user} /></ToastProvider>)
    })
    await settle()
  }
  const option = (label: string) => [...document.querySelectorAll('[role="dialog"] label')]
    .find(l => l.textContent!.includes(label))!
  const box = (label: string) => option(label).querySelector('input')!
  const printButton = () => [...document.querySelectorAll('button')].find(b => b.textContent === 'In / Lưu PDF')!
  const click = async (el: HTMLElement) => { await act(async () => { el.click() }); await settle() }

  it('chưa duyệt: lựa chọn vẫn hiện nhưng bị khóa kèm tooltip, bốn phần còn lại chọn được', async () => {
    setReport('DRAFT')
    await open()
    expect(box('Kết quả chẩn đoán hình ảnh').disabled).toBe(true)
    expect(box('Kết quả chẩn đoán hình ảnh').checked).toBe(false)
    expect(option('Kết quả chẩn đoán hình ảnh').getAttribute('title')).toBe('Báo cáo chưa được duyệt, chưa thể in')
    expect(printButton().disabled).toBe(true)
    for (const label of ['tổng quan khám', 'xét nghiệm', 'Đơn thuốc', 'phẫu thuật']) expect(box(label).disabled).toBe(false)
    await click(box('xét nghiệm'))
    expect(printButton().disabled).toBe(false)
  })

  it('đã duyệt: chọn và in được', async () => {
    setReport('APPROVED')
    await open()
    expect(box('Kết quả chẩn đoán hình ảnh').disabled).toBe(false)
    expect(option('Kết quả chẩn đoán hình ảnh').hasAttribute('title')).toBe(false)
    await click(printButton())
    expect(vi.mocked(preparePrint).mock.calls[0][0].map(s => s.form_code)).toEqual(['PK-03'])
    expect(frame.print).toHaveBeenCalledOnce()
  })

  it('chọn tất cả khi chưa duyệt: in bốn phần và báo rõ tờ chưa in được', async () => {
    setReport('DRAFT')
    await open()
    await click(box('Chọn tất cả'))
    await click(printButton())
    expect(vi.mocked(preparePrint).mock.calls[0][0].map(s => s.form_code)).toEqual(['PK-01', 'PK-02', 'PK-04', 'PK-05'])
    expect(document.body.textContent).toContain('Tờ Kết quả chẩn đoán hình ảnh chưa in được: báo cáo chưa được duyệt')
  })

  it('báo cáo bị mở lại sau khi hộp thoại đã hiện: không in, báo lỗi và khóa lại lựa chọn', async () => {
    setReport('APPROVED')
    await open()
    setReport('DRAFT')
    await click(printButton())
    expect(frame.print).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Báo cáo chưa được duyệt, chưa thể in')
    expect(box('Kết quả chẩn đoán hình ảnh').disabled).toBe(true)
  })
})
