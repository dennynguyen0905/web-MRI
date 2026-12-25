import { beforeEach, describe, expect, it } from 'vitest'
import openapiYaml from '../../../../../doc/api/openapi.yaml?raw'
import type { PatientTimelineDto } from '@/shared/api/dto'
import { createMockClient, resetMockState } from '@/shared/api/mock/mockClient'
import { DEMO_PASSWORD } from '@/shared/api/mock/seed'

/* ------------------------------------------------------------------------------------------
 * Test hợp đồng: output của mock server cho `GET /patients/{id}/timeline` phải khớp các schema `PatientTimeline*`
 * và `Patient` trong `doc/api/openapi.yaml`. Backend/openapi đổi hợp đồng mà quên sửa mock → test đỏ.
 *
 * Không có thư viện YAML trong dự án (và không thêm chỉ vì một test) nên đọc schema bằng bộ trích tối giản theo thụt lề:
 * đủ cho `required: [...]` và tên khóa trong `properties:` — đúng phần cần đối chiếu. Chỉ kiểm khóa (có đủ khóa bắt buộc,
 * không thừa khóa ngoài hợp đồng), không kiểm kiểu.
 * ---------------------------------------------------------------------------------------- */

interface Schema { required: string[]; props: Map<string, Schema> }

const indentOf = (l: string) => l.length - l.trimStart().length

/** Lấy khối của `components.schemas.<name>` (các dòng thụt sâu hơn 4 khoảng trắng, sau dòng tên). */
function schemaLines(name: string): string[] {
  const lines = openapiYaml.split(/\r?\n/)
  const start = lines.findIndex(l => l === `    ${name}:`)
  if (start < 0) throw new Error(`openapi.yaml không có schema ${name}`)
  const out: string[] = []
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].trim() !== '' && indentOf(lines[i]) <= 4) break
    out.push(lines[i])
  }
  return out
}

/** Đọc `required` và `properties` của object bắt đầu ở `lines[from]` (thụt lề `base`), đệ quy cho object lồng. */
function parseObject(lines: string[], from: number, base: number): { schema: Schema; next: number } {
  const schema: Schema = { required: [], props: new Map() }
  let i = from
  while (i < lines.length && (lines[i].trim() === '' || indentOf(lines[i]) >= base)) {
    const line = lines[i]
    const ind = indentOf(line)
    const text = line.trim()
    if (ind === base && text.startsWith('required:')) {
      const m = /\[(.*)\]/.exec(text)
      if (m) schema.required = m[1].split(',').map(s => s.trim()).filter(Boolean)
      i++
    } else if (ind === base && text === 'properties:') {
      i++
      while (i < lines.length && (lines[i].trim() === '' || indentOf(lines[i]) > base)) {
        const pl = lines[i]
        if (pl.trim() !== '' && indentOf(pl) === base + 2) {
          const key = pl.trim().split(':')[0]
          // Object lồng (có `properties:` ngay dưới): đọc tiếp; còn lại là khóa đơn.
          const nested = parseObject(lines, i + 1, base + 4)
          schema.props.set(key, nested.schema)
          i = Math.max(nested.next, i + 1)
        } else i++
      }
    } else i++
  }
  return { schema, next: i }
}

const load = (name: string): Schema => parseObject(schemaLines(name), 0, 6).schema

function checkKeys(label: string, value: Record<string, unknown>, schema: Schema, problems: string[]) {
  for (const k of schema.required) if (!(k in value)) problems.push(`${label}: thiếu khóa bắt buộc "${k}"`)
  for (const [k, v] of Object.entries(value)) {
    const child = schema.props.get(k)
    if (!child) { problems.push(`${label}: khóa "${k}" không có trong openapi.yaml`); continue }
    if (child.props.size > 0 && v && typeof v === 'object' && !Array.isArray(v) && k !== 'payload') {
      checkKeys(`${label}.${k}`, v as Record<string, unknown>, child, problems)
    }
  }
}

describe('hợp đồng timeline: mock server ↔ doc/api/openapi.yaml', () => {
  let client: ReturnType<typeof createMockClient>
  beforeEach(async () => {
    resetMockState()
    client = createMockClient()
    await client.request({ method: 'POST', path: '/auth/login', body: { username: 'bslamsang', password: DEMO_PASSWORD } })
  })

  it('bộ trích schema đọc đúng (chốt để test dưới đây không "xanh giả")', () => {
    const enc = load('PatientTimelineEncounter')
    expect(enc.required).toContain('order_id')
    expect(enc.props.has('studies')).toBe(true)
    expect([...enc.props.get('clinical')!.props.keys()]).toEqual(
      expect.arrayContaining(['version_no', 'source', 'updated_at', 'updated_by', 'payload']),
    )
    expect(load('PatientTimelineStudy').props.get('report')!.props.has('approved_at')).toBe(true)
    expect(load('Patient').props.has('full_name')).toBe(true)
  })

  it('mọi lần khám, ca chụp, báo cáo, lâm sàng và bệnh nhân khớp schema', async () => {
    const encSchema = load('PatientTimelineEncounter')
    const studySchema = load('PatientTimelineStudy')
    const patientSchema = load('Patient')
    const problems: string[] = []
    let encounters = 0
    for (const patientId of [1, 2, 3, 4]) {
      const dto = await client.request<PatientTimelineDto>({ method: 'GET', path: `/patients/${patientId}/timeline` })
      checkKeys(`patient ${patientId}`, dto.patient as unknown as Record<string, unknown>, patientSchema, problems)
      for (const e of dto.encounters) {
        encounters++
        const { studies, ...rest } = e as unknown as Record<string, unknown> & { studies: Record<string, unknown>[] }
        checkKeys(`encounter ${e.order_id}`, { ...rest, studies }, encSchema, problems)
        for (const s of studies) checkKeys(`encounter ${e.order_id} study ${s.study_id}`, s, studySchema, problems)
      }
    }
    expect(encounters).toBeGreaterThan(0)
    expect(problems).toEqual([])
  })
})
