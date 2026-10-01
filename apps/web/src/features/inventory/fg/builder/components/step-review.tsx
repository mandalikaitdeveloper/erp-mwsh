import { useFormContext } from "react-hook-form";
import type { FGBuilderFormValues } from "../builder.schema";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

export function StepReview() {
  const form = useFormContext<FGBuilderFormValues>();
  const data = form.getValues();

  return (
    <div className="space-y-8 py-4 max-w-4xl mx-auto">
      <div className="bg-card border border-border p-4 rounded-lg">
        <h3 className="text-lg font-semibold mb-4 border-b pb-2">Informasi Produk</h3>
        <div className="grid grid-cols-2 gap-y-2 text-sm">
          <div className="text-muted-foreground">Kode:</div>
          <div className="font-medium">{data.fg.code}</div>
          <div className="text-muted-foreground">Nama:</div>
          <div className="font-medium">{data.fg.name}</div>
          <div className="text-muted-foreground">Kategori:</div>
          <div className="font-medium">{data.fg.category || "-"}</div>
          <div className="text-muted-foreground">Ukuran / Gender:</div>
          <div className="font-medium">{data.fg.size} / {data.fg.gender || "-"}</div>
        </div>
      </div>

      {data.has_recipe && (
        <div className="bg-card border border-border p-4 rounded-lg">
          <h3 className="text-lg font-semibold mb-4 border-b pb-2">Resep Produksi</h3>
          <p className="text-sm text-muted-foreground mb-4">
            {data.recipe?.description || "Tidak ada deskripsi"}
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Material</TableHead>
                <TableHead>Kebutuhan</TableHead>
                
              </TableRow>
            </TableHeader>
            <TableBody>
              {(data.recipe?.items || []).map((item, idx) => (
                <TableRow key={idx}>
                  <TableCell>
                    {item.mode === "NEW" ? (
                      <span className="flex items-center gap-2">
                        {item.rm?.name} <Badge variant="outline" className="text-[10px]">BARU</Badge>
                      </span>
                    ) : (
                      item.rm_slug || "Material Lama"
                    )}
                  </TableCell>
                  <TableCell>{item.quantity} {(item.mode === "NEW" ? item.rm.unit : "-")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {(data.create_paired_rm || (data.recipe?.items || []).some(i => i.mode === "NEW")) && (
        <div className="bg-card border border-border p-4 rounded-lg">
          <h3 className="text-lg font-semibold mb-4 border-b pb-2">Material Baru & Supplier</h3>
          <div className="space-y-4">
            {data.create_paired_rm && (
              <div>
                <h4 className="font-medium text-sm">RM Pasangan: {data.fg.name} ({data.paired_rm_quantity} pcs)</h4>
                <div className="text-xs text-muted-foreground mt-1">
                  {data.paired_rm_suppliers?.length || 0} supplier diatur
                </div>
              </div>
            )}
            {(data.recipe?.items || []).map((item, idx) => {
              if (item.mode !== "NEW") return null;
              return (
                <div key={idx}>
                  <h4 className="font-medium text-sm">{item.rm?.name}</h4>
                  <div className="text-xs text-muted-foreground mt-1">
                    {item.rm?.suppliers?.length || 0} supplier diatur
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
