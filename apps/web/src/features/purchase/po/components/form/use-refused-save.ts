import { useCallback, useRef, type RefObject } from "react";
import type { FieldErrors } from "react-hook-form";
import { useSetAtom } from "jotai";
import { useFocusFirstError } from "@/hooks/use-focus-first-error";
import { errorAtom } from "@/shared/store";
import type { PurchaseOrderFormValues } from "./po.form.schema";

/** The first message in an error tree, nested field-array errors included. */
function firstMessage(node: unknown): string | null {
    if (typeof node !== "object" || node === null) return null;
    if ("message" in node && typeof node.message === "string" && node.message !== "") return node.message;
    for (const [key, child] of Object.entries(node)) {
        const message = key === "ref" ? null : firstMessage(child);
        if (message !== null) return message;
    }
    return null;
}

/**
 * The reply to a refused save (DS-O04): the first field with an error takes the focus. An error of the form check that no field
 * shows goes to the error toast. A server refusal has shown its own message already, so `focusRefusedField` adds no toast.
 */
export function useRefusedSave<T extends HTMLElement>(locked: boolean): {
    within: RefObject<T | null>;
    focusRefusedField: () => void;
    onInvalid: (errors: FieldErrors<PurchaseOrderFormValues>) => void;
} {
    const setError = useSetAtom(errorAtom);
    const hiddenMessage = useRef<string | null>(null);
    const [within, focusFirstError] = useFocusFirstError<T>(locked, true, () => {
        if (hiddenMessage.current !== null) setError({ message: hiddenMessage.current });
    });
    const focusRefusedField = useCallback(() => {
        hiddenMessage.current = null;
        focusFirstError();
    }, [focusFirstError]);
    const onInvalid = useCallback((errors: FieldErrors<PurchaseOrderFormValues>) => {
        hiddenMessage.current = firstMessage(errors) ?? "Periksa kembali isian PO";
        focusFirstError();
    }, [focusFirstError]);
    return { within, focusRefusedField, onInvalid };
}
