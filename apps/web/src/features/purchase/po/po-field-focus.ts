import type { PurchaseOrderBlockerActionDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderFormValues } from "./components/form/po.form.schema";

/** The blocker actions that name a field of the edit page. `CHANGE_SUPPLIER` has no field; `VIEW_APPROVAL` scrolls on the detail. */
const FIELD_ACTIONS: ReadonlySet<PurchaseOrderBlockerActionDTO> = new Set([
    "FILL_ETA", "SET_PAYMENT_TERMS", "UPDATE_RATE", "COMPLETE_LINES", "REPLACE_ITEM", "FILL_WO_QTY_NOTE",
]);

export const isFieldAction = (action: PurchaseOrderBlockerActionDTO): boolean => FIELD_ACTIONS.has(action);

type Terms = PurchaseOrderFormValues["payment_terms"];

const byId = (id: string): HTMLElement | null => document.getElementById(id);
const byLabel = (selector: string, label: string): HTMLElement | null => document.querySelector<HTMLElement>(`${selector}[aria-label="${label}"]`);
const addLineButton = (): HTMLElement | null => Array.from(document.querySelectorAll<HTMLElement>("button")).find((button) => button.textContent?.includes("Tambah Item")) ?? null;
/** The first empty percent or due date of the terms; the first percent when only the total is wrong; "Tambah Termin" without a term. */
function termTarget(terms: Terms): HTMLElement | null {
    for (const [index, term] of (terms ?? []).entries()) {
        if (term.percent_of_total.trim() === "") return byLabel("input", `Persentase termin ${index + 1}`);
        if (!term.due_date) return byLabel("button", `Jatuh tempo termin ${index + 1}`);
    }
    return byLabel("input", "Persentase termin 1") ?? addTermButton();
}
const addTermButton = (): HTMLElement | null => Array.from(document.querySelectorAll<HTMLElement>("button")).find((button) => button.textContent?.includes("Tambah Termin")) ?? null;

/**
 * The element of the edit page that a blocker action points at (live QA 2026-12-28). `lineSlugs` are the `item_slug` of the
 * form lines in order; `line` is the first slug of the blocker, `terms` the terms of the form. A line action without a known line points at "Tambah Item".
 */
export function findPoFieldTarget(action: PurchaseOrderBlockerActionDTO, line: string | undefined, lineSlugs: readonly (string | undefined)[], terms: Terms): HTMLElement | null {
    switch (action) {
        case "FILL_ETA": return byLabel("button", "Perkiraan Pengiriman");
        case "SET_PAYMENT_TERMS": return termTarget(terms);
        case "UPDATE_RATE": return byId("exchange_rate");
        case "COMPLETE_LINES": case "REPLACE_ITEM": case "FILL_WO_QTY_NOTE": {
            const index = line === undefined ? -1 : lineSlugs.indexOf(line);
            if (index < 0) return addLineButton();
            if (action === "REPLACE_ITEM") return byLabel("button", `Item baris ${index + 1}`);
            if (action === "FILL_WO_QTY_NOTE") return byId(`items.${index}.manual_reason`);
            const qty = byId(`items.${index}.ordered_qty`);
            return qty instanceof HTMLInputElement && qty.value.trim() !== "" ? byId(`items.${index}.unit_price`) ?? qty : qty;
        }
        default: return null;
    }
}

/** Scrolls the target into view and moves focus to it. Returns false when the field is not on the page. */
export function focusPoField(action: PurchaseOrderBlockerActionDTO, line: string | undefined, lineSlugs: readonly (string | undefined)[], terms: Terms): boolean {
    const target = findPoFieldTarget(action, line, lineSlugs, terms);
    if (target === null) return false;
    target.scrollIntoView?.({ behavior: "smooth", block: "center" });
    target.focus({ preventScroll: true });
    return true;
}
