import { Button, Dialog } from '@radix-ui/themes'
import type { ReactElement } from 'react'
import { useI18n } from '../i18n'
import styles from './PwaControls.module.css'
import type { Pwa } from './usePwa'

const installIcon = (
  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 3v12m-4.5-4.5L12 15l4.5-4.5M5 19h14" />
  </svg>
)

/**
 * Install action shared by the mobile menu and the desktop header: native prompt, or manual steps per platform; absent where installing is not possible.
 * A browser prompt can be used once, so the action disappears with it: `onPromptClosed` lets the page move focus somewhere that stays.
 */
export function PwaInstallButton({ pwa, className, onPromptClosed }: { pwa: Pwa; className?: string; onPromptClosed?: () => void }): ReactElement | null {
  const { t } = useI18n()
  if (pwa.install === 'native') {
    const prompt = async () => {
      await pwa.promptInstall()
      onPromptClosed?.()
    }
    return <button type="button" className={className} onClick={() => void prompt()}>{installIcon}{t.pwa.install}</button>
  }
  if (pwa.install !== 'help' || !pwa.help) return null
  const help = t.pwa.help[pwa.help]
  return (
    <Dialog.Root>
      <Dialog.Trigger>
        <button type="button" className={className}>{installIcon}{t.pwa.install}</button>
      </Dialog.Trigger>
      {/* Portals still bubble React events: keep Escape from also closing the mobile menu. */}
      <Dialog.Content maxWidth="26rem" onKeyDown={event => { if (event.key === 'Escape') event.stopPropagation() }}>
        <Dialog.Title>{help.title}</Dialog.Title>
        <Dialog.Description size="2">{t.pwa.help.intro}</Dialog.Description>
        <ol className={styles.steps}>
          {help.steps.map(step => <li key={step}>{step}</li>)}
        </ol>
        <div className={styles.dialogActions}>
          <Dialog.Close><Button type="button">{t.pwa.close}</Button></Dialog.Close>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  )
}

/**
 * Connection and update notices, rendered once below the header. The live region stays
 * mounted (empty while online) so screen readers announce text added to it.
 * `deferUpdate` holds back a pending update (updating reloads the page and would drop a trip);
 * it shows again once the flag clears.
 */
export function PwaStatus({ pwa, deferUpdate = false }: { pwa: Pwa; deferUpdate?: boolean }): ReactElement {
  const { t } = useI18n()
  return (
    <div className={styles.status} aria-live="polite">
      {!pwa.online && <p className={styles.notice}>{t.pwa.offline}</p>}
      {pwa.update !== 'none' && !deferUpdate && (
        <div className={styles.update} role="region" aria-label={t.pwa.updateAvailable}>
          <p className={styles.updateText}>
            <span>{t.pwa.updateAvailable}</span>
            {pwa.update === 'close-others' && <span role="alert">{t.pwa.closeOtherTabs}</span>}
          </p>
          <Button type="button" size="2" disabled={pwa.update === 'updating'} onClick={pwa.applyUpdate}>{t.pwa.update}</Button>
        </div>
      )}
    </div>
  )
}
