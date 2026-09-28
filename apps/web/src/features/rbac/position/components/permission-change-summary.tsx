import { missingPurchaseCapabilityPermissions } from "@erp/shared/rbac/purchase-capabilities";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";

export function PermissionChangeSummary({ added, removed, selected, onNavigate }: {
    added: readonly string[];
    removed: readonly string[];
    selected: ReadonlySet<string>;
    onNavigate?: (scope: string) => void;
}) {
    const warnings = (Object.keys({ FRAGRANCE: true, IMPORT: true, LOCAL: true }) as PurchaseOrderCategoryDTO[]).flatMap((category) => {
        const missingRead = missingPurchaseCapabilityPermissions(category, "read", [...selected]).length > 0;
        const missingDraft = missingPurchaseCapabilityPermissions(category, "draft", [...selected]).length > 0;
        return missingRead || missingDraft ? [`${category}: ${missingRead ? "read" : ""}${missingRead && missingDraft ? ", " : ""}${missingDraft ? "draft" : ""}`] : [];
    });
    return <aside aria-label="Ringkasan perubahan" className="rounded-md border border-border bg-muted/20 p-3 text-xs">
        <p className="font-bold">Perubahan permission</p>
        <p className="text-muted-foreground">+{added.length} ditambahkan · −{removed.length} dicabut</p>
        {warnings.length > 0 && <p className="mt-2 text-warning">Bundle Purchase belum lengkap: {warnings.join("; ")}.</p>}
        {onNavigate && warnings.length > 0 && <button type="button" className="mt-1 text-primary underline" onClick={() => onNavigate("purchase")}>Buka scope Purchase</button>}
    </aside>;
}
