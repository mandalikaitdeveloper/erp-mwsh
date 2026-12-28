import { useCallback, useRef } from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { RequestMergeDTO, RequestMergePreviewDTO, ResponseMergeDTO } from "@erp/shared/purchase/po/merge/merge.schema";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { useCommandAttemptSlot, type CommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { purchasePoKeys } from "../po.queries";
import { invalidatePurchaseAndForecast } from "../use.po";
import { useDraftActionPreview } from "../draft-action/use.draft-action-preview";
import { mergeKeys } from "./merge.queries";
import * as mergeService from "./merge.service";

/* ─── READ: the Gabung Draft page (ui.md U6) ────────────────────────────── */

/** The preview of the whole input; waits for it (`null`). The shared preview settles the input for 300 ms and keeps the last answer only. */
export function useMergePreview(input: RequestMergePreviewDTO | null) {
    return useDraftActionPreview({
        input,
        queryKey: (body: RequestMergePreviewDTO) => mergeKeys.preview(body),
        fetchPreview: (body: RequestMergePreviewDTO) => mergeService.previewMerge(body),
    });
}

/* ─── ACTION: the merge (S11, FS12, ADR 0015) ───────────────────────────── */

/** The whole attempt is the body: the drafts, their versions, the main draft, and the reason. A resend sends exactly this with the first key. */
export type MergeBody = Omit<RequestMergeDTO, "idempotency_key">;
export type MergeTarget = { kind: "merge" };
export type MergeSlot = CommandAttemptSlot<MergeBody, string, MergeTarget>;

/**
 * The codes the write raises only after its replay lookup (api.md → Idempotency and resend: the lookup runs before every state
 * check). Only these unlock the page after a resend (L305); every other rejection keeps the outcome uncertain: a 429, a
 * 401/403/404, a 409 IDEMPOTENCY_CONFLICT, a 5xx, and the generic 400 and 422 VALIDATION_ERROR that the route validator also raises.
 */
export const MERGE_POST_REPLAY_CODES = [
    "STALE_PURCHASE_ORDER_VERSION",
    PURCHASE_ORDER_ERROR_CODE.PO_ACTION_BLOCKED,
    "RECOMMENDATION_ALLOCATION_LOCKED",
    "STALE_RM_WORK_ORDER",
] as const;

export interface MergeOptions {
    /** The slot of the component that stays mounted. Without it, the hook keeps its own for the page that mounts it. */
    slot?: MergeSlot;
    /** The reads that stay mounted after the save. Their failed refresh shows the saved-but-stale notice. Default: the detail of the main draft. */
    refreshQueryKeys?: readonly QueryKey[];
    onRefreshResult?: (fresh: boolean) => void;
}

/**
 * Gabung Draft through the outcome layer (DS-M07, ui.md U10). One `idempotency_key` per page open: the key is made at the first
 * send, an unchanged retry after a refusal and "Kirim Ulang" keep it, and a changed input after a refusal gets a new one.
 * A resend sends the first body, never the form that the user edited meanwhile.
 */
export function useActionMergeDrafts(options: MergeOptions = {}) {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const ownSlot = useCommandAttemptSlot<MergeBody, string, MergeTarget>();
    const slot = options.slot ?? ownSlot;
    const readIdentity = useCallback(() => authScopeFromStore(store), [store]);
    // The main draft of the save that the server confirmed last. The slot has let the attempt go when the refresh reads it.
    const committedMain = useRef<string | null>(null);
    const refreshQueryKeys = useCallback((): readonly QueryKey[] => {
        const main = committedMain.current ?? slot.get()?.payload.main_slug;
        return options.refreshQueryKeys ?? (main === undefined || main === null ? [] : [purchasePoKeys.detail(main)]);
    }, [options.refreshQueryKeys, slot]);
    const outcome = useCommandOutcome<MergeBody, ResponseMergeDTO, string, MergeTarget>({
        execute: async (body, key, isCurrent) => {
            committedMain.current = null;
            const response = await mergeService.mergeDrafts({ ...body, idempotency_key: key }, isCurrent);
            committedMain.current = body.main_slug;
            return response;
        },
        readIdentity,
        ownerGuard: true,
        slot,
        target: { kind: "merge" },
        postReplayCodes: MERGE_POST_REPLAY_CODES,
        refreshQueryKeys,
        // The PO list, details, history, and approvals change, and so do the Recommendation unit history and blockers (BR16).
        onCommit: () => void invalidatePurchaseAndForecast(queryClient),
        onRefreshResult: options.onRefreshResult,
    });
    return { ...outcome, submit: (body: MergeBody) => outcome.submit(body) };
}
