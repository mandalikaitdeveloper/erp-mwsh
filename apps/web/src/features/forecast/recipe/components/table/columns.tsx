import type { ColumnDef } from "@tanstack/react-table";
import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";

function formatDate(date: string | Date): string {
    const d = typeof date === "string" ? new Date(date) : date;
    if (isNaN(d.getTime())) return "-";
    return new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "short", year: "numeric" }).format(d);
}

export const recipeColumns: ColumnDef<ResponseFGRecipeDTO>[] = [
    {
        accessorKey: "fg_code",
        header: "Kode FG",
        cell: ({ row }) => <span className="font-mono text-sm font-bold text-foreground">{row.original.fg_code}</span>,
    },
    {
        accessorKey: "fg_name",
        header: "Nama FG",
        cell: ({ row }) => <span className="text-sm font-bold text-foreground">{row.original.fg_name}</span>,
    },
    {
        accessorKey: "fg_unit",
        header: "Satuan",
        cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.fg_unit ?? "-"}</span>,
    },
    {
        accessorKey: "item_count",
        header: "Bahan Baku",
        cell: ({ row }) => {
            const n = row.original.item_count;
            return n === 0
                ? <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Belum Ada Resep</span>
                : <span className="rounded-full border border-info/25 bg-info/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-info">{n} Bahan</span>;
        },
    },
    {
        accessorKey: "updated_at",
        header: "Terakhir Update",
        cell: ({ row }) => <span className="text-[9px] text-muted-foreground">{formatDate(row.original.updated_at)}</span>,
    },
];
