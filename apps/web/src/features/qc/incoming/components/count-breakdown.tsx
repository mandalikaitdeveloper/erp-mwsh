import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQuantity } from "@/lib/utils";
import { qty } from "../../components/qc-ui";
import type { CountBreakdownRow } from "../incoming-count-forms";

/** "Rincian hitungan": how the boxes make the counted quantity. Display only; the server computes it again (FD09). */
export function CountBreakdown({ rows, unit }: { rows: readonly CountBreakdownRow[]; unit: string | null }) {
  if (rows.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-foreground">Rincian hitungan</h3>
      <Table aria-label="Rincian hitungan">
        <TableHeader>
          <TableRow>
            <TableHead>Jenis</TableHead>
            <TableHead className="text-right">Jumlah Box</TableHead>
            <TableHead className="text-right">Isi</TableHead>
            <TableHead className="text-right">Jumlah</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            // The rows have no id, and they change only together.
            <TableRow key={index}>
              <TableCell>{row.kind}</TableCell>
              <TableCell className="text-right tabular-nums">{formatQuantity(row.box_count)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatQuantity(row.content_qty)}</TableCell>
              <TableCell className="text-right tabular-nums">{qty(row.quantity, unit)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
