import { useCallback, useState } from 'react'

export function useCursorStack() {
  const [cursors, setCursors] = useState<Array<string | null>>([null])
  const cursor = cursors[cursors.length - 1] || undefined
  const next = useCallback((nextCursor: string) => setCursors((items) => [...items, nextCursor]), [])
  const previous = useCallback(() => setCursors((items) => (items.length > 1 ? items.slice(0, -1) : items)), [])
  const reset = useCallback(() => setCursors([null]), [])
  return { cursor, hasPrevious: cursors.length > 1, next, previous, reset }
}
