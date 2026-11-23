import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FgDiscontinueBadge } from "./fg-status-badge";

export const recipeExpandColumn: ColumnDef<ResponseFGRecipeDTO> = {
    id: "expand", header: "Detail bahan", enableHiding: false, enableSorting: false,
    cell: ({ row }) => <Button type="button" variant="outline" size="sm" className="gap-1.5 whitespace-nowrap text-xs"
        aria-label={row.getIsExpanded() ? "Tutup detail bahan" : "Lihat detail bahan"}
        aria-expanded={row.getIsExpanded()} onClick={row.getToggleExpandedHandler()}>
        <ChevronDown className={cn("size-4 transition-transform", row.getIsExpanded() && "rotate-180")} />
        <span className="hidden sm:inline">{row.getIsExpanded() ? "Sembunyikan" : "Lihat bahan"}</span>
    </Button>,
};

function formatDate(date: string | Date): string {
    const d = typeof date === "string" ? new Date(date) : date;
    if (isNaN(d.getTime())) return "-";
    return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(d);
}

export const recipeColumns: ColumnDef<ResponseFGRecipeDTO>[] = [
    {
        accessorKey: "fg_code",
        header: "Kode FG",
        cell: ({ row }) => <span className="font-mono text-xs md:text-sm font-bold text-foreground">{row.original.fg_code}</span>,
    },
    {
        accessorKey: "fg_name",
        header: "Nama FG",
        meta: { getCellClassName: () => "whitespace-normal min-w-[150px] md:whitespace-nowrap" },
        cell: ({ row }) => (
            <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs md:text-sm font-bold text-foreground inline-block">{row.original.fg_name}</span>
                <FgDiscontinueBadge status={row.original.fg_status} />
            </div>
        ),
    },
    {
        accessorKey: "fg_unit",
        header: "Satuan",
        cell: ({ row }) => <span className="text-xs md:text-sm text-muted-foreground">{row.original.fg_unit ?? "-"}</span>,
    },
    {
        accessorKey: "item_count",
        header: "Baris Bahan",
        cell: ({ row }) => {
            const n = row.original.item_count;
            return n === 0
                ? <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Belum Ada Resep</span>
                : <span className="rounded-full border border-info/25 bg-info/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-info">{n} Baris Bahan</span>;
        },
    },
    {
        accessorKey: "updated_at",
        header: "Terakhir Update",
        cell: ({ row }) => <span className="text-[9px] text-muted-foreground">{formatDate(row.original.updated_at)}</span>,
    },
];
