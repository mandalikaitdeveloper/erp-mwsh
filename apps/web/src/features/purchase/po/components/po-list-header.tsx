import type { ReactNode } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface PurchaseOrderListHeaderProps {
    /** The active category value. The list shows one category at a time; there is no "Semua kategori". */
    category: string;
    categories: readonly { value: string; label: string }[];
    onCategoryChange: (value: string) => void;
    status: string;
    statuses: readonly { value: string; label: string }[];
    onStatusChange: (value: string) => void;
    actions?: ReactNode;
}

export function PurchaseOrderListHeader({
    category,
    categories,
    onCategoryChange,
    status,
    statuses,
    onStatusChange,
    actions,
}: PurchaseOrderListHeaderProps) {
    return (
        <div className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                    <h1 className="text-2xl font-bold tracking-tight text-primary">
                        Pesanan Pembelian (PO)
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Kelola pesanan dan pantau penerimaan barang.
                    </p>
                </div>
                {actions && <div className="flex shrink-0 items-center self-start">{actions}</div>}
            </div>

            {/* A tab row with one tab says nothing (list-and-table.md → Views and tabs). */}
            {categories.length > 1 && (
                <div className="flex min-w-0 flex-wrap items-center gap-3">
                    <span className="text-xs font-medium text-muted-foreground">Kategori</span>
                    <Tabs value={category} onValueChange={onCategoryChange} className="min-w-0 max-w-full">
                        <div className="overflow-x-auto">
                            <TabsList
                                aria-label="Kategori pesanan pembelian"
                                className="h-9 justify-start gap-1 rounded-md border border-border bg-card p-1"
                            >
                                {categories.map((option) => (
                                    <TabsTrigger
                                        key={option.value}
                                        value={option.value}
                                        className="h-7 flex-none rounded-sm px-3 text-xs text-muted-foreground data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-none"
                                    >
                                        {option.label}
                                    </TabsTrigger>
                                ))}
                            </TabsList>
                        </div>
                    </Tabs>
                </div>
            )}

            <Tabs value={status} onValueChange={onStatusChange} className="min-w-0">
                <div className="overflow-x-auto">
                    <TabsList
                        aria-label="Status pesanan pembelian"
                        className="h-auto min-w-full justify-start gap-5 rounded-none border-b border-border bg-transparent p-0"
                    >
                        {statuses.map((option) => (
                            <TabsTrigger
                                key={option.value}
                                value={option.value}
                                className="h-10 flex-none rounded-none border-0 border-b-2 border-transparent px-1 text-sm text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none"
                            >
                                {option.label}
                            </TabsTrigger>
                        ))}
                    </TabsList>
                </div>
            </Tabs>
        </div>
    );
}
