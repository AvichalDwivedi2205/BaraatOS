import { useCallback, useEffect, useRef, useState } from 'react'
import { waitingForHost } from '@/lib/studioQueue'
import { request } from './api'

// A thread is private to an organizer, one wedding (or the portfolio), and one topic.
// Move superseded answers into History before exposing fresh links or approving a new price.
function reconcile(threads, data) {
  let result = threads
  for (const [target, topics] of Object.entries(threads)) {
    const owner = target === 'all' ? data.list[0] : data.list.find((x) => x.id === target)
    if (!owner) continue
    for (const [key, room] of Object.entries(topics)) {
      const closed = key.startsWith('case:') && !waitingForHost(owner).some((t) => 'case:' + t.key === key)
      const newer = (row) =>
        closed ||
        (row.versions &&
          ((target === 'all' && Object.keys(row.versions).length !== data.list.length) ||
            Object.entries(row.versions).some(([id, version]) => data.versions[id] !== version)))
      const rows = (room.messages || []).filter(newer)
      if (!rows.length && !(closed && room.draft)) continue
      if (result === threads) result = { ...threads }
      result[target] = {
        ...result[target],
        [key]: {
          ...room,
          draft: closed ? '' : room.draft,
          messages: (room.messages || []).filter((row) => !newer(row)),
          archived: rows.length ? [{ at: owner.now, rows }, ...(room.archived || [])] : room.archived,
        },
      }
    }
  }
  return result
}

export function useThreads(workspace) {
  // Desk remounts whenever the set of assigned weddings changes.
  const [weddings] = useState(() => Object.keys(workspace.data.versions))
  const [snapshot, setSnapshot] = useState(() => ({
    data: workspace.data,
    rooms: reconcile(workspace.rooms, workspace.data),
  }))
  if (snapshot.data !== workspace.data)
    setSnapshot({ data: workspace.data, rooms: reconcile(snapshot.rooms, workspace.data) })
  const [unsaved, setUnsaved] = useState(false)
  const saved = useRef(workspace.rooms)
  const latest = useRef(workspace.rooms)
  const pending = useRef(null)
  const timer = useRef(null)

  // Serialize saves. A slow response to an earlier draft may never overwrite a newer reply.
  const persist = useCallback(
    async function flush(keepalive = false) {
      clearTimeout(timer.current)
      if (pending.current) {
        await pending.current
        if (latest.current !== saved.current) return flush(keepalive)
        return
      }
      const batch = latest.current
      const writes = []
      for (const [wedding, topics] of Object.entries(batch)) {
        for (const [topic, room] of Object.entries(topics)) {
          if (saved.current[wedding]?.[topic] !== room)
            writes.push(request('/api/studio', { type: 'save', wedding, weddings, topic, room }, keepalive))
        }
      }
      if (!writes.length) return
      pending.current = Promise.allSettled(writes)
      const results = await pending.current
      pending.current = null
      const failed = results.some((result) => result.status === 'rejected')
      if (!failed) saved.current = batch
      setUnsaved(failed)
    },
    [weddings],
  )

  const { rooms } = snapshot
  useEffect(() => {
    latest.current = rooms
    clearTimeout(timer.current)
    timer.current = setTimeout(() => persist(), 300)
  }, [rooms, persist])
  useEffect(() => {
    const leave = () => {
      void persist(true)
    }
    const online = () => {
      void persist()
    }
    window.addEventListener('pagehide', leave)
    window.addEventListener('online', online)
    return () => {
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('online', online)
      clearTimeout(timer.current)
    }
  }, [persist])

  function change(target, key, fn) {
    setSnapshot((prev) => {
      const topics = prev.rooms[target] || {}
      const room = fn(topics[key] || {})
      return { ...prev, rooms: { ...prev.rooms, [target]: { ...topics, [key]: room } } }
    })
  }

  return { rooms, change, persist, unsaved }
}
