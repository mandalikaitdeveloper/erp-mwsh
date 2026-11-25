import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { ApiClientError, ApiOutcomeUnknownError, apiErrorCode } from '@/lib/api'
import { classifyMutationOutcome } from '@/lib/mutation-outcome'
import { refetchQueryTargetsFresh } from '@/lib/query-refresh'
import { useCommandKey } from '@/hooks/use-command-key'

export type CommandOutcomeStatus = 'idle' | 'saving' | 'success' | 'failure' | 'uncertain' | 'refresh-failed'

/**
 * One command the owner keeps from the moment its send starts. `phase` says whether the send is still running
 * ('sending') or its answer was lost ('uncertain'). `replay` is true once the answer of a send was lost, so a send
 * that runs now is a resend of the same key and payload.
 */
export interface CommandAttempt<TPayload, TIdentity> {
  payload: TPayload
  key: string
  identity: TIdentity
  postReplayCodes: readonly string[]
  phase: 'sending' | 'uncertain'
  replay: boolean
}

type KeyGetter = readonly QueryKey[] | (() => readonly QueryKey[])

interface UseCommandOutcomeOptions<TPayload, TResponse, TIdentity> {
  execute: (payload: TPayload, key: string, isCurrent: () => boolean) => Promise<TResponse>
  readIdentity: () => TIdentity
  pendingAttempt: CommandAttempt<TPayload, TIdentity> | null
  onPendingAttemptChange: (attempt: CommandAttempt<TPayload, TIdentity> | null) => void
  postReplayCodes?: readonly string[]
  releaseCodes?: readonly string[]
  /** The reads a confirmed commit refreshes. */
  refreshQueryKeys?: KeyGetter
  /** The reads "Periksa Data" checks. Defaults to the refresh targets. */
  checkQueryKeys?: KeyGetter
  onRefreshResult?: (fresh: boolean) => void
  onCommit?: () => void
}

interface MutationVariables<TPayload, TIdentity> {
  payload: TPayload
  identity: TIdentity
  replayAttempt?: CommandAttempt<TPayload, TIdentity>
  onAttemptCreated?: (attempt: CommandAttempt<TPayload, TIdentity>) => void
}

function identityError(): ApiOutcomeUnknownError {
  return new ApiOutcomeUnknownError('identity', new Error('The command identity changed before the send.'))
}

const resolveKeys = (keys: KeyGetter | undefined): readonly QueryKey[] =>
  typeof keys === 'function' ? keys() : keys ?? []

export type CommandOutcomeResult<TResponse> =
  | { sent: true; response: TResponse }
  | { sent: false; reason: 'blocked' | 'identity-changed' }

/** Keep write outcome separate from refresh state and let the caller own the command attempt. */
export function useCommandOutcome<TPayload, TResponse, TIdentity>(
  options: UseCommandOutcomeOptions<TPayload, TResponse, TIdentity>,
) {
  type Attempt = CommandAttempt<TPayload, TIdentity>
  const queryClient = useQueryClient()
  const commandKey = useCommandKey(options.releaseCodes)
  const inFlight = useRef(false)
  const [status, setStatusState] = useState<CommandOutcomeStatus>('idle')
  const [error, setError] = useState<unknown>(null)
  const [reloadError, setReloadError] = useState<unknown>(null)
  const readIdentityRef = useRef(options.readIdentity)
  readIdentityRef.current = options.readIdentity
  const currentIdentity = readIdentityRef.current()

  // The lock lives in refs, so a `submit` or `resend` captured in an earlier render sees the same state as a new one.
  // The ref follows the owner's attempt when it changes, and is set at once when this hook changes it.
  const statusRef = useRef<CommandOutcomeStatus>('idle')
  const ownerAttempt = options.pendingAttempt
  const seenAttempt = useRef(ownerAttempt)
  const attemptRef = useRef<Attempt | null>(ownerAttempt)
  if (seenAttempt.current !== ownerAttempt) {
    seenAttempt.current = ownerAttempt
    attemptRef.current = ownerAttempt
  }
  const optionsRef = useRef(options)
  optionsRef.current = options

  const setStatus = useCallback((next: CommandOutcomeStatus) => {
    statusRef.current = next
    setStatusState(next)
  }, [])
  const setAttempt = useCallback((next: Attempt | null) => {
    attemptRef.current = next
    optionsRef.current.onPendingAttemptChange(next)
  }, [])

  const mutation = useMutation<
    TResponse,
    ApiClientError | ApiOutcomeUnknownError,
    MutationVariables<TPayload, TIdentity>
  >({
    mutationFn: async ({ payload, identity, replayAttempt, onAttemptCreated }) => {
      if (!Object.is(readIdentityRef.current(), identity)) throw identityError()

      if (replayAttempt) {
        return options.execute(replayAttempt.payload, replayAttempt.key, () =>
          Object.is(readIdentityRef.current(), replayAttempt.identity),
        )
      }

      return commandKey.send(payload, (key) => {
        onAttemptCreated?.({
          payload,
          key,
          identity,
          postReplayCodes: [...(options.postReplayCodes ?? [])],
          phase: 'sending',
          replay: false,
        })
        return options.execute(payload, key, () => Object.is(readIdentityRef.current(), identity))
      })
    },
    retry: 0,
    networkMode: 'online',
  })

  const refreshKeys = useCallback(async (keys: KeyGetter | undefined): Promise<boolean> => {
    try {
      return await refetchQueryTargetsFresh(queryClient, resolveKeys(keys))
    } catch {
      return false
    }
  }, [queryClient])

  // A confirmed save is never undone by what follows it: a failing commit hook or target selection is a refresh failure.
  const afterCommit = useCallback(() => {
    const current = optionsRef.current
    let fresh: Promise<boolean>
    try {
      current.onCommit?.()
      fresh = refreshKeys(current.refreshQueryKeys)
    } catch {
      fresh = Promise.resolve(false)
    }
    void fresh.then((isFresh) => {
      try {
        current.onRefreshResult?.(isFresh)
      } finally {
        if (!isFresh) setStatus('refresh-failed')
      }
    })
  }, [refreshKeys, setStatus])

  useEffect(() => {
    const attempt = options.pendingAttempt
    if (!attempt || Object.is(currentIdentity, attempt.identity)) return

    setAttempt(null)
    commandKey.reset()
    setError(identityError())
    setStatus('uncertain')
  }, [commandKey.reset, currentIdentity, options.pendingAttempt, setAttempt, setStatus])

  const submit = useCallback(async (payload: TPayload): Promise<CommandOutcomeResult<TResponse>> => {
    if (inFlight.current || attemptRef.current !== null || statusRef.current === 'uncertain') {
      return { sent: false, reason: 'blocked' }
    }

    inFlight.current = true
    setError(null)
    setReloadError(null)
    setStatus('saving')
    let createdAttempt: Attempt | null = null
    let response: TResponse

    try {
      response = await mutation.mutateAsync({
        payload,
        identity: readIdentityRef.current(),
        onAttemptCreated: (attempt) => {
          createdAttempt = attempt
          setAttempt(attempt)
        },
      })
    } catch (caught: unknown) {
      setError(caught)
      if (caught instanceof ApiOutcomeUnknownError && caught.reason === 'identity') {
        // The session changed. A send that already left may have committed, so it stays uncertain without a resend;
        // a check that stopped the send is a plain failure: nothing went out.
        setAttempt(null)
        commandKey.reset()
        setStatus(createdAttempt ? 'uncertain' : 'failure')
      } else if (createdAttempt && classifyMutationOutcome(caught) === 'uncertain') {
        // The lock is set before the in-flight flag clears.
        setStatus('uncertain')
        setAttempt({ ...(createdAttempt as Attempt), phase: 'uncertain', replay: true })
      } else {
        if (createdAttempt) setAttempt(null)
        setStatus('failure')
      }
      inFlight.current = false
      throw caught
    }

    commandKey.reset()
    setAttempt(null)
    setStatus('success')
    inFlight.current = false
    afterCommit()
    return { sent: true, response }
  }, [afterCommit, commandKey.reset, mutation.mutateAsync, setAttempt, setStatus])

  const resend = useCallback(async (): Promise<CommandOutcomeResult<TResponse>> => {
    const attempt = attemptRef.current
    if (!attempt || attempt.phase === 'sending' || inFlight.current) return { sent: false, reason: 'blocked' }

    if (!Object.is(readIdentityRef.current(), attempt.identity)) {
      setAttempt(null)
      commandKey.reset()
      setError(identityError())
      setStatus('uncertain')
      return { sent: false, reason: 'identity-changed' }
    }

    inFlight.current = true
    setError(null)
    setReloadError(null)
    setStatus('saving')
    setAttempt({ ...attempt, phase: 'sending', replay: true })
    let response: TResponse

    try {
      response = await mutation.mutateAsync({
        payload: attempt.payload,
        identity: attempt.identity,
        replayAttempt: attempt,
      })
    } catch (caught: unknown) {
      setError(caught)
      if (caught instanceof ApiClientError && attempt.postReplayCodes.includes(apiErrorCode(caught) ?? '')) {
        setAttempt(null)
        commandKey.reset()
        setStatus('failure')
      } else if (caught instanceof ApiOutcomeUnknownError && caught.reason === 'identity') {
        setAttempt(null)
        commandKey.reset()
        setStatus('uncertain')
      } else {
        setStatus('uncertain')
        setAttempt({ ...attempt, phase: 'uncertain', replay: true })
      }
      inFlight.current = false
      throw caught
    }

    setAttempt(null)
    commandKey.reset()
    setStatus('success')
    inFlight.current = false
    afterCommit()
    return { sent: true, response }
  }, [afterCommit, commandKey.reset, mutation.mutateAsync, setAttempt, setStatus])

  // "Periksa Data" reads its own targets and never reports to the page as a saved refresh.
  const checkData = useCallback(async (): Promise<boolean> => {
    const keys = optionsRef.current.checkQueryKeys ?? optionsRef.current.refreshQueryKeys
    const fresh = await refreshKeys(keys)
    setReloadError(fresh ? null : new Error('Data terbaru gagal dimuat. Coba lagi.'))
    if (fresh && statusRef.current === 'refresh-failed') setStatus('success')
    return fresh
  }, [refreshKeys, setStatus])

  // A send that is running cannot be discarded: its key and payload stay until the answer arrives.
  const discard = useCallback((): boolean => {
    if (inFlight.current || attemptRef.current?.phase === 'sending') return false
    commandKey.reset()
    setAttempt(null)
    setError(null)
    setReloadError(null)
    setStatus('idle')
    return true
  }, [commandKey.reset, setAttempt, setStatus])

  const accessError = (error instanceof ApiClientError && [401, 403, 404].includes(error.status)) ||
    (error instanceof ApiOutcomeUnknownError && error.reason === 'identity')
  const identityMatches = ownerAttempt !== null && Object.is(currentIdentity, ownerAttempt.identity)
  const sending = status === 'saving' || ownerAttempt?.phase === 'sending'

  return {
    status: sending ? 'saving' as const : ownerAttempt ? 'uncertain' as const : status,
    error,
    reloadError,
    isSaving: sending,
    // A resend that runs now still shows the uncertain state; a first send that runs on another mount does not.
    resending: ownerAttempt?.phase === 'sending' && ownerAttempt.replay,
    canResend: Boolean(ownerAttempt && identityMatches && !accessError && (ownerAttempt.phase === 'uncertain' || ownerAttempt.replay)),
    submit,
    resend,
    checkData,
    discard,
  }
}
