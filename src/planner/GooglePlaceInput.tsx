import { createElement, useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { duitamaCoverage, insideCoverage } from '../location/geometry'
import {
  googlePlacePrefix,
  loadGooglePlaces,
  type GooglePlacePrediction,
} from './googlePlaces'
import styles from './Planner.module.css'
import type { Place } from './types'

type DetailsWidget = HTMLElement & { place?: { location?: { lat(): number; lng(): number } } }
type DetailsRequest = HTMLElement & { place: string }
type Suggestion = {
  prediction: GooglePlacePrediction
  primary: string
  secondary: string
}
type Props = {
  labelId: string
  placeholder: string
  value?: string
  suggestionsLabel?: string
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
  const details = useRef<DetailsWidget | null>(null)
  const sessionToken = useRef<object | null>(null)
  const requestRevision = useRef(0)
  const inputFocused = useRef(false)
  const [ready, setReady] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [activeIndex, setActiveIndex] = useState(-1)
  const [expanded, setExpanded] = useState(false)
  const [loading, setLoading] = useState(false)
  const [outside, setOutside] = useState(false)
  const displayedId = props.selectedId
  const listId = `${props.labelId}-google-suggestions`
  const query = props.value ?? ''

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
    if (!ready || displayedId) return
    const text = query.trim()
    const revision = ++requestRevision.current
    if (text.length < 3) {
      setSuggestions([])
      setActiveIndex(-1)
      setLoading(false)
      return
    }

    const timer = window.setTimeout(() => {
      setLoading(true)
      void loadGooglePlaces().then(async library => {
        sessionToken.current ??= new library.AutocompleteSessionToken()
        const response = await library.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: text,
          includedRegionCodes: ['co'],
          language: lang,
          locationRestriction: duitamaCoverage,
          region: 'co',
          sessionToken: sessionToken.current,
        })
        if (revision !== requestRevision.current) return
        const next = response.suggestions.flatMap(({ placePrediction }) => placePrediction
          ? [{
            prediction: placePrediction,
            primary: placePrediction.structuredFormat?.mainText?.text ?? placePrediction.text.text,
            secondary: placePrediction.structuredFormat?.secondaryText?.text ?? '',
          }]
          : []).slice(0, 5)
        setSuggestions(next)
        setActiveIndex(-1)
        setExpanded(inputFocused.current)
        setLoading(false)
      }).catch(() => {
        if (revision !== requestRevision.current) return
        setLoading(false)
        unavailableHandler.current()
      })
    }, 300)

    return () => {
      window.clearTimeout(timer)
      requestRevision.current += 1
    }
  }, [displayedId, lang, query, ready])

  useEffect(() => {
    const widget = details.current
    if (!widget || !displayedId || !ready) return
    const id = displayedId
    const fail = () => {
      window.clearTimeout(timeout)
      unavailableHandler.current()
    }
    function loaded() {
      window.clearTimeout(timeout)
    }
    widget.addEventListener('gmp-load', loaded, { once: true })
    widget.addEventListener('gmp-error', fail, { once: true })
    const timeout = window.setTimeout(fail, 12000)
    const request = widget.querySelector<DetailsRequest>('gmp-place-details-place-request')
    if (request && request.place !== id) request.place = id
    return () => {
      window.clearTimeout(timeout)
      widget.removeEventListener('gmp-load', loaded)
      widget.removeEventListener('gmp-error', fail)
    }
  }, [displayedId, ready])

  async function choose(suggestion: Suggestion) {
    setExpanded(false)
    setSuggestions([])
    setLoading(true)
    try {
      const place = suggestion.prediction.toPlace()
      await place.fetchFields({ fields: ['location'] })
      const location = place.location
      if (!location) throw new Error('Selected Google place has no location')
      const point = { lat: location.lat(), lon: location.lng() }
      sessionToken.current = null
      if (!insideCoverage(point)) {
        setOutside(true)
        setLoading(false)
        return
      }
      latest.current.onChoose?.({
        id: googlePlacePrefix + suggestion.prediction.placeId,
        label: mapPointLabel.current,
        point,
      })
      setLoading(false)
    } catch {
      setLoading(false)
      unavailableHandler.current()
    }
  }

  if (unavailable) return <span>{props.fallbackLabel ?? t.app.mapPoint}</span>
  if (!ready) return <p className={styles.fieldMessage} role="status">{t.planner.searchingPlaces}</p>
  if (displayedId) return <div className={styles.googlePlace}>
    {createElement('gmp-advanced-place-details-compact', {
      ref: details,
      className: styles.googleSelectedPlace,
    },
    createElement('gmp-place-details-place-request'),
    createElement('gmp-place-name'),
    createElement('gmp-place-address'),
    createElement('gmp-place-button', {
      slot: 'action-main',
      label: t.app.editSearch,
      'ongmp-click': () => props.onEdit(''),
    }))}
    {outside && <p className={styles.fieldMessage} role="status">{t.planner.locationOutside}</p>}
  </div>

  return <div className={styles.googlePlace}>
    <input
      id={`${props.labelId}-input`}
      role="combobox"
      aria-labelledby={props.labelId}
      aria-autocomplete="list"
      aria-expanded={expanded && suggestions.length > 0}
      aria-controls={listId}
      aria-activedescendant={activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined}
      aria-busy={loading}
      placeholder={props.placeholder}
      value={query}
      maxLength={120}
      autoComplete="off"
      onFocus={() => {
        inputFocused.current = true
        setExpanded(suggestions.length > 0)
      }}
      onBlur={() => {
        inputFocused.current = false
        setExpanded(false)
      }}
      onChange={event => {
        const next = event.target.value
        setOutside(false)
        setActiveIndex(-1)
        setExpanded(true)
        if (!next.trim()) sessionToken.current = null
        latest.current.onEdit(next)
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          setExpanded(false)
          setActiveIndex(-1)
        }
        if (suggestions.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
          event.preventDefault()
          setExpanded(true)
          setActiveIndex(current => event.key === 'ArrowDown'
            ? (current + 1) % suggestions.length
            : (current <= 0 ? suggestions.length - 1 : current - 1))
        }
        if (event.key === 'Enter' && expanded && activeIndex >= 0 && activeIndex < suggestions.length) {
          event.preventDefault()
          void choose(suggestions[activeIndex])
        }
      }}
    />
    {expanded && suggestions.length > 0 && <div className={styles.googleSuggestions}>
      <ul id={listId} role="listbox" aria-label={props.suggestionsLabel ?? t.planner.destinationSuggestions}>
        {suggestions.map((suggestion, index) => <li
          id={`${listId}-option-${index}`}
          role="option"
          aria-selected={index === activeIndex}
          key={suggestion.prediction.placeId}
          onMouseDown={event => event.preventDefault()}
          onClick={() => void choose(suggestion)}
        >
          <span className={styles.googleSuggestionPrimary}>{suggestion.primary}</span>
          {suggestion.secondary && <span className={styles.googleSuggestionSecondary}>{suggestion.secondary}</span>}
        </li>)}
      </ul>
      <div className={styles.googleAttribution} translate="no">Google Maps</div>
    </div>}
    {outside && <p className={styles.fieldMessage} role="status">{t.planner.locationOutside}</p>}
    <p className={styles.fieldMessage} role="status">
      {loading && query.trim().length >= 3 ? t.planner.searchingPlaces : ''}
      {!loading && expanded && query.trim().length >= 3 && !suggestions.length ? t.planner.noPlaces : ''}
    </p>
  </div>
}
