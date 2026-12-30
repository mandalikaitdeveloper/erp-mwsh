import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { PurchaseOrderBlockerActionDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { BlockerStrip } from "@/components/ui/blocker-strip";
import { Button } from "@/components/ui/button";
import { PO_BLOCKER_ACTION_TEXT, poBlockerCauseText, poBlockerOwnersText } from "../po-blocker-text";
import { isFieldAction } from "../po-field-focus";

/**
 * How the action of a blocker acts. `detail`: a link to the edit page on the field, only with `editSlug` (a DRAFT the user may
 * edit). `editor`: a button that focuses the field on this page. No mode: plain text. `VIEW_APPROVAL` scrolls in both modes.
 */
export type PoBlockerMode =
    | { kind: "detail"; editSlug: string | null }
    | { kind: "editor"; onFocus: (action: PurchaseOrderBlockerActionDTO, line: string | undefined) => void };

interface PoBlockerStripProps {
    /** `blockers` of the PO detail; `undefined` until the read fills it. */
    blockers: ResponsePurchaseOrderDTO["blockers"];
    mode?: PoBlockerMode;
}

export function scrollToApproval() {
    const history = document.getElementById("po-approval");
    const target = history?.childElementCount ? history : document.getElementById("po-approval-progress");
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/** The link or button of an action, or `undefined` when the action stays plain text. */
function actionSlotOf(action: PurchaseOrderBlockerActionDTO, line: string | undefined, text: string, mode: PoBlockerMode | undefined): ReactNode | undefined {
    if (!mode) return undefined;
    if (action === "VIEW_APPROVAL") {
        return <Button type="button" variant="link" size="sm" className="h-auto p-0 align-baseline" onClick={scrollToApproval}>{text}</Button>;
    }
    // PU2 (ui.md → PO detail, AC7): on the detail, the action of an inactive supplier is the link to the Ganti Supplier page.
    if (action === "CHANGE_SUPPLIER") {
        if (mode.kind !== "detail" || mode.editSlug === null) return undefined;
        return (
            <Link to="/purchase/po/$slug/supplier" params={{ slug: mode.editSlug }} className="font-medium text-info underline underline-offset-2">
                {text}
            </Link>
        );
    }
    if (!isFieldAction(action)) return undefined;
    if (mode.kind === "editor") {
        return <Button type="button" variant="link" size="sm" className="h-auto p-0 align-baseline" onClick={() => mode.onFocus(action, line)}>{text}</Button>;
    }
    if (mode.editSlug === null) return undefined;
    return (
        <Link to="/purchase/po/$slug" replace params={{ slug: mode.editSlug }} search={{
            edit: action === "FILL_ETA" || action === "SET_PAYMENT_TERMS" ? "po-charges" : action === "UPDATE_RATE" ? "top" : "po-lines",
            focus: action, line,
        }} className="font-medium text-info underline underline-offset-2">
            {text}
        </Link>
    );
}

/**
 * The blockers of a PO on its detail and edit screen (BR10, BR11): every cause with its owners and its action. A cause of
 * lines names how many lines it holds. A PO with no blocker shows nothing.
 */
export function PoBlockerStrip({ blockers, mode }: PoBlockerStripProps) {
    return (
        <BlockerStrip
            items={(blockers ?? []).map((blocker, index) => {
                const text = PO_BLOCKER_ACTION_TEXT[blocker.action];
                return {
                    // A cause can repeat: one `RECOMMENDATION_IN_REVISION` row per unit in revision (api.md → Blocker).
                    key: `${blocker.cause}-${index}`,
                    lines: [poBlockerCauseText(blocker)],
                    details: blocker.item_slugs.length > 0 ? [`${blocker.item_slugs.length} baris`] : [],
                    owners: poBlockerOwnersText(blocker.owners),
                    action: text,
                    actionSlot: actionSlotOf(blocker.action, blocker.item_slugs[0], text, mode),
                };
            })}
        />
    );
}
