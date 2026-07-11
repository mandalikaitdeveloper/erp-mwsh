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
    useRMTransferTableState,
    useRMTransferQuery,
    useActionRMTransfer,
} from "../use.rm-transfer";
import { buildRMTransferColumns } from "./table/columns";
import { CreateRMTransferDialog, EditRMTransferDialog } from "./rm-transfer-form";
import { RMTransferDetailDrawer } from "./rm-transfer-detail-drawer";
import type { ResponseRMTransferDTO, RMTransferStatus } from "../rm-transfer.schema";
import { EntityTabBar, TRANSFER_TABS } from "../../../_shared/entity-tab-bar";

const STATUS_OPTIONS: { value: RMTransferStatus | ""; label: string }[] = [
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
};

export function RMTransferList({ pageTitle, routeId, routePath }: Props) {
    usePageTitle(pageTitle);
    const table = useRMTransferTableState(routeId, routePath);
    const { data, meta, isLoading, isFetching } = useRMTransferQuery(table.queryParams);
    const { exportCsv } = useActionRMTransfer();
    const setError = useSetAtom(errorAtom);

    const [createOpen, setCreateOpen] = useState(false);
    const [detailTransfer, setDetailTransfer] = useState<ResponseRMTransferDTO | null>(null);
    const [editTransfer, setEditTransfer] = useState<ResponseRMTransferDTO | null>(null);

    const columns = useMemo(
        () =>
            buildRMTransferColumns({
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
            <EntityTabBar tabs={TRANSFER_TABS} activeKey="RM" className="mb-4" />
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
                                    status: (e.target.value as RMTransferStatus) || undefined,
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
                        <DataTable<ResponseRMTransferDTO, unknown>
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

            <CreateRMTransferDialog
                open={createOpen}
                onClose={() => setCreateOpen(false)}
            />

            {editTransfer && (
                <EditRMTransferDialog
                    open={!!editTransfer}
                    onClose={() => setEditTransfer(null)}
                    transfer={editTransfer}
                />
            )}

            <RMTransferDetailDrawer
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
