import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSetAtom, useStore } from "jotai";
import { errorAtom } from "@/shared/store";
import { disableRmIssuance, refreshMeFeatures } from "./auth.shell";
import type { RefreshSession } from "./auth.refresh-lock";
import { currentRefreshSession } from "./auth.refresh-session";
import { isRmIssuanceDisabledError, RM_ISSUANCE_DISABLED_TOAST } from "./rm-issuance-mode";

/**
 * Reaction to "RM Issuance is off" (BR3, BR4, N6). A 409 `RM_ISSUANCE_DISABLED` of a write (`fromError`, with the toast) or a
 * worker status of the same name (`fromWorker`) is authoritative: the flag turns false at once, so the pages show the info
 * page, and `/api/auth/me` is read again under the session guard. A failed read keeps the false value.
 *
 * The rejection belongs to the session that started the request (N6). `begin` reads that session when the write or the status
 * request starts; `fromError` and `fromWorker` take it back and do nothing when that session is no longer the live one.
 */
export function useRmIssuanceDisabled() {
    const store = useStore();
    const qc = useQueryClient();
    const setError = useSetAtom(errorAtom);

    /** Call it in the step that starts a write or a status request, and pass the result to `fromError` or `fromWorker`. */
    const begin = useCallback((): RefreshSession => currentRefreshSession(store), [store]);

    const fromWorker = useCallback(
        (requestedBy: RefreshSession | undefined) => {
            if (!requestedBy || !disableRmIssuance(store, qc, requestedBy)) return;
            void refreshMeFeatures(store, qc).catch(() => undefined);
        },
        [store, qc],
    );

    /** Returns true when `error` was the rejection; any other error is left to the caller. */
    const fromError = useCallback(
        (error: unknown, requestedBy: RefreshSession | undefined): boolean => {
            if (!isRmIssuanceDisabledError(error)) return false;
            // A rejection of a session that is gone is no message for the session that is live now.
            if (requestedBy?.isCurrent()) setError({ message: RM_ISSUANCE_DISABLED_TOAST });
            fromWorker(requestedBy);
            return true;
        },
        [setError, fromWorker],
    );

    return { begin, fromError, fromWorker };
}
