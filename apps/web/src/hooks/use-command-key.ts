import { useCallback, useRef } from 'react'
import { ApiClientError, apiErrorCode } from '@/lib/api'

const DEFAULT_RELEASE_CODES = ['IDEMPOTENCY_CONFLICT'] as const

/** Keep one idempotency key per payload until success or a command-specific release code. */
export function useCommandKey(releaseCodes: readonly string[] = DEFAULT_RELEASE_CODES) {
  const active = useRef<{ key: string; payload: string } | null>(null)

  const keyFor = useCallback((payload: unknown): string => {
    const serialized = JSON.stringify(payload)
    if (active.current === null || active.current.payload !== serialized) {
      active.current = { key: crypto.randomUUID(), payload: serialized }
    }
    return active.current.key
  }, [])

  const release = useCallback((key: string) => {
    if (active.current?.key === key) active.current = null
  }, [])

  const reset = useCallback(() => {
    active.current = null
  }, [])

  const send = useCallback(
    async <T,>(payload: unknown, run: (key: string) => Promise<T>): Promise<T> => {
      const key = keyFor(payload)
      try {
        const result = await run(key)
        release(key)
        return result
      } catch (error) {
        if (
          error instanceof ApiClientError &&
          error.status === 409 &&
          releaseCodes.includes(apiErrorCode(error) ?? '')
        ) {
          release(key)
        }
        throw error
      }
    },
    [keyFor, release, releaseCodes],
  )

  return { send, reset, keyFor }
}
