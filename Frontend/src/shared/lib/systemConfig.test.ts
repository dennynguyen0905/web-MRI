import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getNeuroViewBaseUrl } from '@/features/studies/api/neuroviewApi'
import {
  getDefaultSystemConfig, getSystemConfig, resetSystemConfig, resolveUrlForActiveHost, updateSystemConfig,
  useSystemConfig,
} from './systemConfig'

describe('systemConfig', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('returns sane defaults and persists normalized updates', () => {
    const def = getDefaultSystemConfig()
    expect(def.defaultPageSize).toBe(20)
    expect(def.doubleClickAction).toBe('REPORT')
    expect(def.softLockWarnMinutes).toBe(30)

    const updated = updateSystemConfig({
      defaultPageSize: 50,
      doubleClickAction: 'VIEWER',
      autoRefreshSeconds: 60,
      softLockWarnMinutes: 45,
      neuroviewBaseUrl: 'http://127.0.0.1:9900/',
    })

    expect(updated.defaultPageSize).toBe(50)
    expect(updated.doubleClickAction).toBe('VIEWER')
    expect(updated.neuroviewBaseUrl).toBe('http://127.0.0.1:9900')
    expect(getSystemConfig().softLockWarnMinutes).toBe(45)
    expect(getNeuroViewBaseUrl()).toBe('http://127.0.0.1:9900')

    const restored = resetSystemConfig()
    expect(restored.defaultPageSize).toBe(20)
    expect(getSystemConfig().doubleClickAction).toBe('REPORT')
  })

  it('maps loopback NeuroView URL to active Tailscale host while preserving localhost', () => {
    expect(resolveUrlForActiveHost('http://127.0.0.1:8899', 'localhost')).toBe('http://127.0.0.1:8899')
    expect(resolveUrlForActiveHost('http://127.0.0.1:8899', '127.0.0.1')).toBe('http://127.0.0.1:8899')
    expect(resolveUrlForActiveHost('http://127.0.0.1:8899', '100.122.20.94')).toBe('http://100.122.20.94:8899')
    expect(resolveUrlForActiveHost('http://127.0.0.1:8899', '1ada2000.tail9f141f.ts.net')).toBe(
      'http://1ada2000.tail9f141f.ts.net:8899',
    )
  })
})

const KEY = 'vr_ris_system_config_v1'

describe('systemConfig — chuẩn hóa giá trị đọc từ localStorage', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('giá trị ngoài danh sách cho phép quay về mặc định; số bị kẹp trong khoảng và làm tròn', () => {
    window.localStorage.setItem(KEY, JSON.stringify({
      defaultPageSize: 33,
      doubleClickAction: 'XYZ',
      autoRefreshSeconds: 45,
      softLockWarnMinutes: 1,
      slaPendingHours: 1000,
      neuroviewBaseUrl: '   ',
      compactTable: 'yes',
    }))
    const def = getDefaultSystemConfig()
    expect(getSystemConfig()).toEqual({
      defaultPageSize: 20,
      doubleClickAction: 'REPORT',
      autoRefreshSeconds: 0,
      softLockWarnMinutes: 5,
      slaPendingHours: 72,
      neuroviewBaseUrl: def.neuroviewBaseUrl,
      compactTable: true,
    })
  })

  it('giới hạn trên/dưới còn lại và giá trị hợp lệ được giữ', () => {
    window.localStorage.setItem(KEY, JSON.stringify({
      defaultPageSize: 10, autoRefreshSeconds: 120, softLockWarnMinutes: 999.6, slaPendingHours: 0.2,
      neuroviewBaseUrl: ' http://pacs.local:8042/ ',
    }))
    const c = getSystemConfig()
    expect(c.defaultPageSize).toBe(10)
    expect(c.autoRefreshSeconds).toBe(120)
    expect(c.softLockWarnMinutes).toBe(480)
    expect(c.slaPendingHours).toBe(1)
    expect(c.neuroviewBaseUrl).toBe('http://pacs.local:8042')
    expect(c.compactTable).toBe(false)
  })

  it('số không hữu hạn / sai kiểu dùng mặc định', () => {
    const c = updateSystemConfig({
      softLockWarnMinutes: Number.NaN,
      slaPendingHours: Infinity,
      autoRefreshSeconds: 30,
    })
    expect(c.softLockWarnMinutes).toBe(30)
    expect(c.slaPendingHours).toBe(4)
    expect(c.autoRefreshSeconds).toBe(30)
  })

  it('JSON hỏng hoặc giá trị null trong storage thì trả mặc định', () => {
    window.localStorage.setItem(KEY, '{hỏng')
    expect(getSystemConfig()).toEqual(getDefaultSystemConfig())
    window.localStorage.setItem(KEY, 'null')
    expect(getSystemConfig()).toEqual(getDefaultSystemConfig())
    window.localStorage.setItem(KEY, '42')
    expect(getSystemConfig()).toEqual(getDefaultSystemConfig())
  })

  it('storage ném lỗi (chế độ riêng tư) thì vẫn chạy: đọc ra mặc định, ghi/xóa không vỡ', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('blocked') })
    expect(getSystemConfig()).toEqual(getDefaultSystemConfig())
    expect(updateSystemConfig({ defaultPageSize: 50 }).defaultPageSize).toBe(50)
    expect(resetSystemConfig()).toEqual(getDefaultSystemConfig())
  })
})

describe('resolveUrlForActiveHost — các nhánh còn lại', () => {
  it('URL không phải loopback thì giữ nguyên dù đang mở từ máy khác', () => {
    expect(resolveUrlForActiveHost('http://pacs.example.test:8899/', '100.1.2.3')).toBe('http://pacs.example.test:8899')
  })

  it('chuỗi không phải URL đầy đủ thì giữ nguyên (đã cắt khoảng trắng và dấu /)', () => {
    expect(resolveUrlForActiveHost('  /viewer/  ', '100.1.2.3')).toBe('/viewer')
  })

  it('không truyền hostname thì lấy window.location.hostname (jsdom: localhost)', () => {
    expect(window.location.hostname).toBe('localhost')
    expect(resolveUrlForActiveHost('http://127.0.0.1:8899')).toBe('http://127.0.0.1:8899')
  })

  it('hostname viết hoa / IPv6 loopback vẫn coi là cục bộ', () => {
    expect(resolveUrlForActiveHost('http://localhost:8899', 'LOCALHOST')).toBe('http://localhost:8899')
    expect(resolveUrlForActiveHost('http://localhost:8899', '::1')).toBe('http://localhost:8899')
    expect(resolveUrlForActiveHost('http://localhost:8899/path', 'host.ts.net')).toBe('http://host.ts.net:8899/path')
  })
})

describe('useSystemConfig', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(cleanup)

  it('đọc cấu hình ban đầu, update/reset đồng bộ ngay vào state', () => {
    updateSystemConfig({ defaultPageSize: 10 })
    const { result } = renderHook(() => useSystemConfig())
    expect(result.current.config.defaultPageSize).toBe(10)

    act(() => { result.current.update({ compactTable: true }) })
    expect(result.current.config.compactTable).toBe(true)
    expect(result.current.config.defaultPageSize).toBe(10)

    act(() => { result.current.reset() })
    expect(result.current.config).toEqual(getDefaultSystemConfig())
  })

  it('hai nơi dùng hook cùng nhận thay đổi của nhau', () => {
    const a = renderHook(() => useSystemConfig())
    const b = renderHook(() => useSystemConfig())
    act(() => { a.result.current.update({ doubleClickAction: 'VIEWER' }) })
    expect(b.result.current.config.doubleClickAction).toBe('VIEWER')
  })

  it('sự kiện thay đổi không kèm detail thì đọc lại từ storage', () => {
    const { result } = renderHook(() => useSystemConfig())
    window.localStorage.setItem(KEY, JSON.stringify({ defaultPageSize: 50 }))
    act(() => { window.dispatchEvent(new CustomEvent('vr-ris-system-config-changed')) })
    expect(result.current.config.defaultPageSize).toBe(50)
  })

  it('sự kiện storage từ tab khác: đúng khóa hoặc clear() thì đọc lại, khóa khác thì bỏ qua', () => {
    const { result } = renderHook(() => useSystemConfig())
    window.localStorage.setItem(KEY, JSON.stringify({ slaPendingHours: 8 }))
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'khac' })) })
    expect(result.current.config.slaPendingHours).toBe(4)
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: KEY })) })
    expect(result.current.config.slaPendingHours).toBe(8)

    window.localStorage.clear()
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: null })) })
    expect(result.current.config.slaPendingHours).toBe(4)
  })

  it('gỡ bộ lắng nghe khi unmount', () => {
    const removeSpy = vi.spyOn(window, 'removeEventListener')
    const { unmount } = renderHook(() => useSystemConfig())
    unmount()
    expect(removeSpy).toHaveBeenCalledWith('vr-ris-system-config-changed', expect.any(Function))
    expect(removeSpy).toHaveBeenCalledWith('storage', expect.any(Function))
    removeSpy.mockRestore()
  })
})
