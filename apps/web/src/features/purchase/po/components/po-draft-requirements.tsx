import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { incompleteKeyMessage } from "../po-incomplete";
import { Button } from "@/components/ui/button";
import { PoBlockerStrip } from "./po-blocker-strip";

type PoDraftRequirementsProps = { po: ResponsePurchaseOrderDTO; canEdit: boolean };

const scrollToApproval = (): void => document.getElementById("po-approval")?.scrollIntoView({ behavior: "smooth", block: "start" });

/**
 * What blocks a draft, and what holds a PO in approval (BR10, BR11). The detail read carries `blockers`: one strip row per
 * cause with its owners and its action. "Lihat persetujuan" scrolls to the section Persetujuan. A read without `blockers`
 * (an old server) falls back to the list of `completeness_missing`, each gap linking to the edit page. UX only: the server
 * gate decides at submit.
 */
export function PoDraftRequirements({ po, canEdit }: PoDraftRequirementsProps) {
    if (po.status !== "DRAFT" && po.status !== "PENDING_APPROVAL") return null;
    if (po.blockers !== undefined) {
        return (
            <div className="flex flex-col items-start gap-2">
                <PoBlockerStrip blockers={po.blockers} />
                {po.blockers.some((blocker) => blocker.action === "VIEW_APPROVAL") && (
                    <Button type="button" variant="outline" size="sm" onClick={scrollToApproval}>Lihat persetujuan</Button>
                )}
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
