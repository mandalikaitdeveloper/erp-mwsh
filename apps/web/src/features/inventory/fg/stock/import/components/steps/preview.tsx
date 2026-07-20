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
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";

function last7MonthOptions(): { value: string; label: string }[] {
  const now = new Date();
  const names = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return { value, label: `${names[d.getMonth()]} ${d.getFullYear()}` };
  });
}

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
          className="bg-emerald-50 text-emerald-700 border-emerald-200 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full"
        >
          {previewData?.valid} Valid
        </Badge>
        {previewData?.invalid && previewData.invalid > 0 ? (
          <Badge
            variant="outline"
            className="bg-red-50 text-red-700 border-red-200 px-3 py-1 text-[10px] font-black uppercase tracking-widest rounded-full"
          >
            {previewData.invalid} Invalid
          </Badge>
        ) : null}
      </div>

      <Card className="rounded-md border-slate-200 overflow-hidden shadow-none">
        <CardContent className="p-0 max-h-[500px] overflow-auto">
          {previewLoading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <span className="text-sm font-medium text-slate-400">
                Memuat preview...
              </span>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-50 z-10 border-b border-slate-200">
                <tr>
                  <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">
                    Status
                  </th>
                  <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">
                    Code
                  </th>
                  <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">
                    Lokasi
                  </th>
                  <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">
                    Qty
                  </th>
                  <th className="p-3 text-[9px] font-black uppercase tracking-widest text-slate-400">
                    Error
                  </th>
                </tr>
              </thead>
              <tbody>
                {previewData?.rows?.map((row: FGStockImportPreviewRow, i: number) => (
                  <tr
                    key={i}
                    className={cn(
                      "border-b border-slate-100 last:border-0 hover:bg-slate-50/50 transition-colors",
                      row.errors.length > 0 && "bg-red-50/30",
                    )}
                  >
                    <td className="p-3">
                      {row.errors.length > 0 ? (
                        <AlertCircle className="w-4 h-4 text-red-500" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      )}
                    </td>
                    <td className="p-3 font-mono text-[10px] font-bold text-slate-500 whitespace-nowrap">
                      {row.code}
                    </td>
                    <td className="p-3 text-xs text-slate-500 whitespace-nowrap">
                      {row.location}
                    </td>
                    <td className="p-3 text-sm font-bold text-slate-800">
                      {row.qty}
                    </td>
                    <td className="p-3 max-w-[240px]">
                      {row.errors.map((err: string, j: number) => (
                        <p
                          key={j}
                          className="text-[10px] text-red-600 font-medium leading-tight mb-1"
                        >
                          • {err}
                        </p>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3 mt-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-50 p-4 rounded-md border border-slate-200">
          <div className="flex-1 space-y-1">
            <h4 className="text-sm font-bold text-slate-800">Pilih Bulan Import</h4>
            {periodMonth !== monthOptions[0]!.value && (
              <p className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-md p-2">
                Koreksi bulan lalu tidak otomatis memperbarui bulan-bulan sesudahnya — cek manual jika perlu.
              </p>
            )}
          </div>
          <Select value={periodMonth} onValueChange={setPeriodMonth}>
            <SelectTrigger className="w-full sm:w-48 bg-white h-10 font-bold border-slate-300">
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
            className="font-bold text-slate-500 hover:bg-slate-100 rounded-md px-6"
          >
            Ganti File
          </Button>
          <Button
            size="lg"
            className="font-black uppercase tracking-widest px-10 bg-primary hover:bg-primary/90 text-white shadow-none transition-all"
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
