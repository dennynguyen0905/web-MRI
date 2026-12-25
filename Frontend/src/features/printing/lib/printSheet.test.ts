import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { printHtml } from './printSheet'

describe('printHtml', () => {
  const fakeWin = { focus: vi.fn(), print: vi.fn() }
  const winDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow')!
  const docDesc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentDocument')!

  beforeEach(() => {
    vi.useFakeTimers()
    fakeWin.focus.mockClear()
    fakeWin.print.mockClear()
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { configurable: true, get: () => fakeWin })
  })
  afterEach(() => {
    vi.useRealTimers()
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', winDesc)
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentDocument', docDesc)
    document.body.innerHTML = ''
  })

  it('đưa HTML vào iframe ẩn, gọi print() ngay khi tài liệu sẵn sàng rồi gỡ iframe sau 1 giây', () => {
    printHtml('<!doctype html><html><body><p id="x">Nội dung in</p></body></html>')
    const frame = document.querySelector('iframe')!
    expect(frame.getAttribute('aria-hidden')).toBe('true')
    expect(frame.style.width).toBe('0px')
    expect(frame.contentDocument?.getElementById('x')?.textContent).toBe('Nội dung in')
    expect(fakeWin.focus).toHaveBeenCalledTimes(1)
    expect(fakeWin.print).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(999)
    expect(document.body.contains(frame)).toBe(true)
    vi.advanceTimersByTime(1)
    expect(document.body.contains(frame)).toBe(false)
  })

  it('tài liệu chưa tải xong thì chờ sự kiện load mới gọi print()', () => {
    const written: string[] = []
    const fakeDoc = { readyState: 'loading', open: vi.fn(), write: (h: string) => written.push(h), close: vi.fn() }
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentDocument', { configurable: true, get: () => fakeDoc })
    printHtml('<p>chờ tải</p>')
    expect(written).toEqual(['<p>chờ tải</p>'])
    expect(fakeWin.print).not.toHaveBeenCalled()
    const frame = document.querySelector('iframe')!
    ;(frame.onload as unknown as () => void)()
    expect(fakeWin.print).toHaveBeenCalledTimes(1)
  })

  it('không lấy được contentDocument thì gỡ iframe và không in', () => {
    Object.defineProperty(HTMLIFrameElement.prototype, 'contentDocument', { configurable: true, get: () => null })
    printHtml('<p>x</p>')
    expect(document.querySelector('iframe')).toBeNull()
    expect(fakeWin.print).not.toHaveBeenCalled()
  })
})
