import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Can } from "@/components/auth/can";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NextStepCard } from "@/features/warehouse/components/next-step-card";
import { PERMISSIONS } from "@/shared/permissions";
import { useStockOpname, useStockOpnameQuery } from "../use.stock-opname";
import { STOCK_OPNAME_STATUS_LABELS, STOCK_OPNAME_STATUS_STYLES } from "../stock-opname.labels";
import { formatOpnameDate } from "../stock-opname.format";
import { formatYearMonthLabel } from "../stock-opname.schema";
import { StockOpnamePlanDialog } from "./plan-dialog";

const TAKE = 10;

interface WarehouseOpnameSectionProps {
    warehouse: ResponseWarehouseDTO;
    /** History page from the URL (`opname_page`); the route owns it (FD04). */
    opnamePage: number;
    onOpnamePageChange: (page: number) => void;
}

// F6: the active read and the history read show the same generic error and retry.
function OpnameLoadError({ onRetry }: { onRetry: () => void }) {
    return (
        <Alert variant="destructive" className="flex flex-col items-start gap-3">
            <AlertDescription>Data stock opname gagal dimuat. Periksa koneksi, lalu coba lagi.</AlertDescription>
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                Coba Lagi
            </Button>
        </Alert>
    );
}

// Tab Stock Opname of Detail Gudang (ui.md → Detail Gudang, tab Stock Opname): the active opname with its card, then the history.
export function WarehouseOpnameSection({ warehouse, opnamePage, onOpnamePageChange }: WarehouseOpnameSectionProps) {
    // STANDARD and QC_INCOMING take an opname (N8, AC63); the QC Warehouse counts GOOD only (BR49).
    if (warehouse.deleted_at) return null;
    return (
        <Can perm={PERMISSIONS.warehouse.opnameRead}>
            <OpnameSection key={warehouse.slug} warehouse={warehouse} opnamePage={opnamePage} onOpnamePageChange={onOpnamePageChange} />
        </Can>
    );
}

function OpnameSection({ warehouse, opnamePage, onOpnamePageChange }: WarehouseOpnameSectionProps) {
    const [planOpen, setPlanOpen] = useState(false);
    const active = useStockOpname({ warehouse: warehouse.slug, view: "active", take: 1 });
    const activeRow = active.opnames?.items[0];
    // The card needs every open step. The list row holds only the steps the actor can take, so the detail is read.
    const activeDetail = useStockOpname(undefined, activeRow?.slug);
    const history = useStockOpnameQuery({ warehouse: warehouse.slug, page: opnamePage, take: TAKE, sortBy: "scheduled_on", sortOrder: "desc" });
    const total = history.meta?.total ?? 0;
    const pageCount = Math.max(1, Math.ceil(total / TAKE));

    return (
        <div className="flex flex-col gap-5">
            {active.isError && <OpnameLoadError onRetry={() => void active.refetch()} />}
            {activeRow && (
                <section className="flex flex-col gap-3">
                    <h2 className="text-sm font-bold text-foreground">Opname aktif</h2>
                    <div className="flex flex-wrap items-center gap-2">
                        <Link className="font-bold text-primary hover:underline" to="/warehouse/stock-opname/$slug" params={{ slug: activeRow.slug }}>
                            {activeRow.document_number}
                        </Link>
                        <StatusPill className={STOCK_OPNAME_STATUS_STYLES[activeRow.status]}>
                            {STOCK_OPNAME_STATUS_LABELS[activeRow.status]}
                        </StatusPill>
                    </div>
                    {activeDetail.isError ? (
                        <OpnameLoadError onRetry={() => void activeDetail.refetch()} />
                    ) : (
                        <NextStepCard
                            steps={activeDetail.opname?.next_steps ?? []}
                            scheduledOn={formatOpnameDate(activeRow.scheduled_on)}
                        />
                    )}
                </section>
            )}

            <Card className="gap-0 rounded-md border-border py-0 shadow-none">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border p-4 md:p-6">
                    <h2 className="text-sm font-bold text-foreground">Riwayat Stock Opname</h2>
                    <Can perm={PERMISSIONS.warehouse.opnameWrite}>
                        <Button size="sm" onClick={() => setPlanOpen(true)}>
                            <Plus aria-hidden="true" /> Rencanakan Opname
                        </Button>
                        <StockOpnamePlanDialog
                            open={planOpen}
                            onOpenChange={setPlanOpen}
                            fixedWarehouse={{ slug: warehouse.slug, name: warehouse.name }}
                        />
                    </Can>
                </CardHeader>
                <CardContent className="space-y-4 p-4 md:p-6">
                    {history.isLoading ? (
                        <div aria-label="Memuat stock opname" className="space-y-2">
                            <Skeleton className="h-8 w-full" />
                            <Skeleton className="h-8 w-full" />
                        </div>
                    ) : history.isError ? (
                        <OpnameLoadError onRetry={() => void history.refetch()} />
                    ) : total === 0 ? (
                        <p className="text-xs text-muted-foreground">Belum ada stock opname di gudang ini.</p>
                    ) : (
                        <>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Nomor</TableHead>
                                        <TableHead>Status</TableHead>
                                        <TableHead>Jadwal</TableHead>
                                        <TableHead>Periode Stok</TableHead>
                                        <TableHead>PJ</TableHead>
                                        <TableHead>Diposting</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {history.data.map((row) => (
                                        <TableRow key={row.slug}>
                                            <TableCell>
                                                <Link className="font-bold text-primary hover:underline" to="/warehouse/stock-opname/$slug" params={{ slug: row.slug }}>
                                                    {row.document_number}
                                                </Link>
                                            </TableCell>
                                            <TableCell>
                                                <StatusPill className={STOCK_OPNAME_STATUS_STYLES[row.status]}>
                                                    {STOCK_OPNAME_STATUS_LABELS[row.status]}
                                                </StatusPill>
                                            </TableCell>
                                            <TableCell>{formatOpnameDate(row.scheduled_on)}</TableCell>
                                            <TableCell>{row.stock_period ? formatYearMonthLabel(row.stock_period) : "–"}</TableCell>
                                            <TableCell>{row.pic.name}</TableCell>
                                            <TableCell>{row.posted_at ? formatOpnameDate(row.posted_at) : "–"}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                            {total > TAKE && (
                                <div className="flex items-center justify-end gap-2 text-xs">
                                    <Button variant="outline" size="sm" disabled={opnamePage <= 1} onClick={() => onOpnamePageChange(opnamePage - 1)}>
                                        Sebelumnya
                                    </Button>
                                    <span>
                                        Halaman {opnamePage} dari {pageCount}
                                    </span>
                                    <Button variant="outline" size="sm" disabled={opnamePage >= pageCount} onClick={() => onOpnamePageChange(opnamePage + 1)}>
                                        Berikutnya
                                    </Button>
                                </div>
                            )}
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
