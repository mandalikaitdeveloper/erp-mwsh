import { useCallback, useRef } from "react";
import { useIsFetching, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useStore } from "jotai";
import type {
    RequestPurchaseOrderWorkOrderReturnPreviewDTO,
    ResponsePurchaseOrderWorkOrderReturnDTO,
} from "@erp/shared/purchase/po/work-order-return/work-order-return.schema";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { useCommandAttemptSlot, type CommandAttemptSlot, type CommandSlotAttempt } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { markPurchaseOrderGone, purchasePoKeys } from "../po.queries";
import { invalidatePurchaseAndForecast } from "../use.po";
import { useDraftActionPreview } from "../draft-action/use.draft-action-preview";
import type { WorkOrderReturnBody } from "./work-order-return-form.schema";
import { workOrderReturnKeys } from "./work-order-return.queries";
import * as workOrderReturnService from "./work-order-return.service";

/* ─── READ: the impact in the dialog (BR10) ─────────────────────────────── */

/** The preview of the checked WOs; waits for them (`null`). The shared preview settles the input for 300 ms and keeps the last answer only. */
export function useWorkOrderReturnPreview(slug: string, input: RequestPurchaseOrderWorkOrderReturnPreviewDTO | null) {
    const preview = useDraftActionPreview({
        input,
        queryKey: (body: RequestPurchaseOrderWorkOrderReturnPreviewDTO) => workOrderReturnKeys.preview(slug, body),
        fetchPreview: (body: RequestPurchaseOrderWorkOrderReturnPreviewDTO) => workOrderReturnService.previewWorkOrderReturn(slug, body),
    });
    // The shared preview is loading only without data. A set that was read before has cached data while its refetch runs, so the
    // answer on screen can be old: the preview of the active input is loading until that refetch ends (DS-M07).
    const refetching = useIsFetching({ queryKey: input === null ? ["purchase.po.work-order-return", "idle"] : workOrderReturnKeys.preview(slug, input), exact: true }) > 0;
    return { ...preview, isLoading: preview.isLoading || refetching };
}

/* ─── ACTION: the return (S11, FS12, ui.md U16) ─────────────────────────── */

/** The whole attempt: the draft and the body. A resend sends exactly this with the first key. */
export type WorkOrderReturnCommand = { slug: string; body: WorkOrderReturnBody };
export type WorkOrderReturnTarget = { slug: string };
export type WorkOrderReturnAttempt = CommandSlotAttempt<WorkOrderReturnCommand, string, WorkOrderReturnTarget>;
export type WorkOrderReturnSlot = CommandAttemptSlot<WorkOrderReturnCommand, string, WorkOrderReturnTarget>;

/**
 * The codes the write raises only after its replay lookup (api.md → Idempotency and resend). Only these unlock the dialog after a
 * resend (L305); every other rejection keeps the outcome uncertain: a 429, a 401/403/404, a 409 IDEMPOTENCY_CONFLICT, a 5xx, and
 * the generic 400 VALIDATION_ERROR that the route validator also raises.
 */
export const WORK_ORDER_RETURN_POST_REPLAY_CODES = [
    "STALE_PURCHASE_ORDER_VERSION",
    PURCHASE_ORDER_ERROR_CODE.WORK_ORDER_RETURN_INVALID_STATUS,
    PURCHASE_ORDER_ERROR_CODE.PO_ACTION_BLOCKED,
] as const;

export interface WorkOrderReturnOptions {
    /** The slot of the component that stays mounted. Without it, the hook keeps its own for the dialog that mounts it. */
    slot?: WorkOrderReturnSlot;
    /** The reads that stay mounted after the save. Their failed refresh shows the saved-but-stale notice. Default: the detail of the draft. */
    refreshQueryKeys?: readonly QueryKey[];
    onRefreshResult?: (fresh: boolean) => void;
}

/**
 * Kembalikan WO ke PPIC through the outcome layer (DS-M07, ui.md U16). One `idempotency_key` per dialog open: the key is made at
 * the first send, an unchanged retry after a refusal and "Kirim Ulang" keep it, and a changed input after a refusal gets a new one.
 * A resend sends the first body, never the form that the user edited meanwhile. A deleted draft (AC14) is marked gone and its
 * detail is not read again.
 */
export function useActionWorkOrderReturn(slug: string, options: WorkOrderReturnOptions = {}) {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const ownSlot = useCommandAttemptSlot<WorkOrderReturnCommand, string, WorkOrderReturnTarget>();
    const slot = options.slot ?? ownSlot;
    const readIdentity = useCallback(() => JSON.stringify([authScopeFromStore(store), slug]), [store, slug]);
    const ownsAttempt = useCallback((attempt: WorkOrderReturnAttempt) => attempt.target.slug === slug, [slug]);
    // The answer says whether the draft is gone: the refresh and the invalidation read it, because the detail of a deleted draft answers 404.
    const deleted = useRef(false);
    const outcome = useCommandOutcome<WorkOrderReturnCommand, ResponsePurchaseOrderWorkOrderReturnDTO, string, WorkOrderReturnTarget>({
        execute: (command, key, isCurrent) =>
            workOrderReturnService.returnWorkOrders(command.slug, { ...command.body, idempotency_key: key }, isCurrent).then((response) => {
                deleted.current = response.po.deleted;
                return response;
            }),
        readIdentity,
        ownerGuard: true,
        slot,
        target: { slug },
        ownsAttempt,
        postReplayCodes: WORK_ORDER_RETURN_POST_REPLAY_CODES,
        refreshQueryKeys: () => (deleted.current ? [] : options.refreshQueryKeys ?? [purchasePoKeys.detail(slug)]),
        // The PO list, detail, history, and approvals change, and so do the Recommendation unit history and blockers (BR11, BR16).
        onCommit: () => {
            if (deleted.current) markPurchaseOrderGone(queryClient, slug);
            void invalidatePurchaseAndForecast(queryClient, deleted.current ? slug : undefined);
        },
        onRefreshResult: options.onRefreshResult,
    });
    return { ...outcome, submit: (body: WorkOrderReturnBody) => outcome.submit({ slug, body }) };
}
