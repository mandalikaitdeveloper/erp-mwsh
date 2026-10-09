import type { ResponseFGRecipeDTO } from "@erp/shared/forecast/recipe/recipe.schema";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { Layers3 } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { RecipePageSearch } from "../recipe-search";
import { BomPeriodValues } from "./recipe-bom-columns";
import { BomAmount, bomQuantity } from "./bom-amount";

export function RecipeMaterialDetails({ recipe, search }: { recipe: ResponseFGRecipeDTO; search?: RecipePageSearch }) {
    const calculation = recipe.calculation;
    return <div className="space-y-3 border-t border-border bg-muted/20 p-4">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"><p className="flex items-center gap-2 text-sm font-bold text-foreground"><Layers3 className="size-4 text-primary" aria-hidden />Komposisi bahan</p><p className="text-xs text-muted-foreground">{recipe.items.length} baris bahan</p></div>
        <p className="text-sm text-muted-foreground">Deskripsi: {recipe.description ?? "—"}</p>
        <Table className="[&_th]:border [&_th]:border-border [&_td]:border [&_td]:border-border">
            <TableHeader><TableRow>{["Material", "BOM Qty", "Needs Buy", "Safety × BOM", "SS Outlet × BOM", "Total Safety Stock"].map(label => <TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
            <TableBody>{recipe.items.map((item, index) => {
                const ingredient = calculation?.ingredients.find(line => line.line_index === index && line.rm_slug === item.rm_slug);
                const unavailable = !calculation?.eligible ? "FG tidak memenuhi syarat" : ingredient?.valid === false ? "Bahan tidak valid" : "Belum ada Forecast";
                return <TableRow key={index}>
                <TableCell><p className="text-xs text-muted-foreground">{item.rm_barcode ?? "—"}</p>{search && ingredient?.valid ? <Link to="/forecast/recipe/materials/$rm_slug" params={{ rm_slug: item.rm_slug }} search={search} className="font-bold text-primary underline underline-offset-4">{item.rm_name}</Link> : item.rm_name}<p className="text-xs text-muted-foreground">{item.rm_unit ?? "—"}</p></TableCell>
                <TableCell className="tabular-nums">{bomQuantity.format(item.quantity)}<p className="text-xs text-muted-foreground">{item.use_size_calc ? "× ukuran FG" : "per FG"}</p></TableCell>
                <TableCell><BomPeriodValues needsBuy periods={calculation?.forecast ?? []} entries={ingredient?.monthly} missingLabel={unavailable} /></TableCell>
                <TableCell><BomAmount amount={ingredient?.safety_stock} missingLabel={ingredient?.valid === false || !calculation?.eligible ? unavailable : "Belum ada Safety Stock"} /></TableCell>
                <TableCell><BomAmount amount={ingredient?.safety_stock_outlet} missingLabel={ingredient?.valid === false || !calculation?.eligible ? unavailable : "Belum ada SS Outlet"} /></TableCell>
                <TableCell className="font-bold text-primary"><BomAmount amount={ingredient?.total_safety_stock} missingLabel={ingredient?.valid === false || !calculation?.eligible ? unavailable : "Belum ada Total Safety Stock"} /></TableCell>
            </TableRow>; })}</TableBody>
        </Table>
    </div>;
}
