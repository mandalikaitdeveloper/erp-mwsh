// apps/web/src/features/inventory/fg/stock/import/components/steps/preview.tsx
import { CheckCircle2, AlertCircle, Loader2, ArrowRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type {
  ResponseFGStockImportPreviewDTO,
  FGStockImportPreviewRow,
} from "@erp/shared/inventory/fg/stock/import/import.schema";
import { useState } from "react";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { last7MonthOptions } from "@/shared/period-month-options";

interface PreviewStepProps {
  previewData: ResponseFGStockImportPreviewDTO | undefined;
  previewLoading: boolean;
  onCancel: () => void;
  onExecute: (period_month: string) => void;
  isPending: boolean;
}

export function PreviewStep({
  previewData,
  previewLoading,
  onCancel,
  onExecute,
  isPending,
}: PreviewStepProps) {
  const monthOptions = last7MonthOptions();
  const [periodMonth, setPeriodMonth] = useState(monthOptions[0]!.value);

  return (
    <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-2">
      <div className="flex items-center gap-3">
        <Badge
          variant="outline"
          className="bg-primary/5 text-primary border-primary/20 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full"
        >
          {previewData?.total} Baris ditemukan
        </Badge>
        <Badge
          variant="outline"
          className="bg-success/10 text-success border-success/25 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full"
        >
          {previewData?.valid} Valid
        </Badge>
        {previewData?.invalid && previewData.invalid > 0 ? (
          <Badge
            variant="outline"
            className="bg-destructive/10 text-destructive border-destructive/25 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full"
          >
            {previewData.invalid} Invalid
          </Badge>
        ) : null}
      </div>

      <Card className="rounded-md border-border overflow-hidden shadow-none">
        <CardContent className="p-0 max-h-[500px] overflow-auto">
          {previewLoading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <span className="text-sm font-medium text-muted-foreground">
                Memuat preview...
              </span>
            </div>
          ) : (
            <Table className="w-full text-left border-collapse">
              <TableHeader className="sticky top-0 bg-muted z-10 border-b border-border">
                <TableRow>
                  <TableHead className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                    Status
                  </TableHead>
                  <TableHead className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                    Code
                  </TableHead>
                  <TableHead className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                    Lokasi
                  </TableHead>
                  <TableHead className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                    Kondisi
                  </TableHead>
                  <TableHead className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                    Qty
                  </TableHead>
                  <TableHead className="p-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                    Error
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {previewData?.rows?.map((row: FGStockImportPreviewRow, i: number) => (
                  <TableRow
                    key={i}
                    className={cn(
                      "border-b border-border last:border-0 hover:bg-muted/50 transition-colors",
                      row.errors.length > 0 && "bg-destructive/10",
                    )}
                  >
                    <TableCell className="p-3">
                      {row.errors.length > 0 ? (
                        <AlertCircle className="w-4 h-4 text-destructive" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-success" />
                      )}
                    </TableCell>
                    <TableCell className="p-3 font-mono text-[10px] font-bold text-muted-foreground whitespace-nowrap">
                      {row.code}
                    </TableCell>
                    <TableCell className="p-3 text-xs text-muted-foreground whitespace-nowrap">
                      {row.location}
                    </TableCell>
                    <TableCell className="p-3 font-mono text-[10px] font-bold text-foreground uppercase whitespace-nowrap">
                      {row.condition ?? "—"}
                    </TableCell>
                    <TableCell className="p-3 text-sm font-bold text-foreground">
                      {row.qty}
                    </TableCell>
                    <TableCell className="p-3 max-w-[240px]">
                      {row.errors.map((err: string, j: number) => (
                        <p
                          key={j}
                          className="text-[10px] text-destructive font-medium leading-tight mb-1"
                        >
                          • {err}
                        </p>
                      ))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3 mt-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-muted p-4 rounded-md border border-border">
          <div className="flex-1 space-y-1">
            <h4 className="text-sm font-bold text-foreground">Pilih Bulan Import</h4>
            {periodMonth !== monthOptions[0]!.value && (
              <p className="text-xs font-medium text-warning bg-warning/10 border border-warning/25 rounded-md p-2">
                Koreksi bulan lalu tidak otomatis memperbarui bulan-bulan sesudahnya — cek manual jika perlu.
              </p>
            )}
          </div>
          <Select value={periodMonth} onValueChange={setPeriodMonth}>
            <SelectTrigger className="w-full sm:w-48 bg-card h-10 font-bold border-border">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map((m) => (
                <SelectItem key={m.value} value={m.value} className="font-medium">
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex justify-between items-center pt-2">
          <Button
            variant="ghost"
            onClick={onCancel}
            className="font-bold text-muted-foreground hover:bg-muted rounded-md px-6"
          >
            Ganti File
          </Button>
          <Button
            size="lg"
            className="font-black uppercase tracking-widest px-10 bg-primary hover:bg-primary/90 text-primary-foreground shadow-none transition-all"
            onClick={() => onExecute(periodMonth)}
            disabled={isPending || !previewData?.valid}
          >
            Execute Import <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
