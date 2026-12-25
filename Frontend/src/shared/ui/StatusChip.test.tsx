import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { STATUS_META, STATUS_ORDER } from '@/shared/lib/status'
import { StatusChip, StatusGlyph } from './StatusChip'

afterEach(cleanup)

/** Hình vẽ đặc trưng của từng `shape` — để phân biệt được khi in đen trắng. */
const SHAPE_MARK: Record<string, string> = {
  clock: 'path',
  square: 'rect',
  dot: 'circle',
  ring: 'circle[stroke-dasharray]',
  check: 'circle',
  cross: 'circle',
}

describe('StatusGlyph / StatusChip', () => {
  it.each(STATUS_ORDER)('%s: glyph có kích thước, màu và hình theo STATUS_META', status => {
    const meta = STATUS_META[status]
    const { container } = render(<StatusGlyph status={status} size={20} />)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('width')).toBe('20')
    expect(svg.getAttribute('height')).toBe('20')
    expect(svg.style.color).not.toBe('')
    expect(svg.querySelector(SHAPE_MARK[meta.shape])).not.toBeNull()
  })

  it('các trạng thái khác hình thì cho SVG khác nhau', () => {
    const shapes = new Map<string, string>()
    for (const s of STATUS_ORDER) {
      const { container } = render(<StatusGlyph status={s} />)
      const html = container.innerHTML.replace(/style="[^"]*"/, '')
      const shape = STATUS_META[s].shape
      if (shapes.has(shape)) expect(shapes.get(shape)).toBe(html)
      shapes.set(shape, html)
      cleanup()
    }
    expect(new Set(shapes.values()).size).toBe(shapes.size)
  })

  it.each(STATUS_ORDER)('%s: chip hiện đúng nhãn tiếng Việt và glyph mặc định 12px', status => {
    const { container } = render(<StatusChip status={status} />)
    expect(container.textContent).toBe(STATUS_META[status].label)
    expect(container.querySelector('svg')?.getAttribute('width')).toBe('12')
  })

  it('icon={false} thì chỉ còn chữ, vẫn giữ màu của trạng thái', () => {
    const { container } = render(<StatusChip status="UNREAD" icon={false} />)
    expect(container.querySelector('svg')).toBeNull()
    expect(container.textContent).toBe(STATUS_META.UNREAD.label)
    expect((container.firstElementChild as HTMLElement).style.color).toBe(STATUS_META.UNREAD.color)
  })
})
