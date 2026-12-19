import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'
import { renderApp } from '@/test/renderWithProviders'

describe('App: đăng nhập và định tuyến theo vai trò', () => {
  beforeEach(() => resetMockState())
  afterEach(() => cleanup())

  const login = (username: string, password = DEMO_PASSWORD) => {
    fireEvent.change(screen.getByLabelText('Tên đăng nhập'), { target: { value: username } })
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: password } })
    fireEvent.click(screen.getByRole('button', { name: /đăng nhập/i }))
  }

  it('chưa đăng nhập mà vào /worklist thì về màn đăng nhập', async () => {
    renderApp('/worklist')
    expect(await screen.findByLabelText('Tên đăng nhập')).toBeTruthy()
  })

  it('KTV đăng nhập thì vào danh sách làm việc', async () => {
    renderApp('/login')
    login('ktv')
    await waitFor(() => expect(window.location.pathname).toBe('/worklist'), { timeout: 3000 })
  })

  it('Quản trị đăng nhập thì vào /admin', async () => {
    renderApp('/login')
    login('admin')
    await waitFor(() => expect(window.location.pathname).toBe('/admin'), { timeout: 3000 })
  })

  it('sai mật khẩu thì hiện lỗi và vẫn ở màn đăng nhập', async () => {
    renderApp('/login')
    login('ktv', 'sai-mat-khau')
    expect(await screen.findByText('Tên đăng nhập hoặc mật khẩu không đúng.', {}, { timeout: 3000 })).toBeTruthy()
    expect(window.location.pathname).toBe('/login')
  })
})
