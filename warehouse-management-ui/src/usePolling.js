import { useCallback, useEffect, useRef, useState } from 'react'
import { request } from './api.js'

/**
 * GET `path` now and every `intervalMs` while the tab is visible.
 * Returns `{data, error, updatedAt, refresh}`; the last good data stays while a refresh fails.
 */
export function usePolling(path, intervalMs) {
  const [state, setState] = useState({ data: null, error: null, updatedAt: null })
  const latest = useRef(0)
  const inFlight = useRef(false)

  const refresh = useCallback(async () => {
    const id = ++latest.current // only the newest request may update the screen
    inFlight.current = true
    try {
      const data = await request(path)
      if (id === latest.current) setState({ data, error: null, updatedAt: new Date() })
    } catch (error) {
      if (id === latest.current) setState((previous) => ({ ...previous, error }))
    } finally {
      if (id === latest.current) inFlight.current = false
    }
  }, [path])

  useEffect(() => {
    refresh()
    // Skip a tick while a slow request (e.g. a sleeping free host) is still running.
    const tick = () => {
      if (document.visibilityState === 'visible' && !inFlight.current) refresh()
    }
    const timer = setInterval(tick, intervalMs)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [refresh, intervalMs])

  return { ...state, refresh }
}
