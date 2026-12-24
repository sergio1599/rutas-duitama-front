import { useCallback, useEffect, useRef, useState } from 'react'
import type { Fix } from './progress'

export type LocationStatus = 'idle' | 'locating' | 'slow' | 'active' | 'denied' | 'unavailable' | 'error'
export type LiveLocation = { status: LocationStatus; fix: Fix | null; retry: () => void }

export function useLiveLocation({ highAccuracy }: { highAccuracy: boolean }): LiveLocation {
  const [status, setStatus] = useState<LocationStatus>('idle')
  const [fix, setFix] = useState<Fix | null>(null)
  const [attempt, setAttempt] = useState(0)

  const forced = useRef(false)
  const retry = useCallback(() => {
    forced.current = true
    setAttempt((n) => n + 1)
  }, [])

  useEffect(() => {
    const geo = typeof navigator === 'undefined' ? undefined : navigator.geolocation
    if (!geo || typeof geo.watchPosition !== 'function') {
      setStatus('unavailable')
      return
    }

    let cancelled = false
    let denied = false
    let watchId: number | null = null
    const patienceTimer = window.setTimeout(() => {
      setStatus(current => current === 'locating' ? 'slow' : current)
    }, 12000)

    const stop = () => {
      if (watchId !== null) {
        geo.clearWatch?.(watchId)
        watchId = null
      }
    }

    const start = () => {
      if (cancelled || denied || watchId !== null) return
      watchId = geo.watchPosition(
        (position) => {
          if (cancelled) return
          setFix({
            lat: position.coords.latitude,
            lon: position.coords.longitude,
            accuracy: position.coords.accuracy,
            timestamp: position.timestamp,
          })
          setStatus('active')
        },
        (error) => {
          if (cancelled) return
          if (error.code === 1) {
            denied = true
            stop()
            setStatus('denied')
          } else {
            setStatus('error')
          }
        },
        { enableHighAccuracy: highAccuracy, maximumAge: 5000, timeout: 20000 },
      )
    }

    const onVisibility = () => {
      if (document.hidden) stop()
      else start()
    }

    setStatus('locating')
    const begin = () => {
      if (cancelled) return
      if (!document.hidden) start()
      document.addEventListener('visibilitychange', onVisibility)
    }

    const skipGate = forced.current
    forced.current = false
    const query = navigator.permissions?.query
    if (!skipGate && typeof query === 'function') {
      let pending: Promise<PermissionStatus>
      try {
        pending = query.call(navigator.permissions, { name: 'geolocation' })
      } catch {
        pending = Promise.reject(new Error('permissions'))
      }
      pending.then(
        (result) => {
          if (cancelled) return
          if (result.state === 'denied') {
            denied = true
            setStatus('denied')
            return
          }
          begin()
        },
        begin,
      )
    } else {
      begin()
    }

    return () => {
      cancelled = true
      window.clearTimeout(patienceTimer)
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [highAccuracy, attempt])

  return { status, fix, retry }
}
