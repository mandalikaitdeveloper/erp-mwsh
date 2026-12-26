import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { RequestPurchaseOrderDeleteDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { accessRefusal, isPoNotFound, ResendBlockedError, routeNotFoundAsUnknown, sendWithLiveAccess } from "./po-command-outcome";
import { clearPurchaseOrderGone, markPurchaseOrderGone, purchasePoKeys } from "./po.queries";
import * as poService from "./po.service";
import { invalidatePurchaseAndForecast } from "./use.po";

/** The whole attempt: the PO, the version, and the reason are captured once at the confirmation. A resend sends exactly this. */
export type PoDeleteDraftCommand = { slug: string; body: RequestPurchaseOrderDeleteDTO };
export type PoDeleteDraftTarget = { slug: string };

// The answer of the PO domain that proves a resend was refused: the version is stale. The first request did not commit either.
// A 404 of the domain proves the draft is gone (`isPoNotFound`). Anything else about the resend alone keeps the result of the
// first request unknown: 401, 403, 429, 5xx, an answer of the route layer (a 404, or the generic VALIDATION_ERROR that the route
// validator also answers before the handler runs), an answer without a body.
const DELETE_POST_REPLAY_CODES = ["STALE_PURCHASE_ORDER_VERSION"] as const;

export type PoDeleteDraftProbe = { state: "EXISTS"; po: ResponsePurchaseOrderDTO } | { state: "GONE" };

/**
 * Hapus Draf through the outcome layer (DS-M07, FS12), owned by the dialog: the attempt lives as long as the dialog does.
 * The command is captured at the confirmation. `resendGuard` returns the access reason (or null) and runs right before a resend
 * leaves, also after a wait for the network; a refusal sends nothing and keeps the attempt.
 */
export function useActionPoDeleteDraft(slug: string, resendGuard: () => string | null) {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const slot = useCommandAttemptSlot<PoDeleteDraftCommand, string, PoDeleteDraftTarget>();
    const guardRef = useRef(resendGuard);
    guardRef.current = resendGuard;
    const readIdentity = useCallback(() => authScopeFromStore(store), [store]);
    // False once the dialog is gone (the user moved to another PO). A layout effect, so it flips in the commit that removes the dialog.
    const activeRef = useRef(true);
    useLayoutEffect(() => {
        activeRef.current = true;
        return () => { activeRef.current = false; };
    }, []);
    // The PO that an answer proved gone (a success, a 404 of the PO domain, or a probe that found it gone). The hook owns its
    // cleanup, whether the dialog is still mounted or not (P2-R4-F4, R5-F3, R6-F2). The lists are invalidated once per answer
    // (R6-F3). No reader may be served the gone draft from the cache: it is marked gone at once, and the loaders of the detail and
    // the edit route refuse a marked slug, so a browser back never shows it (R7-F1). The cached detail itself cannot leave while
    // the dialog is mounted: the detail page observes it, and a removed entry makes the page rebuild it, answer 404, and drop the
    // dialog with the message it shows. It leaves at once when the dialog is gone, and when this hook goes away otherwise.
    const goneSlug = useRef<string | null>(null);
    const evictGone = useCallback(() => {
        if (goneSlug.current === null) return;
        // The mark goes with the old detail: the cache is empty then, so the next reader asks the server (R8-F1).
        queryClient.removeQueries({ queryKey: purchasePoKeys.detail(goneSlug.current), exact: true });
        clearPurchaseOrderGone(queryClient, goneSlug.current);
    }, [queryClient]);
    useEffect(() => () => evictGone(), [evictGone]);
    const cleanAfterGone = useCallback((confirmed: string) => {
        void invalidatePurchaseAndForecast(queryClient, confirmed);
        markPurchaseOrderGone(queryClient, confirmed);
        goneSlug.current = confirmed;
        if (!activeRef.current) evictGone();
    }, [queryClient, evictGone]);
    const outcome = useCommandOutcome<PoDeleteDraftCommand, { deleted_slug: string; matched_version: number }, string, PoDeleteDraftTarget>({
        execute: (command, _key, isCurrent) => {
            // A DELETE that waited for the network leaves only while its dialog is still there (P1-R4-F1).
            if (!activeRef.current) throw new ResendBlockedError("Dialog penghapusan sudah ditutup");
            // A refusal of a first send is a clean refusal (nothing left); a refusal of a resend keeps the unknown attempt (R6-F1).
            const replay = slot.get()?.replay === true;
            const blocked = guardRef.current();
            if (blocked !== null) throw accessRefusal(blocked, replay);
            return sendWithLiveAccess(isCurrent, () => guardRef.current(), (guard) => poService.deleteDraft(command.slug, command.body, guard), (reason) => accessRefusal(reason, replay))
                // A 404 of the route layer on the resend proves nothing: the resend stays open (P1-R4-F5).
                .catch((error: unknown) => {
                    // A 404 of the PO domain proves the draft is gone, with or without a dialog to see it (R5-F3).
                    if (isPoNotFound(error)) cleanAfterGone(command.slug);
                    throw replay ? routeNotFoundAsUnknown(error) : error;
                });
        },
        readIdentity,
        ownerGuard: true,
        slot,
        target: { slug },
        ownsAttempt: (attempt) => attempt.target.slug === slug,
        postReplayCodes: DELETE_POST_REPLAY_CODES,
        refreshQueryKeys: [],
        onCommit: () => cleanAfterGone(slug),
    });

    /** DS-M07 "Periksa Data": does the server still hold the draft? A hit stores the fresh detail in the cache. */
    const probe = useCallback(async (): Promise<PoDeleteDraftProbe> => {
        try {
            const po = await poService.detail(slug);
            queryClient.setQueryData(purchasePoKeys.detail(slug), po);
            return { state: "EXISTS", po };
        } catch (error) {
            if (!isPoNotFound(error)) throw error;
            cleanAfterGone(slug);
            return { state: "GONE" };
        }
    }, [queryClient, slug, cleanAfterGone]);

    /** False once the dialog of this hook is gone: a late success then navigates nowhere. */
    const isActive = useCallback(() => activeRef.current, []);

    return { ...outcome, probe, isActive };
}

export type PoDeleteDraftOutcome = ReturnType<typeof useActionPoDeleteDraft>;
