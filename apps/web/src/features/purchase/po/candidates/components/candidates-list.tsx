import { useState, type ReactNode } from "react";
import { AlertTriangle, PackageSearch } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import type { PermissionKey } from "@/shared/permissions";
import type { ResponsePurchaseRmCandidateDTO } from "@erp/shared/purchase/po/candidates.schema";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/bucket.schema";
import { RmSupplierCompareDialog } from "./rm-supplier-compare-dialog";
import type { PurchaseOrderCategory } from "../../po-permissions";

export type RmCandidateRow = ResponsePurchaseRmCandidateDTO &
    Partial<Pick<ResponsePurchaseRmCandidateBucketDTO, "supplier_slug" | "supplier_name" | "source">>;

export type RmCandidatesListProps = {
    scope?: PurchaseOrderCategory;
    title: string;
    subtitle: string;
    data: RmCandidateRow[] | undefined;
    isLoading: boolean;
    isError: boolean;
    refetch: () => void;
    readPerm: PermissionKey;
    createPerm: PermissionKey;
    detailPerm?: PermissionKey;
    /** Right-aligned control rendered next to the title, e.g. a period filter. */
    headerAction?: ReactNode;
};

export function RmCandidatesList({
    scope = "LOCAL",
    title,
    subtitle,
    data,
    isLoading,
    isError,
    refetch,
    readPerm,
    createPerm,
    detailPerm,
    headerAction,
}: RmCandidatesListProps) {
    const { has } = usePermissions();
    const candidates = data ?? [];
    const [selectedRm, setSelectedRm] = useState<{ slug: string; qty: number } | null>(null);

    if (!has(readPerm)) return null;

    return (
        <>
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:p-6">
                    <div className="space-y-1">
                        <h2 className="text-sm font-bold text-foreground">{title}</h2>
                        <p className="text-xs text-muted-foreground">{subtitle}</p>
                    </div>
                    {headerAction}
                </CardHeader>
                <CardContent className="border-t border-border p-4 md:p-6">
                    {isLoading ? (
                        <div className="flex flex-col gap-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
                    ) : isError ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden />
                            <p className="text-sm font-semibold">Gagal memuat RM candidates</p>
                            <Button variant="outline" size="sm" onClick={() => refetch()}>Coba lagi</Button>
                        </div>
                    ) : candidates.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <PackageSearch className="h-8 w-8 text-muted-foreground" aria-hidden />
                            <p className="text-sm text-muted-foreground">Tidak ada RM yang perlu di-order bulan ini.</p>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {candidates.map((row) => (
                                <div key={row.rm_slug} className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
                                    <div>
                                        <p className="text-sm font-semibold text-foreground">{row.rm_name}</p>
                                        <p className="text-xs text-muted-foreground">{row.rm_code ?? "-"} · {row.approved_qty} {row.uom ?? ""}</p>
                                        {row.supplier_name != null && <p className="text-[10px] text-muted-foreground">{row.supplier_name} · {row.source ?? "-"}</p>}
                                    </div>
                                    {(detailPerm === undefined || has(detailPerm)) && (
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            aria-label={`Detail ${row.rm_name}`}
                                            onClick={() => setSelectedRm({ slug: row.rm_slug, qty: row.approved_qty })}
                                        >
                                            Detail
                                        </Button>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>
            <RmSupplierCompareDialog
                scope={scope}
                rmSlug={selectedRm?.slug ?? null}
                defaultQty={selectedRm?.qty ?? 0}
                createPerm={createPerm}
                open={selectedRm !== null}
                onOpenChange={(open) => { if (!open) setSelectedRm(null); }}
            />
        </>
    );
}
