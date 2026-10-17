import { missingPurchaseCapabilityPermissions, purchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { AlertTriangle, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export function PermissionChangeSummary({ added, removed, selected, onNavigate }: {
    added: readonly string[];
    removed: readonly string[];
    selected: ReadonlySet<string>;
    onNavigate?: (scope: string) => void;
}) {
    // Read is a single key, so only the draft bundle can be "incomplete" — and
    // only for categories the position actually reads.
    const warnings = (Object.keys({ FRAGRANCE: true, IMPORT: true, LOCAL: true }) as PurchaseOrderCategoryDTO[]).flatMap((category) => {
        const [readKey] = purchaseCapabilityPermissions(category, "read");
        if (readKey === undefined || !selected.has(readKey)) return [];
        const missingDraft = missingPurchaseCapabilityPermissions(category, "draft", [...selected]).length > 0;
        return missingDraft ? [`${category}: draft`] : [];
    });
    return (
        <aside aria-label="Ringkasan perubahan" className="space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-foreground">{added.length || removed.length ? "Perubahan belum disimpan" : "Belum ada perubahan"}</p>
                <div className="flex items-center gap-2 tabular-nums">
                    <span className="rounded-md border border-success/25 bg-success/10 px-2 py-1 text-success">+{added.length} ditambahkan</span>
                    <span className="rounded-md border border-destructive/25 bg-destructive/10 px-2 py-1 text-destructive">−{removed.length} dicabut</span>
                </div>
            </div>
            {warnings.length > 0 && <div className="flex flex-wrap items-center gap-2 rounded-md border border-warning/25 bg-warning/10 px-3 py-2">
                <AlertTriangle className="size-3.5 shrink-0 text-warning" />
                <Collapsible className="min-w-0 flex-1 text-warning">
                    <CollapsibleTrigger asChild>
                        <Button type="button" variant="ghost" size="sm" className="group h-auto gap-1 px-0 py-0 text-xs font-medium text-warning hover:bg-transparent hover:text-warning">
                            Izin Purchase belum lengkap
                            <ChevronDown className="size-3.5 transition-transform group-data-[state=open]:rotate-180" />
                        </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                        <p className="mt-1 text-[11px]">Hak pembuatan draft belum lengkap untuk: {warnings.join("; ")}.</p>
                    </CollapsibleContent>
                </Collapsible>
                {onNavigate && <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs text-primary" onClick={() => onNavigate("purchase")}>Periksa izin Purchase</Button>}
            </div>}
        </aside>
    );
}
