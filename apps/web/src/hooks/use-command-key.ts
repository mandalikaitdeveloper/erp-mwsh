import { useCallback, useRef } from 'react'
import { ApiClientError, apiErrorCode } from '@/lib/api'

const DEFAULT_RELEASE_CODES = ['IDEMPOTENCY_CONFLICT'] as const

const isReleaseAnswer = (error: unknown, releaseCodes: readonly string[]): boolean =>
  error instanceof ApiClientError && error.status === 409 && releaseCodes.includes(apiErrorCode(error) ?? '')

// A file has no JSON form, so two files would give one payload text. Each file object gets its own number: the same object keeps
// the key, and another pick (also of a file with the same name and size) gets a new key (PU3 U16).
const fileNumbers = new WeakMap<Blob, number>()
let nextFileNumber = 1
const fileNumberOf = (file: Blob): number => {
  const known = fileNumbers.get(file)
  if (known !== undefined) return known
  fileNumbers.set(file, nextFileNumber)
  return nextFileNumber++
}
const serializePayload = (payload: unknown): string =>
  JSON.stringify(payload, (_name, value: unknown) => (value instanceof Blob ? { file: fileNumberOf(value) } : value))

/** Keep one idempotency key per payload until success or a command-specific release code. */
export function useCommandKey(releaseCodes: readonly string[] = DEFAULT_RELEASE_CODES) {
  const active = useRef<{ key: string; payload: string } | null>(null)

  const keyFor = useCallback((payload: unknown): string => {
    const serialized = serializePayload(payload)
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

  /**
   * Takes over the key and payload of a command another instance of this hook sent and lost (a restored sheet).
   * An identical payload then reuses the key; a changed payload gets a new one. An answer with a release code ends the
   * key, so it is never taken over.
   */
  const adopt = useCallback(
    (key: string, payload: unknown, answer?: unknown) => {
      if (isReleaseAnswer(answer, releaseCodes)) return;
      active.current = { key, payload: serializePayload(payload) };
    },
    [releaseCodes],
  )

  const send = useCallback(
    async <T,>(payload: unknown, run: (key: string) => Promise<T>): Promise<T> => {
      const key = keyFor(payload)
      try {
        const result = await run(key)
        release(key)
        return result
      } catch (error) {
        if (isReleaseAnswer(error, releaseCodes)) release(key)
        throw error
      }
    },
    [keyFor, release, releaseCodes],
  )

  return { send, reset, keyFor, adopt }
}
