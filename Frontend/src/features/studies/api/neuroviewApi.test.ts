import { describe, expect, it } from 'vitest'
import { createMockClient } from '@/shared/api/mock/mockClient'
import { getNeuroViewBaseUrl } from './neuroviewApi'

describe('NeuroView viewer-link & RBAC ingestion contract', () => {
  it('mặc định trỏ tới http://127.0.0.1:8899', () => {
    expect(getNeuroViewBaseUrl()).toBe('http://127.0.0.1:8899')
  })

  it('KTV có thể gắn study_instance_uid mới, chuyển T2 sang UNREAD và BS CĐHA lấy được viewer_url /mo-ca?uid=...', async () => {
    const client = createMockClient()
    // 1. Đăng nhập KTV (TECHNICIAN)
    await client.request({ method: 'POST', path: '/auth/login', body: { username: 'ktv', password: '123456' } })
    const newUid = '1.2.826.0.1.3680043.8.498.99999901'
    const updated = await client.request<{ id: number; study_instance_uid: string }>({
      method: 'PATCH',
      path: '/studies/31',
      body: { study_instance_uid: newUid },
    })
    expect(updated.study_instance_uid).toBe(newUid)

    const transitioned = await client.request<{ study: { status: string } }>({
      method: 'POST',
      path: '/studies/31/transitions',
      body: { to_status: 'UNREAD', reason: null },
    })
    expect(transitioned.study.status).toBe('UNREAD')

    // 2. Đăng nhập BS CĐHA (RADIOLOGIST): bị chặn đặt UID (403) nhưng mở được viewer-link
    await client.request({ method: 'POST', path: '/auth/login', body: { username: 'bscdha', password: '123456' } })
    await expect(
      client.request({ method: 'PATCH', path: '/studies/31', body: { study_instance_uid: '1.2.3.4' } }),
    ).rejects.toMatchObject({ status: 403 })

    const link = await client.request<{ viewer_url: string; study_instance_uid: string }>({
      method: 'GET',
      path: '/studies/31/viewer-link',
    })
    expect(link.study_instance_uid).toBe(newUid)
    expect(link.viewer_url).toBe(`http://127.0.0.1:8899/mo-ca?uid=${encodeURIComponent(newUid)}`)
  })
})
