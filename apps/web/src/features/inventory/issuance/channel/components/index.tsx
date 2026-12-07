import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { TableLoadError } from "@/components/table-load-error";
import {
    useIssuanceChannelQuery,
    useIssuanceChannelTableState,
    useActionIssuanceChannel,
} from "../use.channel";
import { ChannelColumns } from "./table/columns";
import { ChannelFormDialog } from "./channel-form-dialog";
import type { ResponseIssuanceChannelDTO } from "@erp/shared/inventory/issuance/channel/channel.schema";

export function ChannelManager() {
    usePageTitle("Channel Pengeluaran FG");
    const table = useIssuanceChannelTableState();
    const [formOpen, setFormOpen] = useState(false);
    const [editChannel, setEditChannel] = useState<ResponseIssuanceChannelDTO | null>(null);

    const { data, meta, isLoading, isFetching, isError, refetch } = useIssuanceChannelQuery(table.queryParams);
    const { deleteChannel } = useActionIssuanceChannel();

    const columns = useMemo(
        () =>
            ChannelColumns({
                onEdit: (channel) => {
                    setEditChannel(channel);
                    setFormOpen(true);
                },
                onDelete: (id) => deleteChannel.mutate(id),
            }),
        [deleteChannel],
    );

    const isTableLoading = isLoading || isFetching;

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent uppercase">
                        Channel Pengeluaran FG
                    </h1>
                    <p className="text-sm text-muted-foreground font-medium">
                        Master tipe pengeluaran untuk entri forecasting FG.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        variant="ghost"
                        size="sm"
                        asChild
                        className="font-bold text-muted-foreground hover:bg-muted rounded-md"
                    >
                        <Link
                            to="/inventory/issuance/fg"
                            search={{ page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" }}
                        >
                            Kembali
                        </Link>
                    </Button>
                    <Button
                        size="sm"
                        className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-none"
                        onClick={() => {
                            setEditChannel(null);
                            setFormOpen(true);
                        }}
                    >
                        <Plus className="h-4 w-4 mr-2" /> Tambah Channel
                    </Button>
                </div>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div className="flex items-center gap-2 text-xs">
                        <Button
                            variant={table.is_active === undefined ? "default" : "outline"}
                            size="sm"
                            className="h-8 text-[10px] font-bold"
                            onClick={() => table.setActive(undefined)}
                        >
                            Semua
                        </Button>
                        <Button
                            variant={table.is_active === true ? "default" : "outline"}
                            size="sm"
                            className="h-8 text-[10px] font-bold"
                            onClick={() => table.setActive(true)}
                        >
                            Aktif
                        </Button>
                        <Button
                            variant={table.is_active === false ? "default" : "outline"}
                            size="sm"
                            className="h-8 text-[10px] font-bold"
                            onClick={() => table.setActive(false)}
                        >
                            Nonaktif
                        </Button>
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isError ? (
                        <TableLoadError object="channel pengeluaran FG" onRetry={() => void refetch()} />
                    ) : isTableLoading ? (
                        <div className="p-6"><TableSkeleton /></div>
                    ) : (
                        <DataTable
                            tableId="fg-issuance-channel-table"
                            columns={columns}
                            data={data}
                            page={table.queryParams.page ?? 1}
                            pageSize={table.queryParams.take ?? 20}
                            total={meta?.total ?? data.length}
                            onPageChange={table.setPage}
                            onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseIssuanceChannelDTO) => String(row.id)}
                        />
                    )}
                </CardContent>
            </Card>

            <ChannelFormDialog
                channel={editChannel}
                open={formOpen}
                onOpenChange={(open) => {
                    setFormOpen(open);
                    if (!open) setEditChannel(null);
                }}
            />
        </div>
    );
}
