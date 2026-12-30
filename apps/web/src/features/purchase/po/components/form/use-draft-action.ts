import { useRef, useState } from "react";
import type { UseFormHandleSubmit, SubmitHandler } from "react-hook-form";
import type { PurchaseOrderFormValues } from "./po.form.schema";

/** Enter and both footer actions share a lock from validation through the final response. */
export function useDraftAction(
    submit: UseFormHandleSubmit<PurchaseOrderFormValues>,
    blocked: boolean,
    onBusyChange?: (busy: boolean) => void,
) {
    const locked = useRef(false);
    const [running, setRunning] = useState(false);

    const run = async (action: SubmitHandler<PurchaseOrderFormValues>) => {
        // Guard the gap before React commits the disabled controls.
        if (locked.current || blocked) return;
        locked.current = true;
        setRunning(true);
        onBusyChange?.(true);
        try {
            await submit(action)();
        } finally {
            locked.current = false;
            setRunning(false);
            onBusyChange?.(false);
        }
    };
    return { running, run };
}
