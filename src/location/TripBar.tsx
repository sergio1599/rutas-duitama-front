import { useEffect, useRef } from 'react'
import type { CSSProperties, ReactElement } from 'react'
import { operatorFamily } from '../data/routeOperators'
import { formatDistance, useI18n } from '../i18n'
import type { Lang, Messages } from '../i18n'
import type { Alternative, BusSection, TransferAlternative } from '../planner/types'
import { boardingM, gettingOff, legTarget, roundDistance, thresholds, type TripProgress } from './progress'
import type { LiveLocation, LocationStatus } from './useLiveLocation'
import styles from './TripBar.module.css'

type Journey = Alternative | TransferAlternative
export type TripCopy = { stage: string; headline: string; detail: string; announce: string; section: BusSection }

const noLocation: readonly LocationStatus[] = ['denied', 'error', 'unavailable']
// Longest exit (--motion-fast, 160 ms) plus slack, for when no transitionend arrives (reduced motion, hidden tab).
const exitFallbackMs = 250

// The bus of the current leg, or the next one while walking to it (the last one on the final walk).
function sectionAt(journey: Journey, legIndex: number): BusSection {
  if ('first' in journey) return legIndex <= 1 ? journey.first : journey.second
  return journey
}

/**
 * Words for the trip bar, and the bus they are about. `announce` only changes with the stage, the status
 * or the 150 m / 30 m crossings.
 */
export function tripCopy(journey: Journey, progress: TripProgress, t: Messages, lang: Lang): TripCopy {
  const { legIndex, status } = progress
  const distance = (m: number) => formatDistance(roundDistance(m), lang)

  // The engine leaves a bus leg 30 m before its end (and runs through a 0 m walk after it), so «Bájate aquí»
  // follows the bus the rider just left, whatever leg comes next, until they reach its end.
  const alighting = status === 'tracking' || status === 'waiting' ? gettingOff(progress) : null
  if (alighting) {
    const section = sectionAt(journey, alighting.legIndex)
    const stage = t.trip.onBus(section.route_code, section.direction)
    const alight = legTarget(journey, alighting.legIndex).label
    const headline = t.trip.getOff(alight)
    return { stage, headline, detail: t.trip.toAlight(alight), announce: `${stage}. ${headline}`, section }
  }

  const leg = journey.legs[legIndex]
  const target = legTarget(journey, legIndex)
  const label = target.label === 'destination' ? t.trip.toDestination : target.label
  const section = sectionAt(journey, legIndex)
  // By position, not status: a weak or off-route reading while waiting is still waiting.
  const stage = leg.kind === 'bus'
    ? progress.alongM < boardingM(progress.legLengthM)
      ? t.trip.waitAt(section.route_code, legTarget(journey, legIndex - 1).label)
      : t.trip.onBus(section.route_code, section.direction)
    : target.kind === 'destination' ? t.trip.walkToDestination : t.trip.walkTo(label)
  const toTarget = target.kind === 'board' ? t.trip.toBoard(label)
    : target.kind === 'alight' ? t.trip.toAlight(label)
    : t.trip.toDestination
  const remaining = `${t.trip.remaining(distance(progress.remainingM))} ${toTarget}`

  if (status === 'arrived') return { stage, headline: t.trip.arrived, detail: '', announce: t.trip.arrived, section }
  if (status === 'no_location') return { stage, headline: t.trip.weakSignal, detail: toTarget, announce: stage, section }
  if (status === 'weak_signal') {
    return { stage, headline: t.trip.weakSignal, detail: progress.located ? remaining : toTarget, announce: `${stage}. ${t.trip.weakSignal}`, section }
  }
  if (status === 'off_route') {
    const detail = progress.straightM === null ? toTarget : t.trip.straight(label, distance(progress.straightM))
    return { stage, headline: t.trip.offRoute, detail, announce: `${stage}. ${t.trip.offRoute}`, section }
  }
  if (leg.kind === 'bus' && status === 'tracking' && progress.remainingM <= thresholds.prepareM) {
    return {
      stage,
      headline: t.trip.prepare(label, distance(progress.remainingM)),
      detail: toTarget,
      // The crossing itself is announced, not every reading inside the band.
      announce: `${stage}. ${t.trip.prepare(label, formatDistance(thresholds.prepareM, lang))}`,
      section,
    }
  }
  return { stage, headline: t.trip.remaining(distance(progress.remainingM)), detail: toTarget, announce: stage, section }
}

export function TripBar({ journey, progress, location, onFinish, closing = false, onExited, className }: {
  journey: Journey
  progress: TripProgress
  location: LiveLocation
  onFinish: () => void
  /** The trip ended: play the exit, then call `onExited` so the page can unmount the bar. */
  closing?: boolean
  onExited?: () => void
  /** Extra class for the page's layout (the phone bottom sheet). */
  className?: string
}): ReactElement {
  const { t, lang } = useI18n()
  const exited = useRef(onExited)
  useEffect(() => { exited.current = onExited }, [onExited])
  useEffect(() => {
    if (!closing) return
    const timer = setTimeout(() => exited.current?.(), exitFallbackMs)
    return () => clearTimeout(timer)
  }, [closing])
  const copy = tripCopy(journey, progress, t, lang)
  const { section } = copy
  const needsLocation = !location.fix && noLocation.includes(location.status)
  const legShare = progress.status === 'arrived' ? 1
    : progress.legLengthM > 0 ? Math.min(1, progress.alongM / progress.legLengthM) : 0

  return <section id="viaje" className={className ? `${styles.bar} ${className}` : styles.bar} tabIndex={-1} aria-label={t.trip.inProgress}
    data-state={closing ? 'closing' : 'open'} inert={closing}
    onTransitionEnd={event => { if (closing && event.target === event.currentTarget) onExited?.() }}>
    <div className={styles.stageRow}>
      <span className={styles.routePill} data-operator-family={operatorFamily(section)}>{section.route_code}</span>
      <p className={styles.stage}>{copy.stage}</p>
    </div>
    {needsLocation ? <div className={styles.needLocation}>
      <p>{t.trip.needLocation}</p>
      <button type="button" className={styles.retry} onClick={location.retry}>{t.trip.retry}</button>
    </div> : <>
      <p className={styles.headline}>{copy.headline}</p>
      {copy.detail && <p className={styles.detail}>{copy.detail}</p>}
    </>}
    <ol className={styles.stages} role="list" aria-label={t.trip.stage(progress.legIndex + 1, journey.legs.length)}
      style={{ gridTemplateColumns: journey.legs.map(leg => leg.kind === 'bus' ? '2.4fr' : '1fr').join(' ') }}>
      {journey.legs.map((leg, index) => {
        const state = index < progress.legIndex ? 'done' : index === progress.legIndex ? 'current' : 'pending'
        const style = state === 'current' ? { '--stage-progress': `${Math.round(legShare * 100)}%` } as CSSProperties : undefined
        return <li key={index} data-state={state} data-leg={leg.kind}
          data-operator-family={leg.kind === 'bus' ? operatorFamily(sectionAt(journey, index)) : undefined} style={style}>
          {leg.kind === 'bus' ? t.trip.bus : t.trip.walk}
        </li>
      })}
    </ol>
    <button type="button" className={styles.finish} onClick={onFinish}>{t.trip.finish}</button>
    <p className={styles.announce} aria-live="polite" aria-atomic="true">{copy.announce}</p>
    <p className={styles.privacy}>{t.location.privacy}</p>
  </section>
}
