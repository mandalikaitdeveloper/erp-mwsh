import type { DeepPartial } from "react-hook-form";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { completeNumericText, type PurchaseOrderFormValues } from "./components/form/po.form.schema";

type Blockers = ResponsePurchaseOrderDTO["blockers"];
type Blocker = NonNullable<Blockers>[number];
type LiveValues = DeepPartial<Pick<PurchaseOrderFormValues, "expected_delivery_date" | "payment_terms" | "currency" | "exchange_rate" | "items">>;

const MAX_EXCHANGE_RATE = 1_000_000;
/** The number of a text that the save accepts, else NaN: a text such as "1e309" must not answer a blocker. */
const toNumber = (value: string | undefined): number => {
    const text = (value ?? "").trim();
    return completeNumericText.test(text) && Number.isFinite(Number(text)) ? Number(text) : Number.NaN;
};
const positive = (value: string | undefined): boolean => toNumber(value) > 0;
const hasText = (value: string | null | undefined): boolean => (value ?? "").trim() !== "";

/** The rest of a blocker that the values do not answer yet, or null when they answer it. The rules mirror `findMissingFields` of the API. */
function openPart(blocker: Blocker, values: LiveValues): Blocker | null {
    const items = values.items ?? [];
    switch (blocker.cause) {
        case "ETA_MISSING": return hasText(values.expected_delivery_date) ? null : blocker;
        case "PAYMENT_TERMS_INVALID": {
            const terms = values.payment_terms ?? [];
            const totalBps = terms.reduce((sum, term) => sum + Math.round(toNumber(term?.percent_of_total) * 100), 0);
            return totalBps === 10_000 && terms.every((term) => hasText(term?.due_date)) ? null : blocker;
        }
        case "LINES_INCOMPLETE":
            return items.length > 0 && items.every((item) => positive(item?.ordered_qty) && positive(item?.unit_price)) ? null : blocker;
        case "EXCHANGE_RATE_INVALID":
            return values.currency === "IDR" || (positive(values.exchange_rate) && toNumber(values.exchange_rate) <= MAX_EXCHANGE_RATE) ? null : blocker;
        case "WO_QTY_NOTE_MISSING": {
            const open = blocker.item_slugs.filter((slug) => items.some((item) => item?.item_slug === slug && !hasText(item.manual_reason)));
            return open.length > 0 ? { ...blocker, item_slugs: open } : null;
        }
        default: return blocker;
    }
}

/**
 * The server blockers that the values on the page still leave open, so a filled requirement leaves the alert before the save.
 * A blocker that the saved values already met stays: the server saw a cause that the form cannot see. UX only: the server
 * gate decides at submit (BR10).
 */
export function liveBlockers(blockers: Blockers, values: LiveValues, saved: LiveValues): Blockers {
    return blockers?.flatMap((blocker) => {
        const open = openPart(blocker, saved) === null ? blocker : openPart(blocker, values);
        return open === null ? [] : [open];
    });
}
