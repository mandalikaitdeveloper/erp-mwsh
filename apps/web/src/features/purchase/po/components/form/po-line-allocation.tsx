import { useFormContext } from "react-hook-form";
import { SelectForm } from "@/components/ui/form/select";
import { formatQuantity } from "@/lib/utils";
import { RM_WORK_ORDER_PRIORITY_LABELS } from "@/features/purchase/po/po.labels";
import type { PurchaseOrderFormValues } from "./po.form.schema";

const PRIORITY_OPTIONS = [
    { value: "NON_PRIORITY", label: RM_WORK_ORDER_PRIORITY_LABELS.NON_PRIORITY },
    { value: "PRIORITY", label: RM_WORK_ORDER_PRIORITY_LABELS.PRIORITY },
];

/**
 * BR19, BR5: a line with a Work Order allocation shows its Priority as plain text (DS-O03); a manual line has the select.
 * A 409 PO_LINE_PRIORITY_LOCKED maps to this cell.
 */
export function PoLinePriority({ index, isWorkOrderLine }: { index: number; isWorkOrderLine: boolean }) {
    const { control, watch, formState } = useFormContext<PurchaseOrderFormValues>();
    const error = formState.errors.items?.[index]?.priority;
    const priority = watch(`items.${index}.priority`) ?? "NON_PRIORITY";
    if (!isWorkOrderLine) {
        return (
            <SelectForm
                name={`items.${index}.priority`}
                control={control}
                label={`Priority baris ${index + 1}`}
                options={PRIORITY_OPTIONS}
                error={error}
            />
        );
    }
    return (
        <div className="flex flex-col gap-1.5">
            <p className="text-[10px] font-extrabold uppercase text-muted-foreground">Priority</p>
            <p className="text-sm text-foreground">Priority baris {index + 1}: {RM_WORK_ORDER_PRIORITY_LABELS[priority]}</p>
            {error?.message && <p className="text-xs text-destructive">{error.message}</p>}
        </div>
    );
}

type PoLineAllocationNotesProps = {
    aboveAllocation: boolean;
    belowAllocation: boolean;
    hasQuantityError: boolean;
    orderedQty: number;
};

/** The quantity notes of a Work Order line. Both are hints, never errors (DS-M06, BR6, AC28). */
export function PoLineAllocationNotes({ aboveAllocation, belowAllocation, hasQuantityError, orderedQty }: PoLineAllocationNotesProps) {
    return (
        <>
            {/* DS-M06: one validation state per field. The quantity error wins; the warning shows only without it. */}
            {aboveAllocation && !hasQuantityError && (
                <p role="status" className="text-[11px] font-medium text-warning">Qty melebihi kebutuhan WO</p>
            )}
            {belowAllocation && (
                <p className="text-[11px] text-muted-foreground">Alokasi Work Order dipotong menjadi {formatQuantity(orderedQty)}. Sisa Work Order tetap terbuka.</p>
            )}
        </>
    );
}
