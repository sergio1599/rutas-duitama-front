import { Button } from '@radix-ui/themes'
import { useEffect, useRef, useState } from 'react'
import type { Endpoint } from './types'
import type { Planner } from './usePlanner'
import { PlaceInput } from './PlaceInput'
import styles from './Planner.module.css'
import { useI18n } from '../i18n'
import { insideCoverage } from '../location/geometry'

type Props = {
  planner: Planner
  picking?: Endpoint | null
  onPick?: (endpoint: Endpoint | null) => void
  /** Offline: fields stay editable but no place or trip request is dispatched. */
  online?: boolean
  onSearch?: () => void
}

export function JourneyForm({ planner, picking, onPick, online = true, onSearch }: Props) {
  const { t } = useI18n()
  const [location, setLocation] = useState<{
    revision: number
    status: 'requestingLocation' | 'locationUnavailable' | 'locationOutside' | 'locationInsecure'
      | 'locationFailed' | 'locationDenied' | 'locationTimedOut'
  }>()
  const locationGeneration = useRef(0)
  const { origin, destination, status } = planner.state
  const originRevision = useRef(origin.revision)
  originRevision.current = origin.revision
  const currentLocation = location?.revision === origin.revision ? location.status : undefined

  useEffect(() => () => { locationGeneration.current++ }, [])

  function locate() {
    const generation = ++locationGeneration.current
    const revision = origin.revision
    if (window.isSecureContext === false) {
      setLocation({ revision, status: 'locationInsecure' })
      return
    }
    if (!navigator.geolocation) {
      setLocation({ revision, status: 'locationUnavailable' })
      return
    }
    if (picking === 'origin') onPick?.(null)
    const isCurrent = () => generation === locationGeneration.current && revision === originRevision.current
    setLocation({ revision, status: 'requestingLocation' })
    navigator.geolocation.getCurrentPosition(position => {
      if (!isCurrent()) return
      const { latitude: lat, longitude: lon } = position.coords
      if (!insideCoverage({ lat, lon })) {
        setLocation({ revision, status: 'locationOutside' })
        return
      }
      planner.choose('origin', {
        id: 'current-location',
        label: t.planner.myLocation,
        point: { lat, lon },
      })
      setLocation(undefined)
    }, error => {
      if (!isCurrent()) return
      let status: 'locationDenied' | 'locationTimedOut' | 'locationFailed' = 'locationFailed'
      if (error.code === error.PERMISSION_DENIED) status = 'locationDenied'
      if (error.code === error.TIMEOUT) status = 'locationTimedOut'
      setLocation({ revision, status })
    }, { timeout: 18000, maximumAge: 30000 })
  }

  return (
    <section className={styles.planner} aria-labelledby="planner-title">
      <div className={styles.formHeader}>
        <h2 id="planner-title">{t.planner.title}</h2>
        <Button type="button" variant="outline" className={styles.swap} aria-label={t.planner.swap} title={t.planner.swap} onClick={() => {
          locationGeneration.current++
          planner.swap()
        }}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 19V5m-4 4 4-4 4 4m4-4v14m-4-4 4 4 4-4" />
          </svg>
        </Button>
      </div>
      <div className={styles.formBody}>
      <div className={styles.endpoints}>
        <PlaceInput planner={planner} endpoint="origin" onPick={onPick && (endpoint => {
          locationGeneration.current++
          setLocation(undefined)
          onPick(endpoint)
        })} picking={picking} online={online}
          extraAction={<Button type="button" variant="ghost" className={styles.secondaryAction} aria-label={t.planner.useMyLocation} disabled={currentLocation === 'requestingLocation'} onClick={locate}>{t.planner.myLocation}</Button>}
          extraStatus={currentLocation ? t.planner[currentLocation] : origin.chosen?.id === 'current-location' ? t.planner.locationChosen : undefined} />
        <PlaceInput planner={planner} endpoint="destination" onPick={onPick} picking={picking} online={online} />
      </div>
      {picking && <Button type="button" variant="outline" className={styles.cancelPick} onClick={() => onPick?.(null)}>{t.planner.cancelMapPick}</Button>}
      <details className={styles.privacy}>
        <summary>{t.planner.privacySummary}</summary>
        <p role="note" aria-label={t.planner.privacyLabel}>{t.planner.privacyBody}</p>
      </details>
      </div>
      <div className={styles.formActions}>
        {!online && <p id="planner-offline" className={styles.offlineNote}>{t.pwa.offlinePlanner}</p>}
        <Button type="button" className={styles.searchButton} aria-describedby={online ? undefined : 'planner-offline'}
          disabled={!online || !origin.chosen || !destination.chosen || status === 'loading'} onClick={() => { onSearch?.(); void planner.plan() }}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="10.5" cy="10.5" r="5.5" />
            <path d="m15 15 4 4" />
          </svg>
          {t.planner.search}
        </Button>
        {status === 'loading' && <Button type="button" variant="outline" onClick={planner.cancel}>{t.planner.cancelSearch}</Button>}
      </div>
    </section>
  )
}
