import { useState } from "react";
import { AlertTriangle, PackageSearch } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useRmCandidates } from "../use.rm-candidates";
import { RmSupplierCompareDialog } from "./rm-supplier-compare-dialog";

export function RmOrderCandidatesCard() {
    const { has } = usePermissions();
    const now = new Date();
    const { data, isLoading, isError, refetch } = useRmCandidates(now.getMonth() + 1, now.getFullYear());
    const candidates = data ?? [];
    const [selectedRm, setSelectedRm] = useState<{ slug: string; qty: number } | null>(null);

    if (!has(PERMISSIONS.purchase.poRead)) return null;

    return (
        <>
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="space-y-1 p-4 md:p-6">
                    <h2 className="text-sm font-bold text-foreground">RM Perlu Diorder Bulan Ini</h2>
                    <p className="text-xs text-muted-foreground">RM dengan Work Order disetujui periode berjalan.</p>
                </CardHeader>
                <CardContent className="border-t border-border p-4 md:p-6">
                    {isLoading ? (
                        <div className="flex flex-col gap-2">
                            <Skeleton className="h-10 w-full" />
                            <Skeleton className="h-10 w-full" />
                        </div>
                    ) : isError ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden />
                            <p className="text-sm font-semibold">Gagal memuat RM candidates</p>
                            <Button variant="outline" size="sm" onClick={() => refetch()}>
                                Coba lagi
                            </Button>
                        </div>
                    ) : candidates.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 py-6 text-center">
                            <PackageSearch className="h-8 w-8 text-muted-foreground" aria-hidden />
                            <p className="text-sm text-muted-foreground">Tidak ada RM yang perlu di-order bulan ini.</p>
                        </div>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {candidates.map((row) => (
                                <div
                                    key={row.rm_slug}
                                    className="flex items-center justify-between gap-3 rounded-md border border-border p-3"
                                >
                                    <div>
                                        <p className="text-sm font-semibold text-foreground">{row.rm_name}</p>
                                        <p className="text-xs text-muted-foreground">
                                            {row.rm_code ?? "-"} · {row.approved_qty} {row.uom ?? ""}
                                        </p>
                                    </div>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setSelectedRm({ slug: row.rm_slug, qty: row.approved_qty })}
                                    >
                                        Detail
                                    </Button>
                                </div>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>

            <RmSupplierCompareDialog
                rmSlug={selectedRm?.slug ?? null}
                defaultQty={selectedRm?.qty ?? 0}
                open={selectedRm !== null}
                onOpenChange={(open) => {
                    if (!open) setSelectedRm(null);
                }}
            />
        </>
    );
}