import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { QueryDiscontinuePeriodDTO, ResponseDiscontinueFgDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { useActionDiscontinueAnchorReset, useDiscontinueFg, type useDiscontinueTableState } from "../use.discontinue";
import { AnchorDialog } from "./anchor-dialog";
import { getDiscontinueFgColumns } from "./fg-columns";
import { LossDialog } from "./loss-dialog";

interface Props {
    table: ReturnType<typeof useDiscontinueTableState>;
}

/** FG tab: the Discontinue FG of the month with their anchor, paged (D5). */
export function FgTab({ table }: Props) {
    const { fgQuery, period } = table;
    const fg = useDiscontinueFg(fgQuery);
    const resetAnchor = useActionDiscontinueAnchorReset();
    // The anchor dialog keeps the period of the click: a month change while it is open must not move the save.
    const [anchorTarget, setAnchorTarget] = useState<{ row: ResponseDiscontinueFgDTO; period: QueryDiscontinuePeriodDTO } | null>(null);
    // The loss dialog keeps the period of the click for its query and title (FD09).
    const [lossTarget, setLossTarget] = useState<{ row: ResponseDiscontinueFgDTO; period: QueryDiscontinuePeriodDTO } | null>(null);

    const columns = useMemo(
        () => getDiscontinueFgColumns({
            period,
            sortBy: table.sortBy,
            order: table.order,
            onSort: table.onSort,
            onAnchor: (row) => setAnchorTarget({ row, period }),
            onLoss: (row) => setLossTarget({ row, period }),
            onReset: async (row, resetPeriod) => { await resetAnchor.mutateAsync({ fgItemId: row.item_id, period: resetPeriod }); },
        }),
        [table.sortBy, table.order, table.onSort, resetAnchor, period],
    );

    const rows = fg.data?.items ?? [];

    return (
        <div className="flex flex-col gap-4">
            <InputGroup className="w-full bg-card md:w-72">
                <InputGroupAddon>
                    <Search className="size-4 text-muted-foreground" />
                </InputGroupAddon>
                <InputGroupInput
                    placeholder="Cari SKU atau nama FG..."
                    value={table.search}
                    className="h-9 text-xs font-medium"
                    aria-label="Cari FG Discontinue"
                    onChange={(event) => table.setSearch(event.target.value)}
                />
            </InputGroup>
            {fg.isError ? (
                <div role="alert" className="flex flex-wrap items-center gap-3 rounded border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    <span>{fg.error.message || "Gagal memuat FG Discontinue"}</span>
                    <Button size="sm" variant="outline" onClick={() => void fg.refetch()}>Muat ulang</Button>
                </div>
            ) : fg.isLoading ? (
                <TableSkeleton />
            ) : rows.length === 0 ? (
                <p className="rounded border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                    Tidak ada FG Discontinue dengan resep yang bisa dihitung.
                </p>
            ) : (
                <DataTable
                    tableId="forecast-discontinue-fg"
                    columns={columns}
                    data={rows}
                    page={table.fgQuery?.page ?? 1}
                    pageSize={table.fgQuery?.take ?? 20}
                    total={fg.data?.total ?? 0}
                    onPageChange={table.setPage}
                    onPageSizeChange={table.setPageSize}
                    getRowId={(row: ResponseDiscontinueFgDTO) => row.item_id}
                    virtualize={false}
                />
            )}
            {anchorTarget && <AnchorDialog row={anchorTarget.row} period={anchorTarget.period} onClose={() => setAnchorTarget(null)} />}
            {lossTarget && <LossDialog target={lossTarget.row} period={lossTarget.period} onClose={() => setLossTarget(null)} />}
        </div>
    );
}
