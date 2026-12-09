import { Button } from '@radix-ui/themes'
import { useEffect, useRef, useState } from 'react'
import type { Endpoint } from './types'
import type { Planner } from './usePlanner'
import { PlaceInput } from './PlaceInput'
import styles from './Planner.module.css'

type Props = {
  planner: Planner
  picking?: Endpoint | null
  onPick?: (endpoint: Endpoint | null) => void
}

export function JourneyForm({ planner, picking, onPick }: Props) {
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
      setLocationMessage('Ubicación no disponible.')
      return
    }
    setLocationMessage('Solicitando ubicación…')
    navigator.geolocation.getCurrentPosition(position => {
      if (generation !== locationGeneration.current) return
      const { latitude: lat, longitude: lon } = position.coords
      // Bounds of the documented routes, with a margin for nearby streets.
      if (lat < 5.755 || lat > 5.877 || lon < -73.098 || lon > -72.982) {
        setLocationMessage('Tu ubicación está fuera de la cobertura de Duitama. Elige un origen dentro de la ciudad.')
        return
      }
      planner.choose('origin', {
        id: 'current-location',
        label: 'Mi ubicación',
        point: { lat, lon },
      })
      setLocationMessage('Ubicación elegida como origen.')
    }, () => {
      if (generation === locationGeneration.current) setLocationMessage('No se pudo obtener tu ubicación.')
    }, { timeout: 10000, maximumAge: 0 })
  }

  return (
    <section className={styles.planner} aria-labelledby="planner-title" onChange={() => { locationGeneration.current++ }}>
      <div className={styles.formHeader}>
        <h2 id="planner-title">Origen y destino</h2>
        <Button type="button" variant="outline" className={styles.swap} aria-label="Intercambiar origen y destino" title="Intercambiar origen y destino" onClick={() => {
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
        <PlaceInput planner={planner} endpoint="origin" onPick={onPick} picking={picking}
          extraAction={<Button type="button" variant="ghost" className={styles.secondaryAction} aria-label="Usar mi ubicación como origen" onClick={locate}>Mi ubicación</Button>}
          extraStatus={locationMessage} />
        <PlaceInput planner={planner} endpoint="destination" onPick={onPick} picking={picking} />
      </div>
      {picking && <Button type="button" variant="outline" className={styles.cancelPick} onClick={() => onPick?.(null)}>Cancelar selección en mapa</Button>}
      <details className={styles.privacy}>
        <summary>Cómo usamos tu búsqueda</summary>
        <p role="note" aria-label="Procesamiento externo">Desde tres caracteres, enviamos texto a servicios externos para sugerir lugares. Los puntos elegidos se usan para nombrarlos y calcular caminatas.</p>
      </details>
      </div>
      <div className={styles.formActions}>
        <Button type="button" className={styles.searchButton} disabled={!origin.chosen || !destination.chosen || status === 'loading'} onClick={() => void planner.plan()}>
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <circle cx="10.5" cy="10.5" r="5.5" />
            <path d="m15 15 4 4" />
          </svg>
          Buscar viajes
        </Button>
        {status === 'loading' && <Button type="button" variant="outline" onClick={planner.cancel}>Cancelar búsqueda</Button>}
      </div>
    </section>
  )
}
