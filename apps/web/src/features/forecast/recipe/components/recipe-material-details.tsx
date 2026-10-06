import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Layers3 } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { RecipePageSearch } from "../recipe-search";
import { BomAmount, bomQuantity } from "./bom-amount";

export function RecipeMaterialDetails({ recipe, search }: { recipe: ResponseFGRecipeDTO; search?: RecipePageSearch }) {
    const calculation = recipe.calculation;
    return <div className="space-y-3 border-t border-border bg-muted/20 p-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"><p className="flex items-center gap-2 text-sm font-bold text-foreground"><Layers3 className="size-4 text-primary" aria-hidden />Komposisi bahan</p><p className="text-xs text-muted-foreground">{recipe.items.length} baris bahan</p></div>
        <p className="text-sm text-muted-foreground">Deskripsi: {recipe.description ?? "—"}</p>
        <Table className="[&_th]:border [&_th]:border-border [&_td]:border [&_td]:border-border">
            <TableHeader><TableRow>{["#", "Barcode RM", "Nama RM", "Satuan", "Quantity", "Gunakan perhitungan ukuran"].map(label => <TableHead key={label}>{label}</TableHead>)}
                {calculation?.forecast.map(entry => <TableHead key={`${entry.year}-${entry.month}`}>Kebutuhan {entry.month}/{entry.year}</TableHead>)}
                {calculation && <TableHead>Safety × BOM</TableHead>}
            </TableRow></TableHeader>
            <TableBody>{recipe.items.map((item, index) => {
                const ingredient = calculation?.ingredients.find(line => line.line_index === index && line.rm_slug === item.rm_slug);
                const unavailable = !calculation?.eligible ? "FG tidak memenuhi syarat" : ingredient?.valid === false ? "Bahan tidak valid" : "Belum ada Forecast";
                return <TableRow key={index}>
                <TableCell>{index + 1}</TableCell><TableCell>{item.rm_barcode ?? "—"}</TableCell>
                <TableCell>{search && ingredient?.valid ? <Link to="/forecast/recipe/materials/$rm_slug" params={{ rm_slug: item.rm_slug }} search={search} className="font-bold text-primary underline underline-offset-4">{item.rm_name}</Link> : item.rm_name}</TableCell><TableCell>{item.rm_unit ?? "—"}</TableCell>
                <TableCell className="tabular-nums">{bomQuantity.format(item.quantity)}</TableCell>
                <TableCell>{item.use_size_calc ? "Ya" : "Tidak"}</TableCell>
                {calculation?.forecast.map(entry => <TableCell key={`${entry.year}-${entry.month}`}><BomAmount amount={ingredient?.monthly.find(month => month.year === entry.year && month.month === entry.month)?.amount} missingLabel={unavailable} /></TableCell>)}
                {calculation && <TableCell><BomAmount amount={ingredient?.safety_stock} missingLabel={ingredient?.valid === false || !calculation.eligible ? unavailable : "Belum ada Safety Stock"} /></TableCell>}
            </TableRow>; })}</TableBody>
        </Table>
    </div>;
}
