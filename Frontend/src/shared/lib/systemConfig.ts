import { useEffect, useState } from 'react'

const STORAGE_KEY = 'vr_ris_system_config_v1'
const CHANGE_EVENT = 'vr-ris-system-config-changed'

export type DoubleClickAction = 'REPORT' | 'VIEWER'

export interface SystemConfig {
  defaultPageSize: 10 | 20 | 50
  doubleClickAction: DoubleClickAction
  autoRefreshSeconds: 0 | 30 | 60 | 120
  softLockWarnMinutes: number
  slaPendingHours: number
  neuroviewBaseUrl: string
  compactTable: boolean
}

export function getDefaultSystemConfig(): SystemConfig {
  const envBase = (import.meta.env.VITE_OHIF_BASE_URL || 'http://127.0.0.1:8899').replace(/\/$/, '')
  return {
    defaultPageSize: 20,
    doubleClickAction: 'REPORT',
    autoRefreshSeconds: 0,
    softLockWarnMinutes: 30,
    slaPendingHours: 4,
    neuroviewBaseUrl: envBase,
    compactTable: false,
  }
}

const LOOPBACK_HOSTS = new Set(['', 'localhost', '127.0.0.1', '::1', '[::1]'])

/**
 * Khi truy cập từ máy khác qua mạng ảo Tailscale (vd http://100.122.20.94:5173 hoặc *.ts.net),
 * tự động đổi hostname loopback (127.0.0.1/localhost) của NeuroView sang đúng hostname đang mở.
 * Khi truy cập cục bộ (localhost/127.0.0.1), giữ nguyên địa chỉ gốc (127.0.0.1:8899).
 */
export function resolveUrlForActiveHost(rawUrl: string, currentHostname?: string): string {
  const clean = rawUrl.trim().replace(/\/$/, '')
  const activeHost = (
    currentHostname ?? (typeof window !== 'undefined' ? window.location.hostname : '')
  ).trim()
  if (LOOPBACK_HOSTS.has(activeHost.toLowerCase())) {
    return clean
  }
  try {
    const parsed = new URL(clean)
    if (LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
      parsed.hostname = activeHost
      return parsed.toString().replace(/\/$/, '')
    }
  } catch {
    // Giữ nguyên nếu không phải URL đầy đủ
  }
  return clean
}

function normalize(raw: Partial<SystemConfig> | null | undefined): SystemConfig {
  const defaults = getDefaultSystemConfig()
  if (!raw || typeof raw !== 'object') return defaults

  const pageSize = raw.defaultPageSize === 10 || raw.defaultPageSize === 20 || raw.defaultPageSize === 50
    ? raw.defaultPageSize
    : defaults.defaultPageSize

  const doubleClickAction: DoubleClickAction = raw.doubleClickAction === 'VIEWER' ? 'VIEWER' : 'REPORT'

  const autoRefresh = raw.autoRefreshSeconds === 30 || raw.autoRefreshSeconds === 60 || raw.autoRefreshSeconds === 120
    ? raw.autoRefreshSeconds
    : 0

  const softLockWarnMinutes = typeof raw.softLockWarnMinutes === 'number' && Number.isFinite(raw.softLockWarnMinutes)
    ? Math.max(5, Math.min(480, Math.round(raw.softLockWarnMinutes)))
    : defaults.softLockWarnMinutes

  const slaPendingHours = typeof raw.slaPendingHours === 'number' && Number.isFinite(raw.slaPendingHours)
    ? Math.max(1, Math.min(72, Math.round(raw.slaPendingHours)))
    : defaults.slaPendingHours

  const neuroviewBaseUrl = typeof raw.neuroviewBaseUrl === 'string' && raw.neuroviewBaseUrl.trim()
    ? raw.neuroviewBaseUrl.trim().replace(/\/$/, '')
    : defaults.neuroviewBaseUrl

  return {
    defaultPageSize: pageSize,
    doubleClickAction,
    autoRefreshSeconds: autoRefresh,
    softLockWarnMinutes,
    slaPendingHours,
    neuroviewBaseUrl,
    compactTable: Boolean(raw.compactTable),
  }
}

export function getSystemConfig(): SystemConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return getDefaultSystemConfig()
    return normalize(JSON.parse(raw) as Partial<SystemConfig>)
  } catch {
    return getDefaultSystemConfig()
  }
}

export function updateSystemConfig(patch: Partial<SystemConfig>): SystemConfig {
  const next = normalize({ ...getSystemConfig(), ...patch })
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Bỏ qua lỗi quota / private mode
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: next }))
  return next
}

export function resetSystemConfig(): SystemConfig {
  const defaults = getDefaultSystemConfig()
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Bỏ qua
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: defaults }))
  return defaults
}

export function useSystemConfig(): {
  config: SystemConfig
  update: (patch: Partial<SystemConfig>) => SystemConfig
  reset: () => SystemConfig
} {
  const [config, setConfig] = useState<SystemConfig>(() => getSystemConfig())

  useEffect(() => {
    const onCustom = (e: Event) => {
      const custom = e as CustomEvent<SystemConfig>
      setConfig(custom.detail ?? getSystemConfig())
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key == null) {
        setConfig(getSystemConfig())
      }
    }
    window.addEventListener(CHANGE_EVENT, onCustom)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(CHANGE_EVENT, onCustom)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  return {
    config,
    update: updateSystemConfig,
    reset: resetSystemConfig,
  }
}
