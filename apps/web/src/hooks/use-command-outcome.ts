import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { ApiClientError, ApiOutcomeUnknownError, apiErrorCode } from '@/lib/api'
import { classifyMutationOutcome } from '@/lib/mutation-outcome'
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
  refreshQueryKeys?: readonly QueryKey[]
  onRefreshResult?: (fresh: boolean) => void
}

interface MutationVariables<TPayload, TIdentity> {
  payload: TPayload
  identity: TIdentity
  replayAttempt?: CommandAttempt<TPayload, TIdentity>
  onAttemptCreated?: (attempt: CommandAttempt<TPayload, TIdentity>) => void
}

async function refetchTargets(
  queryClient: ReturnType<typeof useQueryClient>,
  queryKeys: readonly QueryKey[],
): Promise<boolean> {
  if (queryKeys.length === 0) return true

  const before = queryKeys.flatMap((queryKey) =>
    queryClient.getQueryCache().findAll({ queryKey, exact: true }).map((query) => ({
      query,
      dataUpdatedAt: query.state.dataUpdatedAt,
      dataUpdateCount: query.state.dataUpdateCount,
    })),
  )
  if (before.length === 0) return false

  const refreshResults = await Promise.allSettled(
    queryKeys.map((queryKey) =>
      queryClient.refetchQueries({ queryKey, exact: true, type: 'all' }, { throwOnError: true }),
    ),
  )
  if (refreshResults.some((result) => result.status === 'rejected')) return false

  // TanStack timestamps have millisecond precision; the update count proves a new value even within one millisecond.
  return before.every(({ query, dataUpdatedAt, dataUpdateCount }) =>
    query.state.status === 'success' &&
    query.state.fetchStatus === 'idle' &&
    query.state.dataUpdatedAt >= dataUpdatedAt && query.state.dataUpdateCount > dataUpdateCount,
  )
}

function identityError(): ApiOutcomeUnknownError {
  return new ApiOutcomeUnknownError('identity', new Error('The command identity changed before the send.'))
}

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

  const mutation = useMutation<
    TResponse,
    ApiClientError | ApiOutcomeUnknownError,
    MutationVariables<TPayload, TIdentity>
  >({
    mutationFn: async ({ payload, identity, replayAttempt, onAttemptCreated }) => {
      if (!Object.is(options.readIdentity(), identity)) throw identityError()

      if (replayAttempt) {
        return options.execute(replayAttempt.payload, replayAttempt.key, () =>
          Object.is(options.readIdentity(), replayAttempt.identity),
        )
      }

      return commandKey.send(payload, (key) => {
        onAttemptCreated?.({
          payload,
          key,
          identity,
          postReplayCodes: [...(options.postReplayCodes ?? [])],
        })
        return options.execute(payload, key, () => Object.is(options.readIdentity(), identity))
      })
    },
    retry: 0,
    networkMode: 'online',
  })

  const refreshTargets = useCallback(async (): Promise<boolean> => {
    const fresh = await refetchTargets(queryClient, options.refreshQueryKeys ?? [])
    options.onRefreshResult?.(fresh)
    return fresh
  }, [options.onRefreshResult, options.refreshQueryKeys, queryClient])

  const refreshAfterCommit = useCallback(() => {
    void refreshTargets().then((fresh) => {
      if (!fresh) setStatus('refresh-failed')
    })
  }, [refreshTargets])

  useEffect(() => {
    const attempt = options.pendingAttempt
    if (!attempt || Object.is(options.readIdentity(), attempt.identity)) return

    options.onPendingAttemptChange(null)
    commandKey.reset()
    setError(identityError())
    setStatus('uncertain')
  }, [commandKey.reset, options.onPendingAttemptChange, options.pendingAttempt, options.readIdentity])

  const submit = useCallback(async (payload: TPayload): Promise<TResponse | undefined> => {
    if (inFlight.current || options.pendingAttempt !== null) return undefined

    inFlight.current = true
    setError(null)
    setReloadError(null)
    setStatus('saving')
    let createdAttempt: CommandAttempt<TPayload, TIdentity> | null = null

    try {
      const response = await mutation.mutateAsync({
        payload,
        identity: options.readIdentity(),
        onAttemptCreated: (attempt) => {
          createdAttempt = attempt
        },
      })
      commandKey.reset()
      options.onPendingAttemptChange(null)
      setStatus('success')
      refreshAfterCommit()
      return response
    } catch (caught: unknown) {
      setError(caught)
      if (createdAttempt && classifyMutationOutcome(caught) === 'uncertain') {
        options.onPendingAttemptChange(createdAttempt)
        setStatus('uncertain')
      } else {
        setStatus('failure')
      }
      throw caught
    } finally {
      inFlight.current = false
    }
  }, [commandKey.reset, mutation.mutateAsync, options.onPendingAttemptChange, options.pendingAttempt, options.readIdentity, refreshAfterCommit])

  const resend = useCallback(async (): Promise<TResponse | undefined> => {
    const attempt = options.pendingAttempt
    if (!attempt || inFlight.current) return undefined

    if (!Object.is(options.readIdentity(), attempt.identity)) {
      options.onPendingAttemptChange(null)
      commandKey.reset()
      setError(identityError())
      setStatus('uncertain')
      return undefined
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
      refreshAfterCommit()
      return response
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
  }, [commandKey.reset, mutation.mutateAsync, options.onPendingAttemptChange, options.pendingAttempt, options.readIdentity, refreshAfterCommit])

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

  const accessError = error instanceof ApiClientError && [401, 403, 404].includes(error.status)
  const identityMatches = options.pendingAttempt !== null &&
    Object.is(options.readIdentity(), options.pendingAttempt.identity)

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
