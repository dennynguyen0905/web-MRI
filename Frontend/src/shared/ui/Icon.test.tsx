import { cleanup, render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import * as Icons from './Icon'

afterEach(cleanup)

const entries = Object.entries(Icons) as [string, (p: { size?: number; className?: string }) => ReactElement][]

describe('Icon', () => {
  it('xuất đủ bộ icon dùng chung', () => {
    expect(entries.length).toBeGreaterThanOrEqual(30)
  })

  it.each(entries)('%s: mặc định 16px, nét theo currentColor, có nội dung vẽ', (_name, Ico) => {
    const { container } = render(<Ico />)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('width')).toBe('16')
    expect(svg.getAttribute('height')).toBe('16')
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24')
    expect(svg.getAttribute('stroke')).toBe('currentColor')
    expect(svg.getAttribute('fill')).toBe('none')
    expect(svg.children.length).toBeGreaterThan(0)
  })

  it('nhận size và props SVG khác (className, aria-hidden)', () => {
    const { container } = render(<Icons.Search size={13} className="ico" aria-hidden="true" />)
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('width')).toBe('13')
    expect(svg.getAttribute('class')).toBe('ico')
    expect(svg.getAttribute('aria-hidden')).toBe('true')
  })

  it('Sort dùng nét mảnh hơn các icon khác', () => {
    const { container } = render(<Icons.Sort />)
    expect(container.querySelector('svg')?.getAttribute('stroke-width')).toBe('1.4')
  })
})
