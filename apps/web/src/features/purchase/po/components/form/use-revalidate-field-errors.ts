import { useEffect, useRef } from "react";
import { useFormState, type FieldErrors, type FieldPath, type UseFormReturn } from "react-hook-form";
import type { PurchaseOrderFormValues } from "./po.form.schema";

type Path = FieldPath<PurchaseOrderFormValues>;

/** Paths of the leaf errors, nested field-array paths included (`items.1.rm_slug`). A leaf error has a `type`; `root` is skipped. */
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
 * Re-validate the fields that show an error when a value changes.
 *
 * react-hook-form re-validates on change only after `handleSubmit` (`reValidateMode`). The wizard checks a step with
 * `form.trigger(...)`, which never sets `isSubmitted`, so an error from a failed "Lanjut" would stay after the value
 * becomes valid. `watch` also reports `setValue` (the master price fill), not only typing. A change can resolve an error
 * on another path (a duplicate RM on line 2 resolved by line 1), so every path that shows an error is re-validated,
 * together with the changed path when it has one. With no error shown nothing runs, so nothing appears before the first
 * "Lanjut". `trigger` sends no watch event, so there is no loop.
 */
export function useRevalidateFieldErrors(form: UseFormReturn<PurchaseOrderFormValues>): void {
    const { errors } = useFormState({ control: form.control });
    const shownPaths = useRef<Path[]>([]);
    useEffect(() => {
        shownPaths.current = errorPaths(errors);
    }, [errors]);

    useEffect(() => {
        const subscription = form.watch((_values, { name }) => {
            if (shownPaths.current.length === 0 && !(name && form.getFieldState(name).error?.type)) return;
            // `getFieldState` reads the live errors: an error cleared since the last render is not validated again.
            const paths = [...new Set([...shownPaths.current, ...(name ? [name] : [])])].filter((path) => form.getFieldState(path).error?.type);
            if (paths.length > 0) void form.trigger(paths);
        });
        return () => subscription.unsubscribe();
    }, [form]);
}
