import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { incompleteKeyMessage } from "../po-incomplete";
import { Button } from "@/components/ui/button";
import { isFinancialIncompleteKey, wizardStepForIncompleteKey } from "./form/po-wizard-steps";

/**
 * What a draft still lacks before it can be published (BR21), from the server's `completeness_missing`.
 * Each gap links to the wizard step that owns it, when the viewer may edit the draft. A gap in charges, terms, or VAT opens
 * the financials sheet instead, because the wizard has no step for them. UX only: the server gate decides at submit.
 */
type PoDraftRequirementsProps = { po: ResponsePurchaseOrderDTO; canEdit: boolean; onOpenFinancials?: () => void };

export function PoDraftRequirements({ po, canEdit, onOpenFinancials }: PoDraftRequirementsProps) {
    const missing = [...new Set(po.completeness_missing ?? [])];
    if (po.status !== "DRAFT" || missing.length === 0) return null;
    return (
        <section aria-label="Yang perlu dilengkapi sebelum terbit" className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs">
            <p className="font-semibold text-warning">Yang perlu dilengkapi sebelum terbit</p>
            <ul className="flex flex-col gap-1">
                {missing.map((key) => (
                    <li key={key} className="flex flex-wrap items-center gap-2">
                        <span>{incompleteKeyMessage(key)}</span>
                        {canEdit && isFinancialIncompleteKey(key) && onOpenFinancials && (
                            <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs font-bold underline" onClick={onOpenFinancials}>Lengkapi</Button>
                        )}
                        {canEdit && !(isFinancialIncompleteKey(key) && onOpenFinancials) && (
                            <Link to="/purchase/po/$slug/edit" params={{ slug: po.slug }} search={{ step: wizardStepForIncompleteKey(key) }} className="font-bold underline">
                                Lengkapi
                            </Link>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}
