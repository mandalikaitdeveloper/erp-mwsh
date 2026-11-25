import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { ApiClientError, ApiOutcomeUnknownError, apiErrorCode } from '@/lib/api'
import { classifyMutationOutcome } from '@/lib/mutation-outcome'
import { refetchQueryTargetsFresh } from '@/lib/query-refresh'
import { useCommandKey } from '@/hooks/use-command-key'

export type CommandOutcomeStatus = 'idle' | 'saving' | 'success' | 'failure' | 'uncertain' | 'refresh-failed'

export interface CommandAttempt<TPayload, TIdentity> {
  payload: TPayload
  key: string
  identity: TIdentity
  postReplayCodes: readonly string[]
}

interface UseCommandOutcomeOptions<TPayload, TResponse, TIdentity> {
  execute: (payload: TPayload, key: string, isCurrent: () => boolean) => Promise<TResponse>
  readIdentity: () => TIdentity
  pendingAttempt: CommandAttempt<TPayload, TIdentity> | null
  onPendingAttemptChange: (attempt: CommandAttempt<TPayload, TIdentity> | null) => void
  postReplayCodes?: readonly string[]
  releaseCodes?: readonly string[]
  refreshQueryKeys?: readonly QueryKey[] | (() => readonly QueryKey[])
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

export type CommandOutcomeResult<TResponse> =
  | { sent: true; response: TResponse }
  | { sent: false; reason: 'blocked' | 'identity-changed' }

/** Keep write outcome separate from refresh state and let the caller own an uncertain command attempt. */
export function useCommandOutcome<TPayload, TResponse, TIdentity>(
  options: UseCommandOutcomeOptions<TPayload, TResponse, TIdentity>,
) {
  const queryClient = useQueryClient()
  const commandKey = useCommandKey(options.releaseCodes)
  const inFlight = useRef(false)
  const [status, setStatus] = useState<CommandOutcomeStatus>('idle')
  const [error, setError] = useState<unknown>(null)
  const [reloadError, setReloadError] = useState<unknown>(null)
  const readIdentityRef = useRef(options.readIdentity)
  readIdentityRef.current = options.readIdentity
  const currentIdentity = readIdentityRef.current()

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
        })
        return options.execute(payload, key, () => Object.is(readIdentityRef.current(), identity))
      })
    },
    retry: 0,
    networkMode: 'online',
  })

  const refreshTargets = useCallback(async (): Promise<boolean> =>
    refetchQueryTargetsFresh(
      queryClient,
      typeof options.refreshQueryKeys === 'function' ? options.refreshQueryKeys() : options.refreshQueryKeys ?? [],
    ),
  [options.refreshQueryKeys, queryClient])

  const refreshAfterCommit = useCallback(() => {
    void refreshTargets().then((fresh) => {
      options.onRefreshResult?.(fresh)
      if (!fresh) setStatus('refresh-failed')
    })
  }, [options.onRefreshResult, refreshTargets])

  useEffect(() => {
    const attempt = options.pendingAttempt
    if (!attempt || Object.is(currentIdentity, attempt.identity)) return

    options.onPendingAttemptChange(null)
    commandKey.reset()
    setError(identityError())
    setStatus('uncertain')
  }, [commandKey.reset, currentIdentity, options.onPendingAttemptChange, options.pendingAttempt])

  const submit = useCallback(async (payload: TPayload): Promise<CommandOutcomeResult<TResponse>> => {
    if (inFlight.current || options.pendingAttempt !== null || status === 'uncertain') return { sent: false, reason: 'blocked' }

    inFlight.current = true
    setError(null)
    setReloadError(null)
    setStatus('saving')
    let createdAttempt: CommandAttempt<TPayload, TIdentity> | null = null

    try {
      const response = await mutation.mutateAsync({
        payload,
        identity: readIdentityRef.current(),
        onAttemptCreated: (attempt) => {
          createdAttempt = attempt
        },
      })
      commandKey.reset()
      options.onPendingAttemptChange(null)
      setStatus('success')
      options.onCommit?.()
      refreshAfterCommit()
      return { sent: true, response }
    } catch (caught: unknown) {
      setError(caught)
      if (caught instanceof ApiOutcomeUnknownError && caught.reason === 'identity') {
        // The session changed. A send that already left may have committed, so it stays uncertain without a resend;
        // a check that stopped the send is a plain failure: nothing went out.
        options.onPendingAttemptChange(null)
        commandKey.reset()
        setStatus(createdAttempt ? 'uncertain' : 'failure')
      } else if (createdAttempt && classifyMutationOutcome(caught) === 'uncertain') {
        options.onPendingAttemptChange(createdAttempt)
        setStatus('uncertain')
      } else {
        setStatus('failure')
      }
      throw caught
    } finally {
      inFlight.current = false
    }
  }, [commandKey.reset, mutation.mutateAsync, options.onCommit, options.onPendingAttemptChange, options.pendingAttempt, refreshAfterCommit, status])

  const resend = useCallback(async (): Promise<CommandOutcomeResult<TResponse>> => {
    const attempt = options.pendingAttempt
    if (!attempt || inFlight.current) return { sent: false, reason: 'blocked' }

    if (!Object.is(readIdentityRef.current(), attempt.identity)) {
      options.onPendingAttemptChange(null)
      commandKey.reset()
      setError(identityError())
      setStatus('uncertain')
      return { sent: false, reason: 'identity-changed' }
    }

    inFlight.current = true
    setError(null)
    setReloadError(null)
    setStatus('saving')

    try {
      const response = await mutation.mutateAsync({
        payload: attempt.payload,
        identity: attempt.identity,
        replayAttempt: attempt,
      })
      options.onPendingAttemptChange(null)
      commandKey.reset()
      setStatus('success')
      options.onCommit?.()
      refreshAfterCommit()
      return { sent: true, response }
    } catch (caught: unknown) {
      setError(caught)
      if (caught instanceof ApiClientError && attempt.postReplayCodes.includes(apiErrorCode(caught) ?? '')) {
        options.onPendingAttemptChange(null)
        commandKey.reset()
        setStatus('failure')
      } else {
        if (caught instanceof ApiOutcomeUnknownError && caught.reason === 'identity') {
          options.onPendingAttemptChange(null)
          commandKey.reset()
        }
        setStatus('uncertain')
      }
      throw caught
    } finally {
      inFlight.current = false
    }
  }, [commandKey.reset, mutation.mutateAsync, options.onCommit, options.onPendingAttemptChange, options.pendingAttempt, refreshAfterCommit])

  const checkData = useCallback(async (): Promise<boolean> => {
    const fresh = await refreshTargets()
    setReloadError(fresh ? null : new Error('Data terbaru gagal dimuat. Coba lagi.'))
    if (fresh && status === 'refresh-failed') setStatus('success')
    return fresh
  }, [refreshTargets, status])

  const discard = useCallback(() => {
    if (inFlight.current) return
    commandKey.reset()
    options.onPendingAttemptChange(null)
    setError(null)
    setReloadError(null)
    setStatus('idle')
  }, [commandKey.reset, options.onPendingAttemptChange])

  const accessError = (error instanceof ApiClientError && [401, 403, 404].includes(error.status)) ||
    (error instanceof ApiOutcomeUnknownError && error.reason === 'identity')
  const identityMatches = options.pendingAttempt !== null && Object.is(currentIdentity, options.pendingAttempt.identity)

  return {
    status: status === 'saving' ? status : options.pendingAttempt ? 'uncertain' : status,
    error,
    reloadError,
    isSaving: status === 'saving',
    canResend: Boolean(options.pendingAttempt && identityMatches && !accessError),
    submit,
    resend,
    checkData,
    discard,
  }
}
