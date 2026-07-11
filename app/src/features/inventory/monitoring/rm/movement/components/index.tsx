import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { usePageTitle } from "@/components/providers/page-title";
import { handleApiFormError } from "@/lib/utils/error";
import { cn, formatWib } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";

import { useRMMovementQuery, useRMMovementTableState, useCorrectRMMovement } from "../use.movement";
import { RequestCorrectRMMovementSchema, type RequestCorrectRMMovementDTO, type ResponseRMMovementDTO } from "../movement.schema";
import { MovementTypeBadge, MOVEMENT_TYPE_CONFIG } from "../../../_shared/movement-type";
import { EntityTabBar, MOVEMENT_TABS } from "../../../../transaction/_shared/entity-tab-bar";

export function RMMovementList() {
    usePageTitle("Gerakan Stok RM");
    const table = useRMMovementTableState();
    const { data, meta, isLoading, isFetching } = useRMMovementQuery(table.queryParams);
    const [correctItem, setCorrectItem] = useState<ResponseRMMovementDTO | null>(null);

    const columns: ColumnDef<ResponseRMMovementDTO>[] = [
        {
            id: "product",
            header: () => <span className="text-[9px] font-black uppercase">MATERIAL / LOKASI</span>,
            cell: ({ row }) => (
                <div>
                    <p className="text-sm font-bold text-foreground">{row.original.rm_name}</p>
                    <p className="font-mono text-[10px] text-muted-foreground">
                        {row.original.rm_barcode ? `${row.original.rm_barcode} · ` : ""}{row.original.location_code}
                    </p>
                </div>
            ),
        },
        {
            id: "type",
            header: () => <span className="text-[9px] font-black uppercase">TIPE</span>,
            cell: ({ row }) => <MovementTypeBadge type={row.original.type} />,
        },
        {
            id: "qty",
            header: () => <span className="text-[9px] font-black uppercase">QTY</span>,
            cell: ({ row }) => (
                <div className="font-mono text-xs">
                    <span className={cn("font-bold", MOVEMENT_TYPE_CONFIG[row.original.type].text)}>
                        {row.original.type === "OUT" ? "-" : "+"}{row.original.qty}
                    </span>
                    <span className="text-muted-foreground ml-2 text-[10px]">{row.original.qty_before} → {row.original.qty_after}</span>
                </div>
            ),
        },
        {
            id: "reason",
            header: () => <span className="text-[9px] font-black uppercase">ALASAN</span>,
            cell: ({ row }) => <span className="text-xs text-muted-foreground max-w-[200px] truncate block">{row.original.reason}</span>,
        },
        {
            id: "meta",
            header: () => <span className="text-[9px] font-black uppercase">OLEH / WAKTU</span>,
            cell: ({ row }) => (
                <div>
                    <p className="text-xs font-medium text-foreground">{row.original.created_by}</p>
                    <p className="text-[10px] text-muted-foreground">{formatWib(row.original.created_at)}</p>
                </div>
            ),
        },
        {
            id: "actions",
            header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
            cell: ({ row }) =>
                row.original.type !== "CORRECTION" && !row.original.correction_of_id ? (
                    <Button variant="outline" size="sm" className="h-7 text-[10px] py-0 px-2 font-bold text-amber-600 hover:bg-amber-50 border-amber-200"
                        onClick={() => setCorrectItem(row.original)}>
                        <RotateCcw className="h-3.5 w-3.5 mr-1" /> Koreksi
                    </Button>
                ) : null,
        },
    ];

    return (
        <div className="flex flex-col gap-5">
            <EntityTabBar tabs={MOVEMENT_TABS} activeKey="RM" />
            <div>
                <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent">Gerakan Stok RM</h1>
                <p className="text-sm text-muted-foreground font-medium">Riwayat pergerakan stok raw material.</p>
            </div>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div className="flex items-center gap-2">
                        {([undefined, "IN", "OUT", "CORRECTION"] as const).map((t) => (
                            <Button key={t ?? "all"} variant={table.typeFilter === t ? "default" : "outline"} size="sm"
                                className={cn("h-8 text-[10px] font-black uppercase tracking-widest shadow-none",
                                    table.typeFilter === t && "bg-primary text-primary-foreground")}
                                onClick={() => table.setTypeFilter(t)}>
                                {t ?? "Semua"}
                            </Button>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isLoading || isFetching ? <TableSkeleton /> : (
                        <DataTable tableId="rm-movement-table" columns={columns} data={data}
                            page={table.queryParams.page || 1} pageSize={table.queryParams.take || 50}
                            total={meta?.len ?? 0} onPageChange={table.setPage} onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseRMMovementDTO) => String(row.id)} />
                    )}
                </CardContent>
            </Card>

            {correctItem && <CorrectDialog open item={correctItem} onClose={() => setCorrectItem(null)} />}
        </div>
    );
}

function CorrectDialog({ open, item, onClose }: { open: boolean; item: ResponseRMMovementDTO; onClose: () => void }) {
    const correct = useCorrectRMMovement();
    const form = useForm<RequestCorrectRMMovementDTO>({
        resolver: zodResolver(RequestCorrectRMMovementSchema),
        defaultValues: { reason: "" },
    });

    const handleSubmit = async (d: RequestCorrectRMMovementDTO) => {
        try { await correct.mutateAsync({ id: item.id, body: d }); onClose(); }
        catch (e) { handleApiFormError(e, form.setError); }
    };

    return (
        <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader><DialogTitle>Koreksi Gerakan #{item.id}</DialogTitle></DialogHeader>
                <div className="py-2 text-sm text-muted-foreground">
                    <p>{item.rm_name} · {item.location_code}</p>
                    <p className="font-mono font-bold text-foreground">{item.type} {item.qty} ({item.qty_before} → {item.qty_after})</p>
                </div>
                <Form methods={form} onSubmit={form.handleSubmit(handleSubmit)}>
                    <InputForm required control={form.control} name="reason" label="ALASAN KOREKSI" placeholder="Jelaskan alasan koreksi..." error={form.formState.errors.reason} />
                    <DialogFooter className="mt-4 gap-2 sm:gap-0">
                        <Button variant="outline" size="sm" type="button" onClick={onClose}>Batal</Button>
                        <Button size="sm" type="submit" disabled={correct.isPending} className="font-bold bg-amber-600 hover:bg-amber-700 text-white">
                            {correct.isPending ? "Menyimpan..." : "Koreksi"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
