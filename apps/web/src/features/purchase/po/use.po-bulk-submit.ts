import { useCallback, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import type { RequestPurchaseOrderBulkSubmitDTO, ResponsePurchaseOrderBulkSubmitDTO } from "@erp/shared/purchase/po/po-draft.schema";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome, type CommandOutcomeResult } from "@/hooks/use-command-outcome";
import { ApiClientError, apiErrorCode, type ApiOutcomeUnknownError } from "@/lib/api";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import * as poService from "./po.service";
import { invalidatePurchaseAndForecast, useDecisionIdempotencyKey } from "./use.po";

/** The whole attempt: the selection and the policy revision are captured once at the confirmation. A resend sends exactly this. */
export type PoBulkSubmitCommand = { body: Omit<RequestPurchaseOrderBulkSubmitDTO, "idempotency_key"> };
type PoBulkSubmitTarget = Record<string, never>;

/**
 * "Ajukan Persetujuan" for the selected drafts through the outcome layer (BR12, FS12, DS-M07), owned by the dialog: the
 * attempt lives as long as the dialog does. A lost answer is the `uncertain` state: `resend` ("Kirim Ulang") sends the same key
 * and payload, so the server replays one result. The identity guard goes to the service, so an account switch while the request
 * runs drops the answer. A result with failed drafts is still a confirmed answer: `response` lists each draft with its outcome.
 */
export function useActionPoBulkSubmit() {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const slot = useCommandAttemptSlot<PoBulkSubmitCommand, string, PoBulkSubmitTarget>();
    const readIdentity = useCallback(() => authScopeFromStore(store), [store]);
    const [response, setResponse] = useState<ResponsePurchaseOrderBulkSubmitDTO | null>(null);
    const outcome = useCommandOutcome<PoBulkSubmitCommand, ResponsePurchaseOrderBulkSubmitDTO, string, PoBulkSubmitTarget>({
        execute: (command, key, isCurrent) => poService.bulkSubmit({ ...command.body, idempotency_key: key }, isCurrent),
        readIdentity,
        slot,
        target: {},
        // A resend of the same body never meets IDEMPOTENCY_CONFLICT, and no other request-level code proves that the first send
        // did not commit: every refusal of a resend keeps the attempt uncertain.
        postReplayCodes: [],
        refreshQueryKeys: [],
        onCommit: () => { void invalidatePurchaseAndForecast(queryClient); },
    });
    const { submit: submitOutcome, resend: resendOutcome } = outcome;
    const remember = useCallback((result: CommandOutcomeResult<ResponsePurchaseOrderBulkSubmitDTO>) => {
        if (result.sent) setResponse(result.response);
        return result;
    }, []);
    const submit = useCallback((command: PoBulkSubmitCommand) => submitOutcome(command).then(remember), [submitOutcome, remember]);
    const resend = useCallback(() => resendOutcome().then(remember), [resendOutcome, remember]);
    return { ...outcome, submit, resend, response };
}

/**
 * Plain mutation form of the bulk submit. One idempotency key per dialog open (FS10). It has no uncertain state: the dialog
 * uses `useActionPoBulkSubmit`. The error type names both errors, because the service opts into `throwOnUnknownOutcome`.
 *
 * @deprecated Use `useActionPoBulkSubmit`; remove this hook with its tests when the bulk dialog (fe-list T36) lands.
 */
export function useActionBulkSubmitPurchaseOrders(open: boolean) {
    const queryClient = useQueryClient();
    const { keyFor, reset } = useDecisionIdempotencyKey(open);

    return useMutation<ResponsePurchaseOrderBulkSubmitDTO, ApiClientError | ApiOutcomeUnknownError, Omit<RequestPurchaseOrderBulkSubmitDTO, "idempotency_key">>({
        mutationFn: (body) => poService.bulkSubmit({ ...body, idempotency_key: keyFor(JSON.stringify(body)) }),
        onSuccess: () => {
            reset();
            void invalidatePurchaseAndForecast(queryClient);
        },
        onError: (error) => {
            // The server stored this key for another body; the next run must be a new request.
            if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === PURCHASE_ORDER_ERROR_CODE.IDEMPOTENCY_CONFLICT) reset();
        },
    });
}
