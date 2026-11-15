import { useCallback, useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import type { RequestPurchaseOrderGeneralReceiptDTO } from "@erp/shared/purchase/po/po.schema";
import { purchasePoKeys } from "../po.queries";
import * as receiptService from "./receipt.service";

const TITLE = "Penerimaan Barang Umum";

/**
 * One idempotency key per dialog open (FS10). A retry of the same payload keeps the key, a changed
 * payload gets a new key, and a success or a new open resets it. The key never leaves the body.
 */
function useOpenCycleKey(open: boolean) {
    const keyRef = useRef<string>(crypto.randomUUID());
    const lastPayloadRef = useRef<string | null>(null);
    const wasOpenRef = useRef(open);

    const renew = useCallback(() => {
        keyRef.current = crypto.randomUUID();
        lastPayloadRef.current = null;
    }, []);

    useEffect(() => {
        if (open && !wasOpenRef.current) renew();
        wasOpenRef.current = open;
    }, [open, renew]);

    const keyFor = useCallback((payload: unknown): string => {
        const serialized = JSON.stringify(payload);
        if (lastPayloadRef.current !== null && lastPayloadRef.current !== serialized) keyRef.current = crypto.randomUUID();
        lastPayloadRef.current = serialized;
        return keyRef.current;
    }, []);

    return { keyFor, renew };
}

export type ReceiveGeneralVariables = {
    poSlug: string;
    body: Omit<RequestPurchaseOrderGeneralReceiptDTO, "idempotency_key">;
};

export type ReverseGeneralVariables = {
    poSlug: string;
    receiptSlug: string;
    reason: string;
};

// A 409 means the PO changed or the receipt is reversed already: refresh the detail now.
function useRefreshOnConflict() {
    const queryClient = useQueryClient();
    return useCallback(
        (error: ApiClientError, poSlug: string) => {
            if (error.status === 409) void queryClient.invalidateQueries({ queryKey: purchasePoKeys.detail(poSlug) });
        },
        [queryClient],
    );
}

export function useActionPurchaseGeneralReceive(open: boolean) {
    const queryClient = useQueryClient();
    const setNotif = useSetAtom(notificationAtom);
    const cycle = useOpenCycleKey(open);
    const refreshOnConflict = useRefreshOnConflict();

    return useMutation<void, ApiClientError, ReceiveGeneralVariables>({
        mutationKey: [...purchasePoKeys.all, "general-receive"],
        mutationFn: ({ poSlug, body }) =>
            receiptService.receiveGeneral(poSlug, { ...body, idempotency_key: cycle.keyFor({ poSlug, body }) }),
        onSuccess: () => {
            cycle.renew();
            setNotif({ title: TITLE, message: "Penerimaan barang umum dicatat." });
            return queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" });
        },
        onError: (error, { poSlug }) => refreshOnConflict(error, poSlug),
    });
}

export function useActionPurchaseGeneralReverse(open: boolean) {
    const queryClient = useQueryClient();
    const setNotif = useSetAtom(notificationAtom);
    const cycle = useOpenCycleKey(open);
    const refreshOnConflict = useRefreshOnConflict();

    return useMutation<void, ApiClientError, ReverseGeneralVariables>({
        mutationKey: [...purchasePoKeys.all, "general-reverse"],
        mutationFn: ({ poSlug, receiptSlug, reason }) =>
            receiptService.reverseGeneral(poSlug, receiptSlug, {
                reason,
                idempotency_key: cycle.keyFor({ poSlug, receiptSlug, reason }),
            }),
        onSuccess: () => {
            cycle.renew();
            setNotif({ title: TITLE, message: "Penerimaan dibatalkan." });
            return queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" });
        },
        onError: (error, { poSlug }) => refreshOnConflict(error, poSlug),
    });
}
