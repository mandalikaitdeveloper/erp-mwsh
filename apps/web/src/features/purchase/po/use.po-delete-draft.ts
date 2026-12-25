import { useCallback, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { RequestPurchaseOrderDeleteDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { isPoNotFound, ResendBlockedError } from "./po-command-outcome";
import { purchasePoKeys } from "./po.queries";
import * as poService from "./po.service";
import { invalidatePurchaseAndForecast } from "./use.po";

/** The whole attempt: the PO, the version, and the reason are captured once at the confirmation. A resend sends exactly this. */
export type PoDeleteDraftCommand = { slug: string; body: RequestPurchaseOrderDeleteDTO };
export type PoDeleteDraftTarget = { slug: string };

// The answers of the PO domain that prove a resend was refused (the version is stale, the body or the status is refused). The first
// request did not commit either. A 404 of the domain proves the draft is gone (`isPoNotFound`). Anything else about the resend
// alone (401, 403, 429, 5xx, an answer of the route layer, an answer without a body) keeps the result of the first request unknown.
const DELETE_POST_REPLAY_CODES = ["STALE_PURCHASE_ORDER_VERSION", "VALIDATION_ERROR"] as const;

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
    const outcome = useCommandOutcome<PoDeleteDraftCommand, { deleted_slug: string; matched_version: number }, string, PoDeleteDraftTarget>({
        execute: (command, _key, isCurrent) => {
            const blocked = slot.get()?.replay === true ? guardRef.current() : null;
            if (blocked !== null) throw new ResendBlockedError(blocked);
            return poService.deleteDraft(command.slug, command.body, isCurrent);
        },
        readIdentity,
        ownerGuard: true,
        slot,
        target: { slug },
        ownsAttempt: (attempt) => attempt.target.slug === slug,
        postReplayCodes: DELETE_POST_REPLAY_CODES,
        refreshQueryKeys: [],
        // The deleted draft keeps its cached detail: a refetch of it answers 404 and would replace the screen that holds the outcome.
        onCommit: () => void invalidatePurchaseAndForecast(queryClient, slug),
    });

    /** DS-M07 "Periksa Data": does the server still hold the draft? A hit stores the fresh detail in the cache. */
    const probe = useCallback(async (): Promise<PoDeleteDraftProbe> => {
        try {
            const po = await poService.detail(slug);
            queryClient.setQueryData(purchasePoKeys.detail(slug), po);
            return { state: "EXISTS", po };
        } catch (error) {
            if (!isPoNotFound(error)) throw error;
            void invalidatePurchaseAndForecast(queryClient, slug);
            return { state: "GONE" };
        }
    }, [queryClient, slug]);

    return { ...outcome, probe };
}

export type PoDeleteDraftOutcome = ReturnType<typeof useActionPoDeleteDraft>;
