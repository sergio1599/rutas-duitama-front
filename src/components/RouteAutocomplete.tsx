import { useRef, useState } from 'react'
import styles from '../App.module.css'
import { useI18n } from '../i18n'

type Option = { value: string; label: string; search?: string }
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

export function RouteAutocomplete({ id, options, value, onSelect, quickFilter }: {
  id: string; options: Option[]; value: string; onSelect: (value: string) => void; quickFilter?: string
}) {
  const { t } = useI18n()
  const [query, setQuery] = useState<string | null>(null)
  const [active, setActive] = useState(-1)
  const input = useRef<HTMLInputElement>(null)
  const open = query !== null
  const matches = options.filter(option => normalize(option.search ?? option.label).includes(normalize(query ?? '')))
  const selected = options.find(option => option.value === value)
  function close() { setQuery(null); setActive(-1) }
  function choose(option: Option) { onSelect(option.value); close() }

  return <div className={styles.routeAutocomplete}>
    <input ref={input} id={id} role="combobox" aria-autocomplete="list" aria-expanded={open}
      aria-controls={open ? id + '-options' : undefined}
      aria-activedescendant={open && matches[active] ? id + '-option-' + active : undefined}
      autoComplete="off" value={query || (query === null ? selected?.label ?? '' : '')}
      placeholder={t.catalog.searchPlaceholder}
      onFocus={event => event.currentTarget.select()}
      onClick={() => { if (!open) setQuery('') }}
      onChange={event => { setQuery(event.target.value); setActive(-1) }}
      onBlur={close}
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          event.preventDefault()
          close()
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          if (!open) setQuery('')
          if (matches.length) {
            const next = event.key === 'ArrowDown' ? (active + 1) % matches.length
              : active <= 0 ? matches.length - 1 : active - 1
            setActive(next)
            document.getElementById(id + '-option-' + next)?.scrollIntoView?.({ block: 'nearest' })
          }
        }
        if (event.key === 'Enter' && open && matches.length) {
          event.preventDefault()
          choose(matches[active] ?? matches.find(option => normalize(option.value) === normalize(query)) ?? matches[0])
        }
      }} />
    {quickFilter && !open && <button type="button" className={styles.catalogShortcut} onClick={() => {
      input.current?.focus()
      setQuery(quickFilter)
      setActive(-1)
    }}>{quickFilter}</button>}
    {open && <div className={styles.routeSuggestions}>
      <ul id={id + '-options'} role="listbox" aria-labelledby={id}>
        {matches.map((option, index) => <li key={option.value} id={id + '-option-' + index}
          role="option" aria-selected={option.value === value} data-active={active === index}
          onPointerDown={event => { if (event.pointerType === 'mouse') event.preventDefault() }}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>{option.label}</li>)}
      </ul>
      {!matches.length && <p role="status">{t.catalog.noMatches}</p>}
    </div>}
  </div>
}
