import { beforeEach, describe, expect, it } from 'vitest'
import { getNeuroViewBaseUrl } from '@/features/studies/api/neuroviewApi'
import {
  getDefaultSystemConfig, getSystemConfig, resetSystemConfig, resolveUrlForActiveHost, updateSystemConfig,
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
