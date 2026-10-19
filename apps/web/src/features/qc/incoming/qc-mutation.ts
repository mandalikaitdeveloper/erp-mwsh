import { useRef } from "react";
import { useMutation, useQueryClient, type QueryClient, type QueryKey, type UseMutationResult } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";

// One idempotency key per pending action. A retry of the same payload after a failure reuses the key,
// so the API replays the first result (QC-22). A changed payload or a success starts a new key.
export type QCIdempotencyTracker = {
  keyFor: (payload: unknown, proposedKey?: string) => string;
  settle: () => void;
};

export function createQCIdempotencyTracker(newKey: () => string = () => crypto.randomUUID()): QCIdempotencyTracker {
  let pending: { fingerprint: string; key: string } | null = null;
  return {
    keyFor: (payload, proposedKey) => {
      const fingerprint = JSON.stringify(normalize(payload));
      if (pending?.fingerprint !== fingerprint) pending = { fingerprint, key: proposedKey ?? newKey() };
      return pending.key;
    },
    settle: () => {
      pending = null;
    },
  };
}

// Sorted object keys; a File counts by name, size, type, and last change.
function normalize(value: unknown): unknown {
  if (value instanceof File) return { file: [value.name, value.size, value.type, value.lastModified] };
  if (Array.isArray(value)) return value.map(normalize);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, entry]) => [key, normalize(entry)]),
    );
  }
  return value;
}

type QCMutationConfig<TData, TVariables> = {
  // Sends the request with the key that the hook owns.
  mutationFn: (variables: TVariables, idempotencyKey: string) => Promise<TData>;
  // Payload identity for the key; the default is the variables.
  fingerprint?: (variables: TVariables) => unknown;
  // A key that the caller chose for a new action.
  proposedKey?: (variables: TVariables) => string | undefined;
  // Query key prefixes to refresh after a success.
  invalidates: (variables: TVariables) => readonly QueryKey[];
  // Cache refresh owned by another feature, for example all RM stock caches.
  alsoInvalidate?: (queryClient: QueryClient) => Promise<unknown>;
  // Query key prefixes to reload on 409, so the next attempt sends the current version.
  reloads: (variables: TVariables) => readonly QueryKey[];
};

export function useQCMutation<TData, TVariables>(
  config: QCMutationConfig<TData, TVariables>,
): UseMutationResult<TData, ApiClientError, TVariables> {
  const queryClient = useQueryClient();
  const trackerRef = useRef<QCIdempotencyTracker | null>(null);
  const tracker = (trackerRef.current ??= createQCIdempotencyTracker());
  const refresh = (keys: readonly QueryKey[]) => Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));

  return useMutation<TData, ApiClientError, TVariables>({
    mutationFn: (variables) => {
      const payload = config.fingerprint ? config.fingerprint(variables) : variables;
      return config.mutationFn(variables, tracker.keyFor(payload, config.proposedKey?.(variables)));
    },
    onSuccess: async (_data, variables) => {
      tracker.settle();
      await Promise.all([refresh(config.invalidates(variables)), config.alsoInvalidate?.(queryClient)]);
    },
    onError: async (error, variables) => {
      if (error instanceof ApiClientError && error.status === 409) await refresh(config.reloads(variables));
    },
  });
}
