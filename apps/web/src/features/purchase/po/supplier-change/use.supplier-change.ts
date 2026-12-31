import { useCallback } from "react";
import { skipToken, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useStore } from "jotai";
import type {
    RequestSupplierChangeDTO,
    RequestSupplierChangePreviewDTO,
    ResponseSupplierChangeDTO,
} from "@erp/shared/purchase/po/supplier-change/supplier-change.schema";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { useCommandAttemptSlot, type CommandAttemptSlot, type CommandSlotAttempt } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { purchasePoKeys } from "../po.queries";
import { invalidatePurchaseAndForecast } from "../use.po";
import { useDraftActionPreview } from "../draft-action/use.draft-action-preview";
import { supplierChangeKeys, supplierChangeQueries } from "./supplier-change.queries";
import * as supplierChangeService from "./supplier-change.service";

/* ─── READ: the panel "Ubah Supplier" (ui.md U9) ────────────────────────── */

/** The picker of the panel. `enabled` false waits (no permission yet): no request goes out. */
export function useSupplierOptions(slug: string, lineSlugs: readonly string[] | undefined, enabled = true) {
    const options = supplierChangeQueries.supplierOptions(slug, lineSlugs);
    return useQuery({ ...options, queryFn: enabled ? options.queryFn : skipToken });
}

/** The preview of the whole input; waits for it (`null`). The shared preview settles the input for 300 ms and keeps the last answer only. */
export function useSupplierChangePreview(slug: string, input: RequestSupplierChangePreviewDTO | null) {
    return useDraftActionPreview({
        input,
        queryKey: (body: RequestSupplierChangePreviewDTO) => supplierChangeKeys.preview(slug, body),
        fetchPreview: (body: RequestSupplierChangePreviewDTO) => supplierChangeService.previewSupplierChange(slug, body),
    });
}

/* ─── ACTION: the supplier change (S11, FS12, ADR 0015) ─────────────────── */

export type SupplierChangeBody = Omit<RequestSupplierChangeDTO, "idempotency_key">;
/** The whole attempt: the draft and the body. A resend sends exactly this with the first key. */
export type SupplierChangeCommand = { slug: string; body: SupplierChangeBody };
export type SupplierChangeTarget = { slug: string };
export type SupplierChangeAttempt = CommandSlotAttempt<SupplierChangeCommand, string, SupplierChangeTarget>;
export type SupplierChangeSlot = CommandAttemptSlot<SupplierChangeCommand, string, SupplierChangeTarget>;

/**
 * The codes the write raises only after its replay lookup (api.md → Idempotency and resend: the lookup runs before every state
 * check). Only these unlock the panel after a resend (L305); every other rejection keeps the outcome uncertain: a 429, a
 * 401/403/404, a 409 IDEMPOTENCY_CONFLICT, a 5xx, and the generic 400 and 422 VALIDATION_ERROR that the route validator also raises.
 */
export const SUPPLIER_CHANGE_POST_REPLAY_CODES = [
    "STALE_PURCHASE_ORDER_VERSION",
    PURCHASE_ORDER_ERROR_CODE.PO_ACTION_BLOCKED,
    "RECOMMENDATION_ALLOCATION_LOCKED",
    "STALE_RM_WORK_ORDER",
] as const;

export interface SupplierChangeOptions {
    /** The slot of the component that stays mounted. Without it, the hook keeps its own for the panel that mounts it. */
    slot?: SupplierChangeSlot;
    /** The reads that stay mounted after the save. Their failed refresh shows the saved-but-stale notice. Default: the detail of the draft. */
    refreshQueryKeys?: readonly QueryKey[];
    onRefreshResult?: (fresh: boolean) => void;
}

/**
 * Ubah Supplier through the outcome layer (DS-M07, ui.md U14). One `idempotency_key` per panel open: the key is made at the
 * first send, an unchanged retry after a refusal and "Kirim Ulang" keep it, and a changed input after a refusal gets a new one.
 * A resend sends the first body, never the form that the user edited meanwhile.
 */
export function useActionSupplierChange(slug: string, options: SupplierChangeOptions = {}) {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const ownSlot = useCommandAttemptSlot<SupplierChangeCommand, string, SupplierChangeTarget>();
    const slot = options.slot ?? ownSlot;
    const readIdentity = useCallback(() => JSON.stringify([authScopeFromStore(store), slug]), [store, slug]);
    const ownsAttempt = useCallback((attempt: SupplierChangeAttempt) => attempt.target.slug === slug, [slug]);
    const outcome = useCommandOutcome<SupplierChangeCommand, ResponseSupplierChangeDTO, string, SupplierChangeTarget>({
        execute: (command, key, isCurrent) => supplierChangeService.changeSupplier(command.slug, { ...command.body, idempotency_key: key }, isCurrent),
        readIdentity,
        ownerGuard: true,
        slot,
        target: { slug },
        ownsAttempt,
        postReplayCodes: SUPPLIER_CHANGE_POST_REPLAY_CODES,
        refreshQueryKeys: options.refreshQueryKeys ?? [purchasePoKeys.detail(slug)],
        // The PO list, detail, history, and approvals change, and so do the Recommendation unit history and blockers (BR16).
        onCommit: () => void invalidatePurchaseAndForecast(queryClient),
        onRefreshResult: options.onRefreshResult,
    });
    return { ...outcome, submit: (body: SupplierChangeBody) => outcome.submit({ slug, body }) };
}
