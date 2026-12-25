/**
 * Chia nội dung một phần phiếu in thành các trang A4.
 *
 * Không cắt mất dòng nào, không để tiêu đề đứng một mình cuối trang, lặp hàng tiêu đề cột khi bảng sang trang, và
 * chừa chỗ cho khối ký ở trang cuối. Trang cuối luôn có ít nhất một phần nội dung, không để khối ký đứng một mình.
 *
 * Bản chép đôi của `rule/PrintPagination.java`; các ca trong `doc/mau-in/doi-chieu-hai-duong-in.json` khóa hai bên
 * cho ra cùng một cách chia trang.
 */

/** Hàng từ ngần này dòng trở lên được phép tách giữa hai trang, mỗi bên giữ tối thiểu MIN_LINES dòng. */
const SPLIT_FROM = 4
const MIN_LINES = 2
const EPSILON = 1e-6

export interface FlowRow {
  /** Khoảng cách phía trên; bỏ khi hàng đứng đầu trang thứ hai trở đi. */
  gap: number
  /** Phần cao cố định: đệm và viền. */
  base: number
  /** Chiều cao tối thiểu khi hàng không bị tách. */
  minHeight: number
  /** Chiều cao từng dòng chữ. */
  lines: number[]
  /** Tiêu đề: phải đi cùng hàng kế tiếp. */
  keepWithNext: boolean
  /** Chỉ số hàng tiêu đề cột cần lặp khi sang trang; -1 nếu không có. */
  header: number
}

/** Phần của một hàng nằm trên một trang; `repeated` = hàng tiêu đề cột được lặp lại. */
export interface Slice {
  row: number
  from: number
  to: number
  repeated: boolean
}

export interface PageCapacity {
  /** Chỗ trống cho nội dung ở trang đầu (sau bảng thông tin bệnh nhân). */
  first: number
  /** Chỗ trống ở các trang sau. */
  next: number
  /** Phần phải chừa lại ở trang cuối cho khối in và ký. */
  sign: number
}

/** Chiều cao của phần hàng gồm các dòng từ `from` đến trước `to`. */
export function rowHeight(row: FlowRow, from = 0, to = row.lines.length): number {
  let sum = row.base
  for (let i = from; i < to; i++) sum += row.lines[i]
  return from === 0 && to === row.lines.length ? Math.max(row.minHeight, sum) : sum
}

export function paginate(rows: FlowRow[], capacityOf: PageCapacity): Slice[][] {
  const pages: Slice[][] = [[]]
  let used = 0
  let capacity = capacityOf.first

  const page = () => pages[pages.length - 1]
  const newPage = () => {
    pages.push([])
    used = 0
    capacity = capacityOf.next
  }

  const needsHeader = (row: FlowRow) => {
    if (row.header < 0) return false
    const last = page()[page().length - 1]
    return last == null || (last.row !== row.header && rows[last.row].header !== row.header)
  }
  const addHeaderIfNeeded = (row: FlowRow) => {
    if (!needsHeader(row)) return
    const header = rows[row.header]
    page().push({ row: row.header, from: 0, to: header.lines.length, repeated: true })
    used += rowHeight(header)
  }

  /** Chỗ tối thiểu mà các hàng từ `index` cần để tiêu đề phía trên không đứng một mình. */
  const startOf = (index: number): number => {
    const row = rows[index]
    if (row == null) return 0
    if (row.keepWithNext) return row.gap + rowHeight(row) + startOf(index + 1)
    return row.gap + (row.lines.length >= SPLIT_FROM ? rowHeight(row, 0, MIN_LINES) : rowHeight(row))
  }

  const lastFitting = (row: FlowRow, from: number, available: number) => {
    let to = from
    while (to < row.lines.length && rowHeight(row, from, to + 1) <= available) to++
    return to
  }

  /** Dòng kết thúc của phần vừa chỗ còn lại; trả về `from` nếu không nên tách ở đây. */
  const splitAt = (row: FlowRow, from: number, available: number) => {
    const count = row.lines.length
    if (row.keepWithNext || count - from < SPLIT_FROM) return from
    const to = Math.min(lastFitting(row, from, available), count - MIN_LINES)
    return to - from >= MIN_LINES ? to : from
  }

  const place = (index: number) => {
    const row = rows[index]
    const count = row.lines.length
    let from = 0
    while (from < count) {
      const fresh = page().length === 0 && pages.length > 1
      const gap = from > 0 || fresh ? 0 : row.gap
      const head = needsHeader(row) ? rowHeight(rows[row.header]) : 0
      const available = capacity - used - gap - head + EPSILON
      const need = rowHeight(row, from, count) + (row.keepWithNext ? startOf(index + 1) : 0)

      let to = need <= available ? count : splitAt(row, from, available)
      // Hàng không vừa cả một trang trống: vẫn phải đặt, ít nhất một dòng, để không mất chữ.
      if (to === from && fresh) to = Math.max(from + 1, lastFitting(row, from, available))
      if (to > from) {
        addHeaderIfNeeded(row)
        page().push({ row: index, from, to, repeated: false })
        used += gap + rowHeight(row, from, to)
        from = to
      }
      if (from < count) newPage()
    }
  }

  /** Khối ký không đủ chỗ dưới nội dung: chuyển phần cuối của nội dung sang trang mới cùng khối ký. */
  const moveTailToNewPage = () => {
    const last = page()
    const end = last.pop()!
    const tail: Slice[] = []
    if (end.to - end.from >= SPLIT_FROM) {
      const cut = end.to - MIN_LINES
      last.push({ ...end, to: cut })
      tail.push({ ...end, from: cut })
    } else {
      tail.push(end)
      while (last.length > 0 && rows[last[last.length - 1].row].keepWithNext) tail.unshift(last.pop()!)
    }
    if (last.length === 0 && pages.length > 1) pages.pop()
    newPage()
    for (const slice of tail) {
      const row = rows[slice.row]
      addHeaderIfNeeded(row)
      page().push(slice)
    }
  }

  rows.forEach((_, i) => place(i))
  if (used > capacity - capacityOf.sign + EPSILON) moveTailToNewPage()
  return pages
}
