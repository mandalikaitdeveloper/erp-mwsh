import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import {
    getActiveCorrections,
    mergedRowsSnapshot,
    scopesOfSlice,
    type ActiveCorrections,
    type CorrectionFormPatch,
    type CorrectionFormScope,
    type CorrectionFormSlice,
} from "@/features/purchase/po/po-corrections";
import type { CorrectionRowsSnapshot } from "@erp/shared/purchase/approval/correction-outcome";
import type { UseFormSetValue } from "react-hook-form";
import type { z } from "zod";
import type { PurchaseOrderFormChargeSchema, PurchaseOrderFormPaymentTermSchema, PurchaseOrderFormValues } from "./po.form.schema";

/** Each form implements this with its own typed `setValue` (no string→Path casts). */
export type CorrectionPatchSetter = (entry: CorrectionFormPatch[number]) => void;

type PoCorrectionContextValue = {
    po: ResponsePurchaseOrderDTO;
    active: ActiveCorrections;
    slice: CorrectionFormSlice;
    scopes: CorrectionFormScope[];
    rows: CorrectionRowsSnapshot;
    onApply: CorrectionPatchSetter;
};

const PoCorrectionContext = createContext<PoCorrectionContextValue | null>(null);

/**
 * Exposes the active approver corrections to the panel and chips of one form. `slice` is the
 * part of the form this form owns; its keys decide where `Terapkan` is allowed.
 */
export function PoCorrectionProvider({ po, slice, onApply, children }: {
    po: ResponsePurchaseOrderDTO | null | undefined;
    slice: CorrectionFormSlice;
    onApply: CorrectionPatchSetter;
    children: ReactNode;
}) {
    const value = useMemo<PoCorrectionContextValue | null>(() => {
        const active = po ? getActiveCorrections(po) : null;
        if (!po || !active) return null;
        return { po, active, slice, scopes: scopesOfSlice(slice), rows: mergedRowsSnapshot(po, slice), onApply };
    }, [po, slice, onApply]);
    return <PoCorrectionContext.Provider value={value}>{children}</PoCorrectionContext.Provider>;
}

export const usePoCorrections = (): PoCorrectionContextValue | null => useContext(PoCorrectionContext);

const SET_OPTIONS = { shouldDirty: true, shouldValidate: true } as const;
const ITEM_PATH = /^items\.(\d+)\.(ordered_qty|unit_price|override_reason)$/;
const TERM_PATH = /^payment_terms\.(\d+)\.(percent_of_total|due_date)$/;
const CHARGE_PATH = /^charges\.(\d+)\.(fixed_amount|percent_value)$/;

/** Main editor: only item rows are edited there. */
export const itemPatchSetter = (setValue: UseFormSetValue<PurchaseOrderFormValues>): CorrectionPatchSetter => ({ path, value }) => {
    const match = ITEM_PATH.exec(path);
    if (!match) return;
    const index = Number(match[1]);
    if (match[2] === "ordered_qty") setValue(`items.${index}.ordered_qty`, value, SET_OPTIONS);
    else if (match[2] === "unit_price") setValue(`items.${index}.unit_price`, value, SET_OPTIONS);
    else setValue(`items.${index}.override_reason`, value, SET_OPTIONS);
};

type TermsForm = { payment_terms: Array<z.input<typeof PurchaseOrderFormPaymentTermSchema>> };
export const termPatchSetter = (setValue: UseFormSetValue<TermsForm>): CorrectionPatchSetter => ({ path, value }) => {
    const match = TERM_PATH.exec(path);
    if (!match) return;
    const index = Number(match[1]);
    if (match[2] === "percent_of_total") setValue(`payment_terms.${index}.percent_of_total`, value, SET_OPTIONS);
    else setValue(`payment_terms.${index}.due_date`, value, SET_OPTIONS);
};

type ChargesForm = { charges: Array<z.input<typeof PurchaseOrderFormChargeSchema>> };
export const chargePatchSetter = (setValue: UseFormSetValue<ChargesForm>): CorrectionPatchSetter => ({ path, value }) => {
    const match = CHARGE_PATH.exec(path);
    if (!match) return;
    const index = Number(match[1]);
    if (match[2] === "fixed_amount") setValue(`charges.${index}.fixed_amount`, value, SET_OPTIONS);
    else setValue(`charges.${index}.percent_value`, value, SET_OPTIONS);
};
