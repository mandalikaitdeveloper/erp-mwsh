import type { QCIncomingPenyerahanSummaryDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { Can } from "@/components/auth/can";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PERMISSIONS } from "@/shared/permissions";
import { PENYERAHAN_STATUS } from "@/features/qc/components/qc-labels";
import { QCStatusBadge, formatAuditTime } from "@/features/qc/components/qc-ui";

const NO_HOLDER = "Gudang utama belum diatur";

// A DRAFT has no number yet; the table shows "Draf" in its place (ui.md → Section "Penyerahan").
function NumberCell({ row }: { row: QCIncomingPenyerahanSummaryDTO }) {
  const label = row.penyerahan_number ?? "Draf";
  const text = <span className={row.penyerahan_number ? "font-mono font-bold" : "text-muted-foreground"}>{label}</span>;
  // The link needs qc:penyerahan:read; a reader of the incoming alone sees the number as text. The route `/qc/penyerahan/$slug`
  // comes with T27 and is not in the typed route tree yet, so this is a plain anchor; T27 swaps it for a router Link.
  return (
    <Can allOf={[PERMISSIONS.qc.penyerahanRead]} fallback={text}>
      <a href={`/qc/penyerahan/${row.slug}`} className="text-info hover:underline">{text}</a>
    </Can>
  );
}

/** Section "Penyerahan" of the incoming detail: the DRAFT and the posted documents. No create action (BR40). */
export function IncomingPenyerahanSection({ rows }: { rows: readonly QCIncomingPenyerahanSummaryDTO[] }) {
  if (rows.length === 0) return null;
  return (
    <section aria-label="Penyerahan" className="space-y-2">
      <h2 className="text-sm font-bold">Penyerahan</h2>
      <Table aria-label="Daftar Penyerahan incoming">
        <TableHeader>
          <TableRow>
            <TableHead>Nomor</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Gudang tujuan</TableHead>
            <TableHead className="text-right">Baris</TableHead>
            <TableHead>Diajukan</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const status = PENYERAHAN_STATUS[row.status];
            return (
              <TableRow key={row.slug}>
                <TableCell><NumberCell row={row} /></TableCell>
                <TableCell><QCStatusBadge label={status.label} tone={status.tone} /></TableCell>
                <TableCell>
                  {row.destination_warehouse
                    ? <>{row.destination_warehouse.name} <QCStatusBadge label={row.destination_kind} tone="info" /></>
                    : <span className="text-muted-foreground">{NO_HOLDER}</span>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{row.line_count}</TableCell>
                <TableCell>{row.submitted_at ? <>{formatAuditTime(row.submitted_at)}{row.submitted_by && <span className="block text-xs text-muted-foreground">{row.submitted_by}</span>}</> : "—"}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
}
