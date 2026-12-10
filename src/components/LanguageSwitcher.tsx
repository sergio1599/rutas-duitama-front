import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactElement } from 'react'
import { languages, useI18n } from '../i18n'
import styles from './LanguageSwitcher.module.css'

/** Globe + language code; opens a small menu of codes (EN · ES · FR · PT). Same control on mobile and desktop. */
export function LanguageSwitcher(): ReactElement {
  const { lang, t, setLang } = useI18n()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const current = languages.find(item => item.code === lang)!

  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLElement>('[aria-checked=true]')?.focus()
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    return () => document.removeEventListener('pointerdown', onPointer)
  }, [open])

  function close() {
    setOpen(false)
    trigger.current?.focus()
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role=menuitemradio]')]
    const index = items.indexOf(document.activeElement as HTMLElement)
    const focus = (next: number) => { event.preventDefault(); items[(next + items.length) % items.length]?.focus() }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
    else if (event.key === 'ArrowDown') focus(index + 1)
    else if (event.key === 'ArrowUp') focus(index - 1)
    else if (event.key === 'Home') focus(0)
    else if (event.key === 'End') focus(items.length - 1)
    else if (event.key === 'Tab') setOpen(false)
  }

  return (
    <div className={styles.anchor} ref={root}>
      <button type="button" ref={trigger} className={styles.trigger}
        aria-haspopup="menu" aria-expanded={open} aria-label={`${t.language.label}: ${current.native}`}
        onClick={() => setOpen(value => !value)}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' && !open) { event.preventDefault(); setOpen(true) }
        }}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
        </svg>
        <span className={styles.code}>{current.short}</span>
        <svg className={styles.chevron} data-open={open} aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div role="menu" aria-label={t.language.label} className={styles.menu} onKeyDown={onMenuKeyDown} ref={menu}>
          {languages.map(item => (
            <button key={item.code} type="button" role="menuitemradio" aria-checked={item.code === lang}
              lang={item.code} aria-label={item.native} title={item.native} className={styles.option}
              onClick={() => { setLang(item.code); close() }}>
              {item.short}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
