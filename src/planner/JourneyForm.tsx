import { Button } from '@radix-ui/themes'
import { useEffect, useRef, useState } from 'react'
import type { Endpoint } from './types'
import type { Planner } from './usePlanner'
import { PlaceInput } from './PlaceInput'
import styles from './Planner.module.css'
import { useI18n } from '../i18n'

type Props = {
  planner: Planner
  picking?: Endpoint | null
  onPick?: (endpoint: Endpoint | null) => void
  /** Offline: fields stay editable but no place or trip request is dispatched. */
  online?: boolean
}

export function JourneyForm({ planner, picking, onPick, online = true }: Props) {
  const { t } = useI18n()
  const [locationMessage, setLocationMessage] = useState('')
  const locationGeneration = useRef(0)
  const { origin, destination, status } = planner.state

  useEffect(() => {
    locationGeneration.current++
    return () => { locationGeneration.current++ }
  }, [origin.text, origin.chosen])

  function locate() {
    const generation = ++locationGeneration.current
    if (!navigator.geolocation) {
      setLocationMessage(t.planner.locationUnavailable)
      return
    }
    setLocationMessage(t.planner.requestingLocation)
    navigator.geolocation.getCurrentPosition(position => {
      if (generation !== locationGeneration.current) return
      const { latitude: lat, longitude: lon } = position.coords
      // Bounds of the documented routes, with a margin for nearby streets.
      if (lat < 5.755 || lat > 5.877 || lon < -73.098 || lon > -72.982) {
        setLocationMessage(t.planner.locationOutside)
        return
      }
      planner.choose('origin', {
        id: 'current-location',
        label: t.planner.myLocation,
        point: { lat, lon },
      })
      setLocationMessage(t.planner.locationChosen)
    }, () => {
      if (generation === locationGeneration.current) setLocationMessage(t.planner.locationFailed)
    }, { timeout: 10000, maximumAge: 0 })
  }

  return (
    <section className={styles.planner} aria-labelledby="planner-title" onChange={() => { locationGeneration.current++ }}>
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
        <PlaceInput planner={planner} endpoint="origin" onPick={onPick} picking={picking} online={online}
          extraAction={<Button type="button" variant="ghost" className={styles.secondaryAction} aria-label={t.planner.useMyLocation} onClick={locate}>{t.planner.myLocation}</Button>}
          extraStatus={locationMessage} />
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
          disabled={!online || !origin.chosen || !destination.chosen || status === 'loading'} onClick={() => void planner.plan()}>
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
