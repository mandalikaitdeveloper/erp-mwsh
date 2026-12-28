import { useCallback } from "react";
import { skipToken, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { RequestSplitDTO, RequestSplitPreviewDTO, ResponseSplitDTO } from "@erp/shared/purchase/po/split/split.schema";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { useCommandAttemptSlot, type CommandAttemptSlot, type CommandSlotAttempt } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { purchasePoKeys } from "../po.queries";
import { invalidatePurchaseAndForecast } from "../use.po";
import { splitQueries } from "./split.queries";
import * as splitService from "./split.service";

/* ─── READ: the Pisah Draft page (ui.md U6) ─────────────────────────────── */

// Only the key of an idle query: with no input the query never runs (skipToken).
const NO_INPUT: RequestSplitPreviewDTO = { expected_version: 1, kind: "PRIORITY" };

/** The preview of the whole input; waits for it (`null`). The page debounces the input (300 ms) before it passes it here. */
export function useSplitPreview(slug: string, body: RequestSplitPreviewDTO | null) {
    const options = splitQueries.preview(slug, body ?? NO_INPUT);
    return useQuery({ ...options, queryFn: body === null ? skipToken : options.queryFn });
}

/* ─── ACTION: the split (S11, FS12, ADR 0015) ───────────────────────────── */

export type SplitBody = Omit<RequestSplitDTO, "idempotency_key">;
/** The whole attempt: the draft and the body. A resend sends exactly this with the first key. */
export type SplitCommand = { slug: string; body: SplitBody };
export type SplitTarget = { slug: string };
export type SplitAttempt = CommandSlotAttempt<SplitCommand, string, SplitTarget>;
export type SplitSlot = CommandAttemptSlot<SplitCommand, string, SplitTarget>;

/**
 * The codes the write raises only after its replay lookup (api.md → Idempotency and resend: the lookup runs before every state
 * check). Only these unlock the page after a resend (L305); every other rejection keeps the outcome uncertain: a 429, a
 * 401/403/404, a 409 IDEMPOTENCY_CONFLICT, a 5xx, and the generic 400 and 422 VALIDATION_ERROR that the route validator also raises.
 */
export const SPLIT_POST_REPLAY_CODES = [
    "STALE_PURCHASE_ORDER_VERSION",
    PURCHASE_ORDER_ERROR_CODE.PO_ACTION_BLOCKED,
    "RECOMMENDATION_ALLOCATION_LOCKED",
    "STALE_RM_WORK_ORDER",
] as const;

export interface SplitOptions {
    /** The slot of the component that stays mounted. Without it, the hook keeps its own for the page that mounts it. */
    slot?: SplitSlot;
    /** The reads that stay mounted after the save. Their failed refresh shows the saved-but-stale notice. Default: the detail of the origin draft. */
    refreshQueryKeys?: readonly QueryKey[];
    onRefreshResult?: (fresh: boolean) => void;
}

/**
 * Pisah Draft through the outcome layer (DS-M07, ui.md U10). One `idempotency_key` per page open: the key is made at the first
 * send, an unchanged retry after a refusal and "Kirim Ulang" keep it, and a changed input after a refusal gets a new one.
 * A resend sends the first body, never the form that the user edited meanwhile.
 */
export function useActionSplitDraft(slug: string, options: SplitOptions = {}) {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const ownSlot = useCommandAttemptSlot<SplitCommand, string, SplitTarget>();
    const slot = options.slot ?? ownSlot;
    const readIdentity = useCallback(() => JSON.stringify([authScopeFromStore(store), slug]), [store, slug]);
    const ownsAttempt = useCallback((attempt: SplitAttempt) => attempt.target.slug === slug, [slug]);
    const outcome = useCommandOutcome<SplitCommand, ResponseSplitDTO, string, SplitTarget>({
        execute: (command, key, isCurrent) => splitService.splitDraft(command.slug, { ...command.body, idempotency_key: key }, isCurrent),
        readIdentity,
        ownerGuard: true,
        slot,
        target: { slug },
        ownsAttempt,
        postReplayCodes: SPLIT_POST_REPLAY_CODES,
        refreshQueryKeys: options.refreshQueryKeys ?? [purchasePoKeys.detail(slug)],
        // The PO list, detail, history, and approvals change, and so do the Recommendation unit history and blockers (BR16).
        onCommit: () => void invalidatePurchaseAndForecast(queryClient),
        onRefreshResult: options.onRefreshResult,
    });
    return { ...outcome, submit: (body: SplitBody) => outcome.submit({ slug, body }) };
}
