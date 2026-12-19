import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSystemConfig } from '@/shared/lib/systemConfig'
import { renderWithProviders } from '@/test/renderWithProviders'
import { AdminSettingsSection } from './AdminSettingsSection'

/* Cấu hình hệ thống: lưu bền vững vào localStorage, khôi phục mặc định, kiểm tra kết nối NeuroView. */

const T = { timeout: 3000 }

const jsonResponse = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))

const field = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement | HTMLSelectElement

describe('AdminSettingsSection', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    window.localStorage.clear()
  })

  it('hiển thị giá trị mặc định và lưu các tham số mới vào cấu hình hệ thống', async () => {
    renderWithProviders(<AdminSettingsSection />)
    expect(field(/^Số dòng mặc định/).value).toBe('20')
    expect(field(/^Ngưỡng cảnh báo treo khóa mềm/).value).toBe('30')

    fireEvent.change(field(/^Số dòng mặc định/), { target: { value: '50' } })
    fireEvent.change(field(/^Hành vi khi Double-click/), { target: { value: 'VIEWER' } })
    fireEvent.change(field(/^Tự động làm mới/), { target: { value: '60' } })
    fireEvent.change(field(/^Ngưỡng cảnh báo treo khóa mềm/), { target: { value: '45' } })
    fireEvent.change(field(/^Ngưỡng SLA/), { target: { value: '8' } })
    fireEvent.click(screen.getByLabelText('Hiển thị bảng mật độ gọn (Compact)'))
    fireEvent.change(field(/^Địa chỉ máy chủ NeuroView/), { target: { value: '  http://10.0.0.5:8899/  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cấu hình hệ thống' }))

    expect(await screen.findByText('Đã lưu cấu hình hệ thống', {}, T)).toBeTruthy()
    expect(getSystemConfig()).toEqual({
      defaultPageSize: 50,
      doubleClickAction: 'VIEWER',
      autoRefreshSeconds: 60,
      softLockWarnMinutes: 45,
      slaPendingHours: 8,
      neuroviewBaseUrl: 'http://10.0.0.5:8899',
      compactTable: true,
    })
    // Ô URL được chuẩn hóa theo giá trị đã lưu (bỏ khoảng trắng và dấu / cuối).
    expect(field(/^Địa chỉ máy chủ NeuroView/).value).toBe('http://10.0.0.5:8899')
  })

  it('ô ngưỡng để trống thì lưu giá trị mặc định 30 phút / 4 giờ', async () => {
    renderWithProviders(<AdminSettingsSection />)
    fireEvent.change(field(/^Ngưỡng cảnh báo treo khóa mềm/), { target: { value: '' } })
    fireEvent.change(field(/^Ngưỡng SLA/), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng URL' }))
    await screen.findByText('Đã lưu cấu hình hệ thống', {}, T)
    expect(getSystemConfig().softLockWarnMinutes).toBe(30)
    expect(getSystemConfig().slaPendingHours).toBe(4)
  })

  it('Khôi phục mặc định xóa cấu hình đã lưu và đưa form về giá trị gốc', async () => {
    window.localStorage.setItem('vr_ris_system_config_v1', JSON.stringify({
      defaultPageSize: 10, doubleClickAction: 'VIEWER', autoRefreshSeconds: 120,
      softLockWarnMinutes: 60, slaPendingHours: 12, neuroviewBaseUrl: 'http://x:1', compactTable: true,
    }))
    renderWithProviders(<AdminSettingsSection />)
    expect(field(/^Số dòng mặc định/).value).toBe('10')
    expect(field(/^Địa chỉ máy chủ NeuroView/).value).toBe('http://x:1')

    fireEvent.click(screen.getByRole('button', { name: 'Khôi phục mặc định' }))
    expect(await screen.findByText('Đã khôi phục cấu hình hệ thống về mặc định', {}, T)).toBeTruthy()
    expect(window.localStorage.getItem('vr_ris_system_config_v1')).toBeNull()
    expect(field(/^Số dòng mặc định/).value).toBe('20')
    expect(field(/^Hành vi khi Double-click/).value).toBe('REPORT')
    expect(field(/^Tự động làm mới/).value).toBe('0')
    expect(field(/^Ngưỡng SLA/).value).toBe('4')
    expect(field(/^Địa chỉ máy chủ NeuroView/).value).toBe('http://127.0.0.1:8899')
    expect((screen.getByLabelText('Hiển thị bảng mật độ gọn (Compact)') as HTMLInputElement).checked).toBe(false)
  })

  it('kiểm tra kết nối NeuroView thành công: gọi đúng URL vừa nhập và hiện GPU/VRAM', async () => {
    const fetchMock = vi.fn(() => jsonResponse({ sanSang: true, dangChay: null, thietBi: 'cuda', tenThietBi: 'RTX 3060', vramGb: 12 }))
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<AdminSettingsSection />)
    fireEvent.change(field(/^Địa chỉ máy chủ NeuroView/), { target: { value: 'http://127.0.0.1:9900' } })
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra kết nối & Phần cứng GPU' }))

    expect(await screen.findByText(/Kết nối thành công tới NeuroView AI/, {}, T)).toBeTruthy()
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toBe('http://127.0.0.1:9900/api/ai-san-sang')
    expect(getSystemConfig().neuroviewBaseUrl).toBe('http://127.0.0.1:9900')
    expect(screen.getByText('Mô hình SegResNet 3D sẵn sàng')).toBeTruthy()
    expect(screen.getByText('CUDA GPU')).toBeTruthy()
    expect(screen.getAllByText('12 GB VRAM').length).toBeGreaterThan(0)
    expect(screen.getByText('Thiết bị: RTX 3060')).toBeTruthy()
    expect(screen.getByText('• GPU CUDA: RTX 3060 (12 GB VRAM)')).toBeTruthy()
  })

  it('NeuroView chạy CPU, chưa sẵn sàng: toast ghi CPU và không có dòng thiết bị', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse({ sanSang: false, dangChay: null })))
    renderWithProviders(<AdminSettingsSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra kết nối & Phần cứng GPU' }))
    expect(await screen.findByText('Chưa sẵn sàng', {}, T)).toBeTruthy()
    expect(screen.getByText('• CPU: Sẵn sàng')).toBeTruthy()
    expect(screen.queryByText(/^Thiết bị:/)).toBeNull()
  })

  it('kiểm tra kết nối thất bại thì hiện lỗi và xóa kết quả cũ', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => jsonResponse({ sanSang: true, dangChay: null, thietBi: 'cpu' }))
      .mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
    vi.stubGlobal('fetch', fetchMock)
    renderWithProviders(<AdminSettingsSection />)
    const btn = () => screen.getByRole('button', { name: /Kiểm tra kết nối/ })
    fireEvent.click(btn())
    await screen.findByText(/Kết nối thành công tới NeuroView AI/, {}, T)

    fireEvent.click(btn())
    expect(await screen.findByText(/Không kết nối được máy chủ NeuroView tại/, {}, T)).toBeTruthy()
    expect(screen.queryByText(/Kết nối thành công tới NeuroView AI/)).toBeNull()
  })
})
