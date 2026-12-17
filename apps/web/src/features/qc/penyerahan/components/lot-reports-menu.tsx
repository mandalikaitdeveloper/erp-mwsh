import { ChevronDown, FileCheck } from "lucide-react";
import type { ResponseQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { useActionReportPrint } from "../use.penyerahan";

/** "Laporan": the results of both checks of a lot, also while it is on HOLD (BR14). */
export function LotReportsMenu({ row }: { row: ResponseQCPenyerahanLotDTO }) {
  const { has } = usePermissions();
  const { printReport, isPending } = useActionReportPrint();
  if (!has(PERMISSIONS.qc.incomingRead)) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={isPending} aria-label={`Laporan ${row.lot_code}`}>
          Laporan <ChevronDown className="size-3.5" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => void printReport(row, "quality")}><FileCheck aria-hidden /> Unduh Laporan Kualitas</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void printReport(row, "count")}><FileCheck aria-hidden /> Unduh Laporan Kuantitas</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
