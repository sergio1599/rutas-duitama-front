import { useEffect, useId, useRef, useState } from 'react'
import { operatorFamily, operatorName } from '../data/routeOperators'
import { optionJourney } from './types'
import type { BusSection, JourneyOption } from './types'
import type { Planner } from './usePlanner'
import styles from './Planner.module.css'
import { formatDistance, useI18n } from '../i18n'
import type { Messages } from '../i18n'

function routeLabel(section: BusSection, t: Messages) {
  return t.results.routeLabel(section.route_code, operatorName(section), section.direction)
}

function SectionDetails({ section, t, markers }: { section: BusSection; t: Messages; markers: readonly [string, string] }) {
  return <div>
    <p><strong>{routeLabel(section, t)}</strong></p>
    <p>{t.results.consultPoint(`${t.results.boardingSuggested} (${markers[0]})`)}</p>
    <p>{t.results.consultPoint(`${t.results.alightingSuggested} (${markers[1]})`)}</p>
    <p>{t.results.sectionNote(section.boarding.gap_m.toFixed(1), section.alighting.gap_m.toFixed(1))}</p>
  </div>
}

function JourneyCard({ option, selected, expanded, onToggle, onStartTrip }: {
  option: JourneyOption
  selected: boolean
  expanded: boolean
  onToggle: () => void
  onStartTrip?: () => void
}) {
  const { t, lang } = useI18n()
  const distance = (meters: number) => formatDistance(meters, lang)
  const walkId = useId()
  const detailsId = useId()
  const journey = optionJourney(option)
  const sections = option.kind === 'transfer' ? [option.first, option.second] : [option.journey]
  const walkTotal = journey.legs.reduce((total, leg) => total + (leg.kind === 'walk' ? leg.distance_m : 0), 0)

  return <li data-journey-expanded={expanded}>
    <button type="button" className={styles.alternative} data-operator-family={option.kind === 'direct' ? operatorFamily(option.journey) : undefined}
      aria-label={sections.map(section => routeLabel(section, t)).join(' → ')} aria-pressed={selected} aria-describedby={walkId} aria-expanded={expanded}
      aria-controls={expanded ? detailsId : undefined} onClick={onToggle}>
      <span className={styles.cardRoutes}>
        {sections.map(section => <span className={styles.cardRoute} key={section.pattern_id}>
          <span className={styles.routePill} data-operator-family={operatorFamily(section)}>{section.route_code}</span>
          <span className={styles.routeInfo}>
            <span className={styles.operatorName}>{operatorName(section)}</span>
            <span className={styles.direction}>{t.results.direction(section.direction)}</span>
          </span>
        </span>)}
      </span>
      <span className={styles.cardMeta}>
        <span className={styles.walkTotal} id={walkId}>{t.results.walkTotal(distance(walkTotal))}</span>
        <span className={styles.activeHint} aria-hidden="true">{selected && t.results.onMap}</span>
      </span>
    </button>
    {expanded && <div className={styles.activeTrip} id={detailsId}>
      <h3>{t.results.legsHeading}</h3>
      <ol className={styles.legs} role="list" aria-label={t.results.legsLabel}>
        {journey.legs.map((leg, index) => {
          const route = leg.kind === 'bus' ? sections[index === 3 ? 1 : 0] : null
          const label = route ? t.results.bus(route.route_code) : index === 0 ? t.results.walkIn : index === 2 && option.kind === 'transfer' ? t.results.walkTransfer : t.results.walkOut
          return <li key={index} data-operator-family={route ? operatorFamily(route) : undefined} data-leg={leg.kind === 'walk' ? 'walk' : index === 1 ? 'bus-one' : 'bus-two'}>
            <span>{label}{route && <small>{t.results.operatorDirection(operatorName(route), route.direction)}</small>}</span>
            <strong>{distance(leg.distance_m)}</strong>
          </li>
        })}
      </ol>
      <details className={styles.stopDetails}>
        <summary>{t.results.stopDetails}</summary>
        {sections.map((section, index) => <SectionDetails key={section.pattern_id} section={section} t={t}
          markers={option.kind === 'direct' ? ['A', 'B'] : index === 0 ? ['A', '1'] : ['2', 'B']} />)}
        <p>{t.results.walkNote}</p>
      </details>
      {selected && onStartTrip && <button type="button" className={styles.startTrip} onClick={onStartTrip}>{t.trip.start}</button>}
    </div>}
  </li>
}

export function JourneyResults({ planner, onStartTrip }: { planner: Planner; onStartTrip?: () => void }) {
  const { state } = planner
  const { t } = useI18n()
  const groupId = useId()
  const resultsRef = useRef<HTMLElement>(null)
  const [disclosure, setDisclosure] = useState<{ requestId: number; id: string | null }>()
  const selectedId = state.status === 'ready' ? state.selectedId : null
  const expandedId = disclosure?.requestId === state.requestId ? disclosure.id : selectedId

  useEffect(() => {
    if (!expandedId) return
    const closeOutside = (event: MouseEvent) => {
      if (event.target instanceof Node &&
          !resultsRef.current?.contains(event.target)) {
        setDisclosure({ requestId: state.requestId, id: null })
      }
    }
    document.addEventListener('click', closeOutside, true)
    return () => document.removeEventListener('click', closeOutside, true)
  }, [expandedId, state.requestId])
  const message = state.status === 'loading' ? t.results.searching
    : state.status === 'error' ? state.message
    : state.status === 'ready' ? state.result.outcome === 'no_journey' && (state.result.search_limited || state.result.provider_incomplete)
      ? t.results.unverified
      : state.result.outcome === 'ready' ? '' : t.results[state.result.outcome]
    : t.results.idle
  const options = state.status === 'ready' ? state.result.alternatives : []
  const limitedWithoutResults = state.status === 'ready' && state.result.outcome === 'no_journey' && state.result.search_limited
  const groups = [
    { kind: 'direct', label: t.results.direct, options: options.filter(option => option.kind === 'direct') },
    { kind: 'transfer', label: t.results.transfer, options: options.filter(option => option.kind === 'transfer') },
  ].filter(group => group.options.length > 0)

  return <section ref={resultsRef} className={styles.results} data-status={state.status} aria-label={t.results.label}>
    <div className={styles.resultsHeader}>
      {options.length > 0 && <h2>{t.results.heading}</h2>}
      <p className={styles.fieldMessage} role="status" aria-live="polite">{message || (options.length > 0 ? t.results.count(options.length) : '')}</p>
    </div>
    {state.status === 'ready' && <>
      {(limitedWithoutResults || state.result.provider_incomplete) && <div className={styles.searchNotice}>
        {limitedWithoutResults && <p>{t.results.partial}</p>}
        {state.result.provider_incomplete && <p>{t.results.providerIncomplete}</p>}
      </div>}
      {groups.map(group => <div className={styles.alternativeGroup} key={group.kind}>
        <div className={styles.groupHeader}>
          <h3 id={`${groupId}-${group.kind}`}>{group.label}</h3>
          <span className={styles.groupCount} aria-hidden="true">{group.options.length}</span>
        </div>
        <ul className={styles.alternatives} role="list" aria-labelledby={`${groupId}-${group.kind}`}>
          {group.options.map(option => {
            const id = optionJourney(option).id
            return <JourneyCard key={id} option={option} selected={selectedId === id} onStartTrip={onStartTrip}
              expanded={expandedId === id} onToggle={() => {
                planner.select(id)
                setDisclosure({ requestId: state.requestId, id: expandedId === id ? null : id })
              }} />
          })}
        </ul>
      </div>)}
    </>}
  </section>
}
