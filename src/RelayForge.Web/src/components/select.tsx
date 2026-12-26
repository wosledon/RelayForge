import { Check, ChevronDown } from 'lucide-react'
import {
  Children,
  forwardRef,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../lib/format'

type SelectProps = Omit<ComponentProps<'select'>, 'multiple' | 'size'>
type OptionItem = { value: string; label: ReactNode; disabled: boolean }

function optionsFromChildren(children: ReactNode): OptionItem[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement<{ value?: string | number; children?: ReactNode; disabled?: boolean }>(child)) return []
    return [{ value: String(child.props.value ?? ''), label: child.props.children, disabled: Boolean(child.props.disabled) }]
  })
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, children, value, defaultValue, onChange, disabled, id, name, onBlur, 'aria-label': ariaLabel, 'aria-describedby': ariaDescribedBy, 'aria-invalid': ariaInvalid, ...props },
  forwardedRef,
) {
  const options = useMemo(() => optionsFromChildren(children), [children])
  const firstValue = options[0]?.value || ''
  const [internalValue, setInternalValue] = useState(() => String(value ?? defaultValue ?? firstValue))
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [position, setPosition] = useState({ top: 0, left: 0, width: 0, maxHeight: 288 })
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const selectRef = useRef<HTMLSelectElement | null>(null)
  const listboxId = useId()
  const selectedValue = value !== undefined ? String(value) : options.some((option) => option.value === internalValue) ? internalValue : firstValue
  const selected = options.find((option) => option.value === selectedValue)

  const choose = useCallback((nextValue: string) => {
    if (value === undefined) setInternalValue(nextValue)
    if (selectRef.current) selectRef.current.value = nextValue
    onChange?.({ target: { value: nextValue, name }, currentTarget: { value: nextValue, name } } as ChangeEvent<HTMLSelectElement>)
    setOpen(false)
    buttonRef.current?.focus()
  }, [name, onChange, value])

  const openMenu = () => {
    const selectedIndex = Math.max(0, options.findIndex((option) => option.value === selectedValue && !option.disabled))
    setActiveIndex(selectedIndex)
    setOpen(true)
  }

  const setSelectRef = (node: HTMLSelectElement | null) => {
    selectRef.current = node
    if (typeof forwardedRef === 'function') forwardedRef(node)
    else if (forwardedRef) forwardedRef.current = node
  }

  const updatePosition = useCallback(() => {
    const button = buttonRef.current
    if (!button) return
    const rect = button.getBoundingClientRect()
    const below = window.innerHeight - rect.bottom - 12
    const above = rect.top - 12
    const openUp = below < 220 && above > below
    const available = openUp ? above : below
    const maxHeight = Math.max(144, Math.min(288, available))
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8))
    setPosition({ top: openUp ? Math.max(8, rect.top - maxHeight - 6) : rect.bottom + 6, left, width: Math.max(180, rect.width), maxHeight })
  }, [])

  useEffect(() => {
    if (!open) return
    updatePosition()
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!buttonRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false)
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        buttonRef.current?.focus()
        return
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const direction = event.key === 'ArrowDown' ? 1 : -1
        setActiveIndex((index) => {
          let next = index
          for (let count = 0; count < options.length; count++) {
            next = (next + direction + options.length) % options.length
            if (!options[next]?.disabled) return next
          }
          return index
        })
      }
      if (event.key === 'Enter' && options[activeIndex] && !options[activeIndex].disabled) {
        event.preventDefault()
        choose(options[activeIndex].value)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    const focusTimer = window.setTimeout(() => menuRef.current?.focus(), 0)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [activeIndex, choose, open, options, updatePosition])

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, open])

  const onButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && !open) {
      event.preventDefault()
      openMenu()
    }
  }

  return (
    <>
      <select ref={setSelectRef} name={name} value={selectedValue} onChange={(event) => choose(event.target.value)} onBlur={onBlur} disabled={disabled} className="hidden" tabIndex={-1} aria-hidden="true" {...props}>
        {options.map((option) => <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>)}
      </select>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open ? `${listboxId}-${activeIndex}` : undefined}
        disabled={disabled}
        onClick={() => open ? setOpen(false) : openMenu()}
        onKeyDown={onButtonKeyDown}
        className={cx('flex h-11 w-full items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 text-left text-sm text-slate-950 shadow-xs outline-none transition hover:border-slate-300 focus:border-teal-700 focus:ring-3 focus:ring-teal-700/10 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500', className)}
      >
        <span className={cx('min-w-0 truncate', !selected && 'text-slate-500')}>{selected?.label ?? '请选择'}</span>
        <ChevronDown className={cx('size-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          id={listboxId}
          role="listbox"
          tabIndex={-1}
          aria-label={ariaLabel}
          className="fixed z-[100] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_16px_48px_rgba(15,23,42,.16)] outline-none"
          style={position}
        >
          {options.length ? options.map((option, index) => (
            <button
              id={`${listboxId}-${index}`}
              data-option-index={index}
              key={option.value}
              type="button"
              role="option"
              aria-selected={option.value === selectedValue}
              disabled={option.disabled}
              onMouseEnter={() => !option.disabled && setActiveIndex(index)}
              onClick={() => choose(option.value)}
              className={cx('flex min-h-10 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm outline-none transition', option.value === selectedValue ? 'bg-teal-50 font-medium text-teal-950' : index === activeIndex ? 'bg-slate-100 text-slate-950' : 'text-slate-800', option.disabled && 'cursor-not-allowed opacity-40')}
            >
              <span className="min-w-0 truncate">{option.label}</span>
              {option.value === selectedValue && <Check className="size-4 shrink-0 text-teal-700" aria-hidden="true" />}
            </button>
          )) : <div className="px-3 py-6 text-center text-sm text-slate-500">暂无可选项</div>}
        </div>,
        document.body,
      )}
    </>
  )
})
