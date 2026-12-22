import { useEffect, useRef } from 'react'

/** Drafts live in the visitor's own browser. IndexedDB, because photos are too big for localStorage. */
const db = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('tackii', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('drafts')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })

async function run<T>(mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = d.transaction('drafts', mode)
      const req = op(tx.objectStore('drafts'))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } finally {
    d.close()
  }
}

/** The saved draft, or null when there is none, it is from another version, or storage is blocked. */
export async function loadDraft<T>(key: string, version: number): Promise<T | null> {
  try {
    const saved = (await run('readonly', (s) => s.get(key))) as { v: number; data: T } | undefined
    return saved?.v === version ? saved.data : null
  } catch {
    return null
  }
}

export async function saveDraft(key: string, version: number, data: unknown): Promise<boolean> {
  try {
    await run('readwrite', (s) => s.put({ v: version, data }, key))
    return true
  } catch {
    return false // private mode or full disk: the editor keeps working, it just won't restore
  }
}

export async function clearDraft(key: string): Promise<void> {
  try {
    await run('readwrite', (s) => s.delete(key))
  } catch {
    // Nothing saved, nothing to clear.
  }
}

/**
 * Saves `read()` 0.8s after `deps` change, and at once when the tab is hidden. `read` returns plain data, or null to skip.
 * Keep `enabled` false until the restore attempt is over, or the starting sample overwrites the draft.
 */
export function useAutosave(key: string, version: number, enabled: boolean, read: () => unknown, deps: unknown[]) {
  const readRef = useRef(read)
  readRef.current = read
  const timer = useRef(0)
  const first = useRef(true)

  const flush = () => {
    if (!timer.current) return
    window.clearTimeout(timer.current)
    timer.current = 0
    const data = readRef.current()
    if (data) void saveDraft(key, version, data)
  }
  const flushRef = useRef(flush)
  flushRef.current = flush

  useEffect(() => {
    if (!enabled) return
    if (first.current) {
      first.current = false // opening the page is not a change worth saving
      return
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => flushRef.current(), 800)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps])

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushRef.current()
    }
    const onLeave = () => flushRef.current()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onLeave)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onLeave)
      flushRef.current()
    }
  }, [])
}
