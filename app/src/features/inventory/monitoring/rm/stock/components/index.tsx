import { useState, useMemo, useEffect } from "react";
import { Search, FilterX, Upload, SlidersHorizontal, ChevronDown, ChevronRight, Plus, Minus, Boxes, Package, Warehouse } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, queryOptions } from "@tanstack/react-query";
import { Card, CardHeader, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { DataTable } from "@/components/ui/table/data";
import { TableSkeleton } from "@/components/ui/usage/table.skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { SortableHeader } from "@/components/ui/table/sortable";
import { usePageTitle } from "@/components/providers/page-title";
import { handleApiFormError } from "@/lib/utils/error";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api";
import type { ColumnDef } from "@tanstack/react-table";

import { useRMStockQuery, useRMStockSummary, useRMStockTableState, useAdjustRMStock } from "../use.stock";
import { RequestAdjustRMStockSchema, type RequestAdjustRMStockDTO, type ResponseRMStockDTO } from "../stock.schema";
import { EntityTabBar, STOCK_TABS } from "../../../../transaction/_shared/entity-tab-bar";

const LOW_STOCK_THRESHOLD = 10;

function stockBadge(qty: number): { cls: string; label: string } | null {
    if (qty <= 0) return { cls: "bg-red-50 text-red-700 border-red-200", label: "Habis" };
    if (qty < LOW_STOCK_THRESHOLD) return { cls: "bg-amber-50 text-amber-700 border-amber-200", label: "Menipis" };
    return null;
}

function useMasterLocations() {
    return useQuery(queryOptions({
        queryKey: ["master.warehouse.rm"],
        queryFn: () => apiFetch<{ data: { id: number; code: string; name: string; type: string }[]; len: number }>("/master/warehouse", { searchParams: { type: "RAW_MATERIAL", take: 500 } }),
        staleTime: 5 * 60 * 1000,
    }));
}

export function RMStockList() {
    usePageTitle("Stok Raw Material");
    const table = useRMStockTableState();
    const { data, meta, isLoading, isFetching } = useRMStockQuery(table.queryParams);
    const { data: summary } = useRMStockSummary();
    const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());
    const [adjustItem, setAdjustItem] = useState<ResponseRMStockDTO | null>(null);

    const toggleExpand = (id: number) => setExpandedRows((prev) => {
        const next = new Set(prev);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
    });

    const columns = useMemo((): ColumnDef<ResponseRMStockDTO>[] => [
        {
            id: "expand",
            size: 32,
            cell: ({ row }) => (
                <button onClick={() => toggleExpand(row.original.rm_id)} className="p-1 text-muted-foreground hover:text-foreground">
                    {expandedRows.has(row.original.rm_id) ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                </button>
            ),
        },
        {
            id: "name",
            header: () => <SortableHeader label="NAMA" sortKey="name" activeSortBy={table.sortBy} activeSortOrder={table.sortOrder} onSort={table.onSort} />,
            cell: ({ row }) => (
                <div>
                    <p className="text-sm font-bold text-foreground">{row.original.name}</p>
                    {row.original.barcode && <p className="font-mono text-[10px] text-muted-foreground">{row.original.barcode}</p>}
                    {expandedRows.has(row.original.rm_id) && (
                        <div className="mt-2 flex flex-col gap-1">
                            {row.original.locations.map((loc) => (
                                <div key={loc.location_id} className="flex items-center gap-2 text-[10px] text-muted-foreground">
                                    <span className="font-mono font-bold text-foreground">{loc.location_code}</span>
                                    <span>{loc.location_name}</span>
                                    <span className={cn("ml-auto font-bold tabular-nums", loc.qty <= 0 ? "text-red-600" : loc.qty < LOW_STOCK_THRESHOLD ? "text-amber-600" : "text-foreground")}>{loc.qty.toLocaleString("id-ID")}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            ),
        },
        {
            id: "unit",
            header: () => <span className="text-[9px] font-black uppercase">SATUAN</span>,
            cell: ({ row }) => <span className="text-xs font-bold text-foreground">{row.original.unit}</span>,
        },
        {
            id: "category",
            header: () => <span className="text-[9px] font-black uppercase">KATEGORI</span>,
            cell: ({ row }) => <span className="text-xs text-muted-foreground">{row.original.category ?? "-"}</span>,
        },
        {
            id: "total",
            header: () => <SortableHeader label="TOTAL" sortKey="total" activeSortBy={table.sortBy} activeSortOrder={table.sortOrder} onSort={table.onSort} />,
            cell: ({ row }) => {
                const t = row.original.total;
                const badge = stockBadge(t);
                return (
                    <div className="flex items-center gap-2">
                        <span className={cn("font-mono text-sm font-bold tabular-nums", t <= 0 ? "text-red-600" : "text-foreground")}>
                            {t.toLocaleString("id-ID")}
                        </span>
                        {badge && (
                            <span className={cn("inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide", badge.cls)}>
                                {badge.label}
                            </span>
                        )}
                    </div>
                );
            },
        },
        {
            id: "actions",
            header: () => <span className="text-[9px] font-black uppercase">AKSI</span>,
            cell: ({ row }) => (
                <Button variant="outline" size="sm" className="h-7 text-[10px] py-0 px-2 font-bold text-primary hover:bg-primary/5 border-primary/20"
                    onClick={() => setAdjustItem(row.original)}>
                    <SlidersHorizontal className="h-3.5 w-3.5 mr-1" /> Sesuaikan
                </Button>
            ),
        },
    ], [table.sortBy, table.sortOrder, table.onSort, expandedRows]);

    return (
        <div className="flex flex-col gap-5">
            <EntityTabBar tabs={STOCK_TABS} activeKey="RM" />
            <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent">Stok Raw Material</h1>
                    <p className="text-sm text-muted-foreground font-medium">Pantau stok RM per lokasi gudang.</p>
                </div>
                <Button variant="outline" size="sm" className="font-bold shadow-none" asChild>
                    <Link to="/inventory/rm/stock/import"><Upload className="h-4 w-4 mr-2" /> Import Stok</Link>
                </Button>
            </div>

            {summary && (
                <div className="grid grid-cols-3 gap-4">
                    {[
                        { label: "Total Qty", value: summary.total_qty, icon: <Boxes className="h-5 w-5" />, tint: "bg-primary/10 text-primary" },
                        { label: "Total RM", value: summary.total_skus, icon: <Package className="h-5 w-5" />, tint: "bg-blue-50 text-blue-600" },
                        { label: "Lokasi Aktif", value: summary.total_locations, icon: <Warehouse className="h-5 w-5" />, tint: "bg-emerald-50 text-emerald-600" },
                    ].map((s) => (
                        <Card key={s.label} className="rounded-md border-border shadow-none">
                            <CardContent className="p-4 flex items-center gap-3">
                                <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center shrink-0", s.tint)}>{s.icon}</div>
                                <div>
                                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{s.label}</p>
                                    <p className="text-2xl font-black text-foreground tabular-nums leading-tight">{s.value.toLocaleString("id-ID")}</p>
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}

            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="p-4 md:p-6">
                    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between bg-muted/40 p-4 rounded-md border border-border">
                        <InputGroup className="w-full md:w-72 bg-card">
                            <InputGroupAddon><Search className="h-4 w-4" /></InputGroupAddon>
                            <InputGroupInput placeholder="Cari nama / barcode..." value={table.search} onChange={(e) => table.setSearch(e.target.value)} />
                        </InputGroup>
                        {table.search && (
                            <Button variant="ghost" size="sm" onClick={table.resetFilters} className="font-bold text-muted-foreground hover:text-foreground">
                                <FilterX className="h-4 w-4 mr-2" /> Reset
                            </Button>
                        )}
                    </div>
                </CardHeader>
                <CardContent className="p-6 border-t border-border">
                    {isLoading || isFetching ? <TableSkeleton /> : (
                        <DataTable tableId="rm-stock-table" columns={columns} data={data}
                            page={table.queryParams.page || 1} pageSize={table.queryParams.take || 25}
                            total={meta?.len ?? 0} onPageChange={table.setPage} onPageSizeChange={table.setPageSize}
                            getRowId={(row: ResponseRMStockDTO) => String(row.rm_id)} />
                    )}
                </CardContent>
            </Card>

            {adjustItem && <AdjustDialog open item={adjustItem} onClose={() => setAdjustItem(null)} />}
        </div>
    );
}

function AdjustDialog({ open, item, onClose }: { open: boolean; item: ResponseRMStockDTO; onClose: () => void }) {
    const { data: locData } = useMasterLocations();
    const locations = locData?.data ?? [];
    const adjust = useAdjustRMStock();

    const form = useForm<RequestAdjustRMStockDTO>({
        resolver: zodResolver(RequestAdjustRMStockSchema),
        defaultValues: { rm_id: item.rm_id, location_id: 0, mode: "IN", qty: 0, reason: "" },
    });

    useEffect(() => {
        form.reset({ rm_id: item.rm_id, location_id: locations[0]?.id ?? 0, mode: "IN", qty: undefined as unknown as number, reason: "" });
    }, [item, locations]);

    const handleSubmit = async (d: RequestAdjustRMStockDTO) => {
        try { await adjust.mutateAsync(d); onClose(); }
        catch (e) { handleApiFormError(e, form.setError); }
    };

    return (
        <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader><DialogTitle>Sesuaikan Stok — {item.name}</DialogTitle></DialogHeader>
                <Form methods={form} onSubmit={form.handleSubmit(handleSubmit)}>
                    <div className="py-2 flex flex-col gap-3">
                        <div className="flex flex-col gap-1.5">
                            <label className="uppercase text-[10px] font-extrabold text-muted-foreground">LOKASI GUDANG <span className="text-destructive">*</span></label>
                            <select className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
                                value={form.watch("location_id")}
                                onChange={(e) => form.setValue("location_id", Number(e.target.value))}>
                                <option value={0} disabled>Pilih gudang...</option>
                                {locations.map((l) => <option key={l.id} value={l.id}>{l.code} — {l.name}</option>)}
                            </select>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label className="uppercase text-[10px] font-extrabold text-muted-foreground">MODE</label>
                            <div className="flex gap-2">
                                {(["IN", "OUT"] as const).map((m) => (
                                    <button key={m} type="button"
                                        className={cn("flex-1 py-2 flex items-center justify-center gap-1.5 rounded-md text-xs font-bold border transition-colors",
                                            form.watch("mode") === m
                                                ? m === "IN" ? "bg-emerald-600 text-white border-emerald-600" : "bg-destructive text-white border-destructive"
                                                : "bg-background text-muted-foreground border-border hover:border-primary/40"
                                        )}
                                        onClick={() => form.setValue("mode", m)}>
                                        {m === "IN" ? <Plus className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />} {m}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <InputForm required control={form.control} name="qty" label="JUMLAH" type="number" placeholder="0" error={form.formState.errors.qty} />
                        <InputForm required control={form.control} name="reason" label="ALASAN" placeholder="Misal: Stok opname, koreksi data..." error={form.formState.errors.reason} />
                    </div>
                    <DialogFooter className="mt-4 gap-2 sm:gap-0">
                        <Button variant="outline" size="sm" type="button" onClick={onClose}>Batal</Button>
                        <Button size="sm" type="submit" disabled={adjust.isPending} className="font-bold bg-primary hover:bg-primary/90 text-primary-foreground">
                            {adjust.isPending ? "Menyimpan..." : "Simpan"}
                        </Button>
                    </DialogFooter>
                </Form>
            </DialogContent>
        </Dialog>
    );
}
