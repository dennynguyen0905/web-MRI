import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  Button, Checkbox, cx, EmptyState, IconButton, Input, Modal, Popover, Radio, Select, Tag, Textarea, Toggle2,
  usePopover,
} from './controls'

// Vitest không bật `globals` nên RTL không tự dọn DOM sau mỗi test.
afterEach(cleanup)

describe('cx', () => {
  it('ghép class, bỏ giá trị rỗng/false/null/undefined', () => {
    expect(cx('a', false, null, undefined, '', 'b')).toBe('a b')
    expect(cx()).toBe('')
  })
})

describe('Button / IconButton', () => {
  it('gọi onClick, áp class theo variant/size/block và giữ class bổ sung', async () => {
    const onClick = vi.fn()
    render(<Button variant="danger" size="md" block className="extra" icon={<i data-testid="ico" />} onClick={onClick}>Xóa</Button>)
    const btn = screen.getByRole('button', { name: 'Xóa' })
    expect(btn.className).toContain('text-[#e02424]')
    expect(btn.className).toContain('h-8')
    expect(btn.className).toContain('w-full')
    expect(btn.className).toContain('extra')
    expect(screen.getByTestId('ico')).toBeTruthy()
    await userEvent.click(btn)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('mặc định primary + sm; disabled thì không bấm được', async () => {
    const onClick = vi.fn()
    render(<Button disabled onClick={onClick}>Lưu</Button>)
    const btn = screen.getByRole('button', { name: 'Lưu' }) as HTMLButtonElement
    expect(btn.className).toContain('bg-brand-600')
    expect(btn.className).toContain('h-7')
    expect(btn.className).not.toContain('w-full')
    expect(btn.disabled).toBe(true)
    await userEvent.click(btn)
    expect(onClick).not.toHaveBeenCalled()
  })

  it('các variant outline/ghost cho class khác nhau', () => {
    render(<><Button variant="outline">O</Button><Button variant="ghost">G</Button></>)
    expect(screen.getByRole('button', { name: 'O' }).className).toContain('text-brand-600')
    expect(screen.getByRole('button', { name: 'G' }).className).toContain('text-ink-2')
  })

  it('IconButton truyền aria-label và onClick', async () => {
    const onClick = vi.fn()
    render(<IconButton aria-label="Làm mới" className="x" onClick={onClick}>↻</IconButton>)
    const btn = screen.getByRole('button', { name: 'Làm mới' })
    expect(btn.className).toContain('x')
    await userEvent.click(btn)
    expect(onClick).toHaveBeenCalled()
  })
})

describe('Input / Textarea / Select', () => {
  it('Input có icon tìm kiếm thì chừa lề trái, nhận gõ phím', async () => {
    const onChange = vi.fn()
    const { container } = render(<Input withSearchIcon placeholder="Tìm" onChange={onChange} />)
    const input = screen.getByPlaceholderText('Tìm')
    expect(input.className).toContain('pl-7')
    expect(container.querySelector('svg')).not.toBeNull()
    await userEvent.type(input, 'ab')
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('Input không icon thì không có svg', () => {
    const { container } = render(<Input placeholder="Mã" />)
    expect(screen.getByPlaceholderText('Mã').className).toContain('px-2.5')
    expect(container.querySelector('svg')).toBeNull()
  })

  it('Textarea nhận giá trị và class', async () => {
    function Ctl() {
      const [v, setV] = useState('')
      return <><Textarea aria-label="Ghi chú" className="tall" value={v} onChange={e => setV(e.target.value)} /><span data-testid="v">{v}</span></>
    }
    render(<Ctl />)
    const ta = screen.getByLabelText('Ghi chú')
    expect(ta.className).toContain('tall')
    await userEvent.type(ta, 'xin chào')
    expect(screen.getByTestId('v').textContent).toBe('xin chào')
  })

  it('Select hiện placeholder là lựa chọn rỗng, đổi giá trị gọi onChange', async () => {
    const onChange = vi.fn()
    render(
      <Select
        aria-label="Máy"
        value=""
        placeholder="-- Chọn máy --"
        options={[{ value: 'MR1', label: 'MRI 1' }, { value: 'CT1', label: 'CT 1' }]}
        onChange={e => onChange(e.target.value)}
      />,
    )
    const select = screen.getByLabelText('Máy') as HTMLSelectElement
    expect(select.className).toContain('text-ink-4')
    const opts = Array.from(select.options).map(o => [o.value, o.text])
    expect(opts).toEqual([['', '-- Chọn máy --'], ['MR1', 'MRI 1'], ['CT1', 'CT 1']])
    await userEvent.selectOptions(select, 'CT1')
    expect(onChange).toHaveBeenCalledWith('CT1')
  })

  it('Select không placeholder thì không có lựa chọn rỗng và không tô mờ', () => {
    render(<Select aria-label="S" value="a" onChange={() => {}} options={[{ value: 'a', label: 'A' }]} />)
    const select = screen.getByLabelText('S') as HTMLSelectElement
    expect(select.options).toHaveLength(1)
    expect(select.className).not.toContain('text-ink-4')
  })
})

describe('Checkbox / Radio / Toggle2', () => {
  it('Checkbox báo giá trị mới khi bấm vào nhãn', async () => {
    const onChange = vi.fn()
    render(<Checkbox checked={false} onChange={onChange} label="Khẩn" className="c" />)
    await userEvent.click(screen.getByText('Khẩn'))
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('Checkbox disabled không gọi onChange; không nhãn thì không có span nhãn', async () => {
    const onChange = vi.fn()
    const { container } = render(<Checkbox checked onChange={onChange} disabled />)
    const box = screen.getByRole('checkbox') as HTMLInputElement
    expect(box.checked).toBe(true)
    expect(box.disabled).toBe(true)
    expect(container.querySelector('label')?.className).toContain('cursor-not-allowed')
    await userEvent.click(box)
    expect(onChange).not.toHaveBeenCalled()
    expect(container.querySelectorAll('label > span')).toHaveLength(1)
  })

  it('Radio có nhãn thì tự bọc <label>, bấm nhãn gọi onChange', async () => {
    const onChange = vi.fn()
    const { container } = render(<Radio checked={false} onChange={onChange} label="Nội trú" />)
    expect(container.querySelector('label')).not.toBeNull()
    await userEvent.click(screen.getByText('Nội trú'))
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('Radio không nhãn (hoặc nhãn rỗng) chỉ trả ô radio, giữ id cho label bên ngoài', () => {
    const { container, rerender } = render(<Radio checked onChange={() => {}} id="r1" />)
    expect(container.querySelector('label')).toBeNull()
    expect((container.querySelector('#r1') as HTMLInputElement).checked).toBe(true)
    rerender(<Radio checked={false} onChange={() => {}} id="r1" label="" disabled />)
    expect(container.querySelector('label')).toBeNull()
    expect((container.querySelector('#r1') as HTMLInputElement).disabled).toBe(true)
  })

  it('Toggle2 tô nút đang chọn và báo giá trị khi bấm', async () => {
    const onChange = vi.fn()
    render(<Toggle2 value="Bật" options={['Bật', 'Tắt']} onChange={onChange} />)
    expect(screen.getByRole('button', { name: 'Bật' }).className).toContain('bg-brand-600')
    const off = screen.getByRole('button', { name: 'Tắt' })
    expect(off.className).toContain('bg-white')
    expect(off.className).toContain('border-l')
    await userEvent.click(off)
    expect(onChange).toHaveBeenCalledWith('Tắt')
  })
})

describe('Tag / EmptyState', () => {
  it('Tag mặc định tone blue, đổi tone đổi class', () => {
    render(<><Tag>MỚI</Tag><Tag tone="red">HỦY</Tag><Tag tone="green">OK</Tag><Tag tone="gray">G</Tag><Tag tone="amber">A</Tag></>)
    expect(screen.getByText('MỚI').className).toContain('bg-brand-50')
    expect(screen.getByText('HỦY').className).toContain('text-[#c81e1e]')
    expect(screen.getByText('OK').className).toContain('text-[#057a55]')
    expect(screen.getByText('A').className).toContain('text-[#b45309]')
  })

  it('EmptyState hiện tiêu đề, gợi ý (nếu có) và icon tùy chọn', () => {
    const { rerender, container } = render(<EmptyState title="Không có ca" hint="Thử đổi bộ lọc" />)
    expect(screen.getByText('Không có ca')).toBeTruthy()
    expect(screen.getByText('Thử đổi bộ lọc')).toBeTruthy()
    expect(container.querySelector('svg')).not.toBeNull()
    rerender(<EmptyState title="Trống" icon={<b data-testid="custom" />} />)
    expect(screen.getByTestId('custom')).toBeTruthy()
    expect(screen.queryByText('Thử đổi bộ lọc')).toBeNull()
  })
})

describe('Popover / usePopover', () => {
  it('đóng thì không render gì', () => {
    const { container } = render(<Popover open={false} onClose={() => {}}>Nội dung</Popover>)
    expect(container.innerHTML).toBe('')
  })

  it('mở thì hiện; bấm ra ngoài hoặc Esc gọi onClose, bấm bên trong thì không', () => {
    const onClose = vi.fn()
    render(<div><button>ngoài</button><Popover open onClose={onClose} align="left" className="pp"><span>bên trong</span></Popover></div>)
    const inner = screen.getByText('bên trong')
    expect(inner.parentElement?.className).toContain('left-0')
    expect(inner.parentElement?.className).toContain('pp')

    fireEvent.mouseDown(inner)
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.mouseDown(screen.getByText('ngoài'))
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document, { key: 'Enter' })
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('gỡ bộ lắng nghe khi đóng; mặc định canh phải', () => {
    const onClose = vi.fn()
    const { rerender } = render(<Popover open onClose={onClose}><span>x</span></Popover>)
    expect(screen.getByText('x').parentElement?.className).toContain('right-0')
    rerender(<Popover open={false} onClose={onClose}><span>x</span></Popover>)
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.mouseDown(document.body)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('usePopover: toggle / setOpen / close', () => {
    const { result } = renderHook(() => usePopover())
    expect(result.current.open).toBe(false)
    act(() => result.current.toggle())
    expect(result.current.open).toBe(true)
    act(() => result.current.toggle())
    expect(result.current.open).toBe(false)
    act(() => result.current.setOpen(true))
    expect(result.current.open).toBe(true)
    act(() => result.current.close())
    expect(result.current.open).toBe(false)
  })
})

describe('Modal', () => {
  function renderModal(props: Partial<Parameters<typeof Modal>[0]> = {}) {
    const onClose = vi.fn()
    const utils = render(
      <div>
        <button>nút ngoài</button>
        <Modal
          open
          onClose={onClose}
          title="Sửa ca chụp"
          footer={<button>Lưu</button>}
          {...props}
        >
          <input aria-label="Họ tên" />
          <button disabled>Khóa</button>
        </Modal>
      </div>,
    )
    return { onClose, ...utils }
  }

  it('đóng thì không render', () => {
    render(<Modal open={false} onClose={() => {}} title="T">x</Modal>)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('có role dialog, aria-modal, tiêu đề gắn aria-labelledby, width và footer', () => {
    renderModal({ width: 640, icon: <i data-testid="mi" />, bodyClass: 'body-x' })
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    const labelId = dialog.getAttribute('aria-labelledby')!
    expect(document.getElementById(labelId)?.textContent).toBe('Sửa ca chụp')
    expect(dialog.style.width).toBe('640px')
    expect(screen.getByTestId('mi')).toBeTruthy()
    expect(screen.getByLabelText('Họ tên').parentElement?.className).toBe('min-h-0 flex-1 overflow-auto body-x')
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeTruthy()
  })

  it('không có footer thì không có vùng chân', () => {
    render(<Modal open onClose={() => {}} title="T"><p>nội dung</p></Modal>)
    expect(screen.queryByRole('button', { name: 'Lưu' })).toBeNull()
    expect(screen.getByText('nội dung').parentElement?.className).toContain('p-4')
  })

  it('Esc, nút X và bấm lớp nền đều gọi onClose; bấm trong hộp thì không', async () => {
    const { onClose } = renderModal()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole('button', { name: 'Đóng hộp thoại' }))
    expect(onClose).toHaveBeenCalledTimes(2)

    fireEvent.mouseDown(screen.getByRole('dialog'))
    expect(onClose).toHaveBeenCalledTimes(2)
    fireEvent.mouseDown(screen.getByRole('presentation'))
    expect(onClose).toHaveBeenCalledTimes(3)
  })

  it('bẫy focus: Tab ở phần tử cuối quay về đầu, Shift+Tab ở đầu nhảy về cuối, bỏ qua nút disabled', () => {
    renderModal()
    const closeBtn = screen.getByRole('button', { name: 'Đóng hộp thoại' })
    const save = screen.getByRole('button', { name: 'Lưu' })

    save.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(closeBtn)

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(save)
  })

  it('Tab khi focus đang ở ngoài hộp thoại thì kéo về phần tử đầu', () => {
    renderModal()
    screen.getByRole('button', { name: 'nút ngoài' }).focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Đóng hộp thoại' }))
  })

  it('Tab ở giữa hộp thoại thì để trình duyệt tự xử lý (không preventDefault)', () => {
    renderModal()
    const input = screen.getByLabelText('Họ tên')
    input.focus()
    const ev = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(input)
  })

  it('phím khác Esc/Tab không làm gì', () => {
    const { onClose } = renderModal()
    fireEvent.keyDown(document, { key: 'a' })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('có ConfirmDialog nổi lên trên thì Modal bỏ qua Esc', () => {
    const { onClose } = renderModal()
    const overlay = document.createElement('div')
    overlay.setAttribute('data-confirm-dialog', '')
    document.body.appendChild(overlay)
    try {
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(onClose).not.toHaveBeenCalled()
    } finally {
      overlay.remove()
    }
  })

  it('gỡ bộ lắng nghe phím khi đóng', () => {
    const onClose = vi.fn()
    const { rerender } = render(<Modal open onClose={onClose} title="T">x</Modal>)
    rerender(<Modal open={false} onClose={onClose} title="T">x</Modal>)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })
})
