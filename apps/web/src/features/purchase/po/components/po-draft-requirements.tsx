import { ArrowRight, ChevronDown, CircleCheck, TriangleAlert } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { poBlockerOwnersText, submitBlockerCount } from "../po-blocker-text";
import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { incompleteKeyMessage } from "../po-incomplete";
import { PoBlockerStrip, scrollToApproval } from "./po-blocker-strip";

type PoDraftRequirementsProps = { po: ResponsePurchaseOrderDTO; canEdit: boolean; canSubmit: boolean };

/**
 * What blocks a draft, and what holds a PO in approval (BR10, BR11). The detail read carries `blockers`: one strip row per
 * cause with its owners and its action. A DRAFT the user may edit links each field action to the edit page; "Lihat persetujuan" scrolls to the section Persetujuan. A read without `blockers`
 * (an old server) falls back to the list of `completeness_missing`, each gap linking to the edit page. UX only: the server
 * gate decides at submit.
 */
export function PoDraftRequirements({ po, canEdit, canSubmit }: PoDraftRequirementsProps) {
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
        const blockers = po.blockers;
        const editable = canEdit && po.status === "DRAFT";
        const count = submitBlockerCount(blockers);
        const strip = <PoBlockerStrip blockers={blockers} mode={{ kind: "detail", editSlug: editable ? po.slug : null }} />;
        if (!count || po.status !== "DRAFT") return strip;
        const shipping = blockers.find((row) => row.action === "FILL_ETA");
        const terms = blockers.find((row) => row.action === "SET_PAYMENT_TERMS");
        const simple = editable && shipping && terms && blockers.length === 2;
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
                {simple && <Link to="/purchase/po/$slug/edit" params={{ slug: po.slug }} search={{ focus: shipping.action }}
                    className="ml-9 flex min-h-9 items-center gap-1.5 self-center font-semibold text-warning hover:underline md:ml-0">
                    Lengkapi Draf <ArrowRight className="size-4" aria-hidden />
                </Link>}
            </div>
        );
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
                            <Link to="/purchase/po/$slug/edit" params={{ slug: po.slug }} className="font-bold underline">Lengkapi</Link>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}
