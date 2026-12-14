import { useEffect, useRef } from "react";
import type { FieldErrors, FieldPath, UseFormReturn } from "react-hook-form";
import type { PurchaseOrderFormValues } from "./po.form.schema";

type Path = FieldPath<PurchaseOrderFormValues>;

/** Paths of the leaf errors, nested field-array paths included (`items.1.item_id`). A leaf error has a `type`; `root` is skipped. */
function errorPaths(errors: FieldErrors<PurchaseOrderFormValues>): Path[] {
    const paths: Path[] = [];
    const walk = (node: unknown, path: string) => {
        if (typeof node !== "object" || node === null) return;
        if ("type" in node && typeof node.type === "string") {
            if (path) paths.push(path as Path);
            return;
        }
        for (const [key, child] of Object.entries(node)) {
            if (key === "root" || key === "ref") continue;
            walk(child, path ? `${path}.${key}` : key);
        }
    };
    walk(errors, "");
    return paths;
}

/**
 * Error types that a `setError` call places in the PO editor: `server` (`handleApiFormError`, incomplete keys, the
 * discount rule), `validation` (a failed payload check) and `supplier-item-query` (the item list of a new supplier is
 * still loading). The schema cannot reproduce them, so a re-validation would clear them without any client rule
 * confirming that they are resolved. Add a new `setError` type of the PO editor here.
 */
const MANUAL_ERROR_TYPES = new Set(["server", "validation", "supplier-item-query"]);

/**
 * Re-validate the fields that show an error when a value changes.
 *
 * react-hook-form re-validates on change only after `handleSubmit` (`reValidateMode`). The wizard checks a step with
 * `form.trigger(...)`, which never sets `isSubmitted`, so an error from a failed "Lanjut" would stay after the value
 * becomes valid. `watch` also reports `setValue` (the master price fill), not only typing. A change can resolve an error
 * on another path (a duplicate RM on line 2 resolved by line 1), so every path whose error came from the schema is
 * re-validated. A manual error stays on a path the user did not change; on the changed path any error is re-validated,
 * because the user acted on that field. With no error shown nothing runs, so nothing appears before the first "Lanjut".
 * `trigger` sends no watch event, so there is no loop.
 */
export function useRevalidateFieldErrors(form: UseFormReturn<PurchaseOrderFormValues>): void {
    // The latest errors. `formState.errors` is a render snapshot, and react-hook-form replaces the object on a trigger,
    // so keep them from `subscribe`, which reports every errors update without a re-render.
    const latestErrors = useRef<FieldErrors<PurchaseOrderFormValues>>({});
    useEffect(() => {
        const unsubscribeErrors = form.subscribe({
            formState: { errors: true },
            callback: ({ errors }) => {
                if (errors) latestErrors.current = errors;
            },
        });
        const subscription = form.watch((_values, { name }) => {
            const shown = errorPaths(latestErrors.current).filter((path) => {
                const type = form.getFieldState(path).error?.type;
                return type !== undefined && (path === name || !MANUAL_ERROR_TYPES.has(type));
            });
            const changed = name && form.getFieldState(name).error?.type ? [name] : [];
            const paths = [...new Set([...shown, ...changed])];
            if (paths.length > 0) void form.trigger(paths);
        });
        return () => {
            subscription.unsubscribe();
            unsubscribeErrors();
        };
    }, [form]);
}
