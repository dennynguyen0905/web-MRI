import { describe, expect, it } from 'vitest'
import type { WorklistRow } from '@/shared/lib/types'
import { groupByVisit } from './groupByVisit'

const row = (id: number, visitCode: string | null, orderedAt: string) =>
  ({ study: { id }, order: { visitCode, orderedAt } }) as unknown as WorklistRow

const ids = (rows: WorklistRow[]) => rows.map(r => r.study.id)

describe('groupByVisit', () => {
  it('gom các ca cùng LSVV lại cạnh nhau, đợt mới nhất lên trước', () => {
    const out = groupByVisit([
      row(1, 'VV0101', '2026-03-01T08:00:00Z'),
      row(2, 'VV0245', '2026-07-01T08:00:00Z'),
      row(3, 'VV0101', '2026-03-02T08:00:00Z'),
      row(4, 'VV0245', '2026-07-03T08:00:00Z'),
    ])
    expect(ids(out)).toEqual([4, 2, 3, 1])
  })

  it('ca chưa có LSVV xếp cuối, ca mới trước', () => {
    const out = groupByVisit([
      row(1, null, '2026-12-01T08:00:00Z'),
      row(2, 'VV0101', '2026-03-01T08:00:00Z'),
      row(3, null, '2026-12-05T08:00:00Z'),
    ])
    expect(ids(out)).toEqual([2, 3, 1])
  })

  it('không đổi mảng gốc', () => {
    const input = [row(1, 'A', '2026-01-01T00:00:00Z'), row(2, 'B', '2026-02-01T00:00:00Z')]
    groupByVisit(input)
    expect(ids(input)).toEqual([1, 2])
  })
})
