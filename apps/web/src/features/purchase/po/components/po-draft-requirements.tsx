import { useDeferredValue } from "react";
import { ArrowRight, ChevronDown, CircleCheck, TriangleAlert } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { poBlockerOwnersText, submitBlockerCount } from "../po-blocker-text";
import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { incompleteKeyMessage } from "../po-incomplete";
import type { PurchaseOrderPanelRequest } from "./po-action-panels";
import { PoBlockerStrip, scrollToApproval, type PoBlockerMode } from "./po-blocker-strip";

type PoDraftRequirementsProps = {
    po: ResponsePurchaseOrderDTO; canEdit: boolean; canSubmit: boolean;
    /** Opens the side panel "Ubah Supplier" of a cause that asks for another supplier. Without it the action stays text. */
    onOpenPanel?: (request: PurchaseOrderPanelRequest) => void;
};

/**
 * What blocks a draft, and what holds a PO in approval (BR10, BR11). The detail read carries `blockers`: one strip row per
 * cause with its owners and its action. A DRAFT the user may edit links each field action to the editor; "Lihat persetujuan" scrolls to the section Persetujuan. A read without `blockers`
 * (an old server) falls back to the list of `completeness_missing`, each gap linking to the editor. UX only: the server
 * gate decides at submit.
 */
export function PoDraftRequirements({ po, canEdit, canSubmit, onOpenPanel }: PoDraftRequirementsProps) {
    if (po.status !== "DRAFT" && po.status !== "PENDING_APPROVAL") return null;
    const pending = po.status === "PENDING_APPROVAL";
    const approval = po.blockers?.find((row) => row.cause === "IN_APPROVAL");
    const waiting = pending && (!po.blockers?.length || (approval && po.blockers.length === 1));
    const ready = po.status === "DRAFT" && canSubmit && po.blockers?.length === 0;
    if (waiting || ready) {
        return (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-success/30 bg-success/5 px-4 py-3 text-[13px]">
                <CircleCheck className="size-5 self-start text-success" aria-hidden />
                <div className="min-w-0 flex-1 basis-48">
                    <p className="text-sm font-semibold">{waiting ? "PO menunggu persetujuan" : "Draf siap diajukan"}</p>
                    {waiting ? <p>Draf terkunci selama peninjauan.{approval && ` Pemilik: ${poBlockerOwnersText(approval.owners)}.`}</p>
                        : <p>Periksa kembali item dan tagihan supplier sebelum mengajukan PO.</p>}
                </div>
                {approval?.action === "VIEW_APPROVAL" && <Button variant="link" size="sm" onClick={scrollToApproval}>Lihat persetujuan</Button>}
            </div>
        );
    }
    if (po.blockers !== undefined) {
        if (po.status !== "DRAFT") return <PoBlockerStrip blockers={po.blockers} mode={{ kind: "detail", editSlug: null }} />;
        const onChangeSupplier = canEdit && onOpenPanel && (po.items ?? []).length > 0
            ? (opener: HTMLElement) => onOpenPanel({ kind: "move", slug: po.slug, opener })
            : undefined;
        return <PoDraftBlockers blockers={po.blockers} mode={{ kind: "detail", editSlug: canEdit ? po.slug : null, onChangeSupplier }} />;
    }
    const missing = [...new Set(po.completeness_missing ?? [])];
    if (po.status !== "DRAFT" || missing.length === 0) return null;
    return (
        <section aria-label="Yang perlu dilengkapi sebelum terbit" className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs">
            <p className="font-semibold text-warning">Yang perlu dilengkapi sebelum terbit</p>
            <ul className="flex flex-col gap-1">
                {missing.map((key) => (
                    <li key={key} className="flex flex-wrap items-center gap-2">
                        <span>{incompleteKeyMessage(key)}</span>
                        {canEdit && (
                            <Link to="/purchase/po/$slug" replace params={{ slug: po.slug }}
                                search={key === "payment_terms" ? { edit: "po-charges", focus: "SET_PAYMENT_TERMS" }
                                    : key === "expected_delivery_date" ? { edit: "po-charges", focus: "FILL_ETA" } : { edit: "top" }}
                                className="font-bold underline">Lengkapi</Link>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}

export function PoDraftBlockers({ blockers: latest, mode }: { blockers: ResponsePurchaseOrderDTO["blockers"]; mode: PoBlockerMode }) {
    // The alert follows the form one render later. When it leaves in the same commit as a picked date, Chrome 156 gives the
    // term rows (a container query) no size, and they disappear.
    const blockers = useDeferredValue(latest);
    if (!blockers?.length) return null;
    const count = submitBlockerCount(blockers);
    const strip = <PoBlockerStrip blockers={blockers} mode={mode} />;
    if (!count) return strip;
    const shipping = blockers.find((row) => row.action === "FILL_ETA");
    const terms = blockers.find((row) => row.action === "SET_PAYMENT_TERMS");
    const simple = (mode.kind === "editor" || mode.editSlug !== null) && shipping && terms && blockers.length === 2;
    return (
        <div id="po-requirements" tabIndex={-1} style={{ scrollMarginTop: "calc(var(--object-page-header-h, 10rem) + 1rem)" }}
            className="flex flex-wrap items-start gap-x-4 gap-y-2 rounded-md border border-warning/30 bg-warning/5 px-4 py-3 text-[13px]">
            <TriangleAlert className="mt-0.5 size-5 text-warning" aria-hidden />
            <div className="min-w-0 flex-1 basis-48 space-y-1">
                <p id="po-missing" className="text-sm font-semibold">{count} persyaratan belum terpenuhi</p>
                {simple ? <>
                    <p>Isi perkiraan pengiriman PO dan atur termin pembayaran sebelum mengajukan draf.</p>
                    <Collapsible>
                        <CollapsibleTrigger className="flex cursor-pointer items-center gap-1 text-xs font-medium text-primary hover:underline">
                            Rincian persyaratan <ChevronDown aria-hidden className="size-3" />
                        </CollapsibleTrigger>
                        <CollapsibleContent>{strip}</CollapsibleContent>
                    </Collapsible>
                </> : strip}
            </div>
            {simple && mode.kind === "editor" && <Button type="button" variant="ghost" className="ml-9 text-warning md:ml-0"
                onClick={() => mode.onFocus(shipping.action, undefined)}>Lengkapi <ArrowRight aria-hidden /></Button>}
            {simple && mode.kind === "detail" && mode.editSlug && <Link to="/purchase/po/$slug" replace params={{ slug: mode.editSlug }} search={{ edit: "po-charges", focus: shipping.action }}
                className="ml-9 flex min-h-9 items-center gap-1.5 self-center font-semibold text-warning hover:underline md:ml-0">
                Lengkapi Draf <ArrowRight className="size-4" aria-hidden />
            </Link>}
        </div>
    );
}
