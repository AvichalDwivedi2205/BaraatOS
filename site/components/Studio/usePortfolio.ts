import { useCallback, useEffect, useRef, useState } from 'react'
import type { Action, Portfolio } from '@/lib/types'
import { accessKey, readPortfolio, request, RequestError, writeWedding } from './api'

type Workspace = {
  data: Portfolio
  rooms: Record<string, unknown>
  route?: { wedding: string; screen: string }
  generation: number
}

export function usePortfolio() {
  const [workspace, show] = useState<Workspace>()
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const [offline, setOffline] = useState(false)
  const latest = useRef<Workspace | undefined>(undefined)
  const loading = useRef(false)
  const writing = useRef(false)
  const epoch = useRef(0)

  const accept = useCallback((value: Workspace) => {
    latest.current = value
    show(value)
    fail('')
    setOffline(false)
  }, [])

  const refresh = useCallback(
    async (force = false, route?: Workspace['route']) => {
      if (!force && (loading.current || writing.current)) return
      const ticket = ++epoch.current
      const previous = latest.current
      loading.current = true
      try {
        const data = await readPortfolio(force ? undefined : previous?.data)
        if (ticket !== epoch.current) return
        if ('unchanged' in data) {
          setOffline(false)
          return
        }
        if (!previous || route || accessKey(data) !== accessKey(previous.data)) {
          // Never keep a previous user's search results or conversations after access changes.
          latest.current = undefined
          show(undefined)
          const { rooms } = await request<Pick<Workspace, 'rooms'>>('/api/studio')
          if (ticket === epoch.current) accept({ data, rooms, route, generation: ticket })
        } else accept({ ...previous, data })
      } catch (err) {
        if (ticket !== epoch.current) return
        if (err instanceof RequestError && [401, 403].includes(err.status)) {
          show(undefined)
          latest.current = undefined
        }
        setOffline(true)
        if (!latest.current) fail(err instanceof Error ? err.message : 'Could not connect. Try again.')
      } finally {
        if (ticket === epoch.current) loading.current = false
      }
    },
    [accept],
  )

  useEffect(() => {
    const read = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const lost = () => setOffline(true)
    const timer = setInterval(read, 3000)
    document.addEventListener('visibilitychange', read)
    window.addEventListener('online', read)
    window.addEventListener('offline', lost)
    const start = setTimeout(() => refresh(), 0)
    const cancel = () => {
      ++epoch.current
    }
    return () => {
      clearTimeout(start)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', read)
      window.removeEventListener('online', read)
      window.removeEventListener('offline', lost)
      cancel()
      loading.current = false
    }
  }, [refresh])

  async function mutate(id: string, action: Action, screen = 'home') {
    if (writing.current) throw new Error('Another change is in progress.')
    if (!workspace || latest.current !== workspace)
      throw new Error('The plan has changed. Review the latest details and try again.')
    writing.current = true
    loading.current = false
    ++epoch.current
    setBusy(true)
    const data = workspace.data
    try {
      const { wedding, version, result } = await writeWedding(data, id, action)
      if (action.type === 'create' || action.type === 'rehearse') {
        await refresh(true, { wedding: wedding.id, screen })
      } else if (action.type === 'member') {
        await refresh(true)
      } else {
        const list = data.list.map((x) => (x.id === id ? wedding : x))
        accept({ ...workspace, data: { ...data, list, versions: { ...data.versions, [id]: version } } })
      }
      return { ...result, version }
    } catch (err) {
      if (err instanceof RequestError && [401, 403, 404, 409].includes(err.status)) await refresh(true)
      if (!(err instanceof RequestError)) setOffline(true)
      throw err
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  return { workspace, error, busy, offline, mutate, refresh }
}
