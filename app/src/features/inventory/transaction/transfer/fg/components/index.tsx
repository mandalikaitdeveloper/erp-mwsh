import { useState, useMemo } from "react";
import { Plus, Search, Download, RefreshCw } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import {
    useFGTransferTableState,
    useFGTransferQuery,
    useActionFGTransfer,
} from "../use.fg-transfer";
import { buildFGTransferColumns } from "./table/columns";
import { CreateFGTransferDialog, EditFGTransferDialog } from "./fg-transfer-form";
import { FGTransferDetailDrawer } from "./fg-transfer-detail-drawer";
import type { ResponseFGTransferDTO, TransferDestKind, FGTransferStatus } from "../fg-transfer.schema";
import { EntityTabBar, TRANSFER_TABS } from "../../../_shared/entity-tab-bar";

const STATUS_OPTIONS: { value: FGTransferStatus | ""; label: string }[] = [
    { value: "", label: "Semua Status" },
    { value: "PENDING", label: "Menunggu" },
    { value: "APPROVED", label: "Disetujui" },
    { value: "SHIPMENT", label: "Dikirim" },
    { value: "RECEIVED", label: "Diterima" },
    { value: "FULFILLMENT", label: "Pemenuhan" },
    { value: "COMPLETED", label: "Selesai" },
    { value: "PARTIAL", label: "Sebagian" },
    { value: "MISSING", label: "Kurang" },
    { value: "REJECTED", label: "Ditolak" },
    { value: "CANCELLED", label: "Dibatalkan" },
];

type Props = {
    pageTitle: string;
    routeId: string;
    routePath: string;
    fixedDestKind?: TransferDestKind;
};

export function FGTransferList({ pageTitle, routeId, routePath, fixedDestKind }: Props) {
    usePageTitle(pageTitle);
    const table = useFGTransferTableState(routeId, routePath, fixedDestKind);
    const { data, meta, isLoading, isFetching } = useFGTransferQuery(table.queryParams);
    const { exportCsv } = useActionFGTransfer();
    const setError = useSetAtom(errorAtom);

    const [createOpen, setCreateOpen] = useState(false);
    const [detailTransfer, setDetailTransfer] = useState<ResponseFGTransferDTO | null>(null);
    const [editTransfer, setEditTransfer] = useState<ResponseFGTransferDTO | null>(null);

    const columns = useMemo(
        () =>
            buildFGTransferColumns({
                onView: setDetailTransfer,
                onEdit: setEditTransfer,
                onApprove: setDetailTransfer,
                onCancel: setDetailTransfer,
            }),
        [],
    );

    const handleExport = () => {
        exportCsv.mutate(table.queryParams, {
            onError: (err) => setError({ message: err.message || "Gagal export" }),
        });
    };

    const total = meta?.len ?? 0;
    const page = table.queryParams.page ?? 1;
    const pageSize = table.queryParams.take ?? 25;

    return (
        <>
            {fixedDestKind !== "OUTLET" && (
                <EntityTabBar tabs={TRANSFER_TABS} activeKey="FG" className="mb-4" />
            )}
            <Card className="rounded-md border border-border">
                <CardHeader className="flex flex-row items-center justify-between gap-3 px-4 py-3">
                    <div>
                        <h2 className="text-sm font-extrabold uppercase">{pageTitle}</h2>
                        <p className="text-xs text-muted-foreground">
                            {total.toLocaleString("id-ID")} transfer ditemukan
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => table.resetFilters()}
                            title="Reset filter"
                        >
                            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1 text-xs"
                            onClick={handleExport}
                            disabled={exportCsv.isPending}
                        >
                            <Download className="h-3 w-3" />
                            Export
                        </Button>
                        <Button
                            size="sm"
                            className="h-7 gap-1 bg-primary text-primary-foreground text-xs"
                            onClick={() => setCreateOpen(true)}
                        >
                            <Plus className="h-3 w-3" />
                            Transfer Baru
                        </Button>
                    </div>
                </CardHeader>

                <CardContent className="px-4 pb-4 pt-0">
                    {/* Filters */}
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                        <InputGroup className="h-7 w-56">
                            <InputGroupAddon>
                                <Search className="h-3.5 w-3.5 text-muted-foreground" />
                            </InputGroupAddon>
                            <InputGroupInput
                                placeholder="Cari no. dokumen..."
                                value={table.search}
                                onChange={(e) => table.setSearch(e.target.value)}
                                className="h-7 text-xs"
                            />
                        </InputGroup>
                        <select
                            className="h-7 rounded border border-border bg-background px-2 text-xs text-foreground"
                            value={table.currentStatus ?? ""}
                            onChange={(e) =>
                                table.patch({
                                    status: (e.target.value as FGTransferStatus) || undefined,
                                    page: 1,
                                })
                            }
                        >
                            {STATUS_OPTIONS.map((o) => (
                                <option key={o.value} value={o.value}>
                                    {o.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    {isLoading ? (
                        <TableSkeleton />
                    ) : (
                        <DataTable<ResponseFGTransferDTO, unknown>
                            columns={columns}
                            data={data}
                            page={page}
                            pageSize={pageSize}
                            total={total}
                            onPageChange={(p) => table.setPage(p)}
                            onPageSizeChange={(size) => table.patch({ take: size, page: 1 })}
                        />
                    )}
                </CardContent>
            </Card>

            {/* Create dialog */}
            <CreateFGTransferDialog
                open={createOpen}
                onClose={() => setCreateOpen(false)}
                fixedDestKind={fixedDestKind}
            />

            {/* Edit dialog */}
            {editTransfer && (
                <EditFGTransferDialog
                    open={!!editTransfer}
                    onClose={() => setEditTransfer(null)}
                    transfer={editTransfer}
                />
            )}

            {/* Detail drawer */}
            <FGTransferDetailDrawer
                transfer={detailTransfer}
                onClose={() => setDetailTransfer(null)}
                onEdit={() => {
                    if (detailTransfer) {
                        setEditTransfer(detailTransfer);
                        setDetailTransfer(null);
                    }
                }}
            />
        </>
    );
}
