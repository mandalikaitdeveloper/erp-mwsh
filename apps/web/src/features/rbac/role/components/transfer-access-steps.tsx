import { ArrowRight } from "lucide-react";
import type { ResponsePermissionItemDTO } from "@erp/shared/rbac/permission/permission.schema";
import { WAREHOUSE_ACCESS_REQUIRED_KEYS, warehouseAccessChoiceOf } from "@erp/shared/rbac/warehouse-access";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";

type Props = {
    selected: ReadonlySet<string>;
    catalog: readonly ResponsePermissionItemDTO[];
    onOpenWarehouseAccess: () => void;
};

export function TransferAccessSteps({ selected, catalog, onOpenWarehouseAccess }: Props) {
    const choice = warehouseAccessChoiceOf(selected);
    const catalogByKey = new Map(catalog.map((item) => [item.key, item]));
    const transferKeys = WAREHOUSE_ACCESS_REQUIRED_KEYS.filter((key) => selected.has(key));
    const accessLabel = choice.scope === "all"
        ? "Semua gudang"
        : choice.scope === "specific"
            ? `Gudang tertentu: ${choice.slugs.map((slug) => catalogByKey.get(`warehouse:read:${slug}`)?.description.replace(/^Lihat gudang /i, "") ?? slug).join(", ")}`
            : "Belum diatur";

    return (
        <section aria-label="Langkah pemberian akses" className="mb-4 flex flex-col gap-3 rounded-md border border-border bg-card p-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-foreground">Langkah 1 Akses Gudang:</span>
                <span className="text-muted-foreground">{accessLabel}</span>
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={onOpenWarehouseAccess}>Buka Akses Gudang</Button>
                <ArrowRight aria-hidden="true" className="size-3.5 text-muted-foreground" />
                <span className="font-semibold text-foreground">Langkah 2 Aksi transfer</span>
            </div>
            {choice.scope === "none" && (transferKeys.length === 0 ? (
                <Alert variant="default" className="border-warning/25 bg-warning/10 text-warning *:data-[slot=alert-description]:text-warning">
                    <AlertDescription>Akses Gudang belum diatur. Aksi transfer hanya berlaku di gudang yang ada di Akses Gudang. Pilih Akses Gudang lebih dulu.</AlertDescription>
                </Alert>
            ) : (
                <Alert variant="destructive">
                    <AlertDescription>Aksi transfer berikut belum berlaku karena Jabatan ini belum punya Akses Gudang: {transferKeys.map((key) => catalogByKey.get(key)?.description ?? key).join(", ")}. Pilih Akses Gudang lebih dulu.</AlertDescription>
                </Alert>
            ))}
        </section>
    );
}
