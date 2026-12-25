import { createElement, useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { duitamaCoverage, insideCoverage } from '../location/geometry'
import { googlePlacePrefix, loadGooglePlaces } from './googlePlaces'
import styles from './Planner.module.css'
import type { Place } from './types'

type SearchWidget = HTMLElement & { locationRestriction: typeof duitamaCoverage }
type DetailsWidget = HTMLElement & { place?: { location?: { lat(): number; lng(): number } } }
type DetailsRequest = HTMLElement & { place: string }
type Props = {
  labelId: string
  placeholder: string
  selectedId?: string
  fallbackLabel?: string
  onEdit: (text: string) => void
  onChoose?: (place: Place) => void
  onUnavailable?: () => void
}

export function GooglePlaceInput(props: Props) {
  const { lang, t } = useI18n()
  const latest = useRef(props)
  latest.current = props
  const mapPointLabel = useRef(t.app.mapPoint)
  mapPointLabel.current = t.app.mapPoint
  const selectionInProgress = useRef(false)
  const search = useRef<SearchWidget | null>(null)
  const details = useRef<DetailsWidget | null>(null)
  const [ready, setReady] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [pending, setPending] = useState<string>()
  const [outside, setOutside] = useState(false)
  const displayedId = props.selectedId ?? pending
  const unavailableHandler = useRef(() => {
    setUnavailable(true)
    latest.current.onUnavailable?.()
  })

  useEffect(() => {
    let active = true
    void loadGooglePlaces().then(() => {
      if (active) setReady(true)
    }).catch(() => {
      if (active) unavailableHandler.current()
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const widget = search.current
    if (!ready || !widget) return
    widget.locationRestriction = duitamaCoverage

    function edit() {
      if (selectionInProgress.current) return
      setOutside(false)
      setPending(undefined)
    }
    function select(event: Event) {
      const id = (event as Event & { place?: { id?: string } }).place?.id
      if (!id) return
      selectionInProgress.current = true
      queueMicrotask(() => {
        selectionInProgress.current = false
        if (!widget?.isConnected) return
        setOutside(false)
        setPending(id)
      })
    }
    const fail = unavailableHandler.current
    widget.addEventListener('input', edit)
    widget.addEventListener('gmp-select', select)
    widget.addEventListener('gmp-error', fail)
    return () => {
      widget.removeEventListener('input', edit)
      widget.removeEventListener('gmp-select', select)
      widget.removeEventListener('gmp-error', fail)
    }
  }, [ready, props.selectedId])

  useEffect(() => {
    const widget = details.current
    if (!widget || !displayedId || !ready) return
    const id = displayedId
    const fail = () => {
      window.clearTimeout(timeout)
      unavailableHandler.current()
    }
    function confirm() {
      window.clearTimeout(timeout)
      if (latest.current.selectedId) return
      const location = widget?.place?.location
      if (!location) { fail(); return }
      const point = { lat: location.lat(), lon: location.lng() }
      if (!insideCoverage(point)) {
        setOutside(true)
        setPending(undefined)
        return
      }
      latest.current.onChoose?.({ id: googlePlacePrefix + id, label: mapPointLabel.current, point })
      setPending(undefined)
    }
    widget.addEventListener('gmp-load', confirm, { once: true })
    widget.addEventListener('gmp-error', fail, { once: true })
    const timeout = window.setTimeout(fail, 12000)
    const request = widget.querySelector<DetailsRequest>('gmp-place-details-place-request')
    if (request && request.place !== id) request.place = id
    return () => {
      window.clearTimeout(timeout)
      widget.removeEventListener('gmp-load', confirm)
      widget.removeEventListener('gmp-error', fail)
    }
  }, [displayedId, ready])

  if (unavailable) return <span>{props.fallbackLabel ?? t.app.mapPoint}</span>
  if (!ready) return <p className={styles.fieldMessage} role="status">{t.planner.searchingPlaces}</p>
  return <div className={styles.googlePlace}>
    {!props.selectedId && createElement('gmp-basic-place-autocomplete', {
      ref: search, 'aria-labelledby': props.labelId, placeholder: props.placeholder,
      'requested-language': lang, 'requested-region': 'co', 'included-region-codes': 'co',
      maxlength: 120, 'no-input-icon': '',
    })}
    {displayedId && createElement('gmp-advanced-place-details-compact', {
      key: displayedId, ref: details, className: styles.googleSelectedPlace,
    },
    createElement('gmp-place-details-place-request'),
    createElement('gmp-place-name'),
    createElement('gmp-place-address'),
    createElement('gmp-place-button', {
      slot: 'action-main', label: t.app.editSearch,
      'ongmp-click': () => props.onEdit(''),
    }))}
    {outside && <p className={styles.fieldMessage} role="status">{t.planner.locationOutside}</p>}
  </div>
}
