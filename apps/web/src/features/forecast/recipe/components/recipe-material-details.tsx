import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";

const quantity = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 6 });

export function RecipeMaterialDetails({ recipe }: { recipe: ResponseFGRecipeDTO }) {
    return <div className="space-y-3 p-4">
        <p className="text-sm text-muted-foreground">Deskripsi: {recipe.description ?? "—"}</p>
        <Table className="[&_th]:border [&_th]:border-border [&_td]:border [&_td]:border-border">
            <TableHeader><TableRow>{["#", "Barcode RM", "Nama RM", "Satuan", "Quantity", "Gunakan perhitungan ukuran"].map(label => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{recipe.items.map((item, index) => <TableRow key={index}>
                <TableCell>{index + 1}</TableCell><TableCell>{item.rm_barcode ?? "—"}</TableCell>
                <TableCell>{item.rm_name}</TableCell><TableCell>{item.rm_unit ?? "—"}</TableCell>
                <TableCell className="tabular-nums">{quantity.format(item.quantity)}</TableCell>
                <TableCell>{item.use_size_calc ? "Ya" : "Tidak"}</TableCell>
            </TableRow>)}</TableBody>
        </Table>
    </div>;
}
