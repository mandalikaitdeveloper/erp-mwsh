import { useRef, type ChangeEvent } from "react";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { downloadBlob } from "@/lib/utils";
import type { IssuancePeriod } from "../../components/issuance-labels";
import type { ItemIssuanceType } from "../../issuance.service";
import { buildIssuanceImportTemplateCsv } from "../import-view";

interface ImportUploadSectionProps {
  type: ItemIssuanceType;
  period: IssuancePeriod;
  onPeriodChange: (period: IssuancePeriod) => void;
  /** The channel of a `SKU,QTY` file. Empty when none is picked. */
  channel: string;
  onChannelChange: (code: string) => void;
  /** The active channels: the options of the channel field and the columns of the multi template. */
  channels: ReadonlyArray<{ code: string; name: string }>;
  pending: boolean;
  onFile: (file: File) => void;
}

/** Step 1 of the import page: period, channel, template, and the CSV file (ui.md → Import page, BR8). */
export function ImportUploadSection({
  type, period, onPeriodChange, channel, onChannelChange, channels, pending, onFile,
}: ImportUploadSectionProps) {
  // The native file input stays hidden. The Pilih File button opens it (DS-N03).
  const inputRef = useRef<HTMLInputElement>(null);

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Clear the value, so that the same file can be picked again after an upload.
    event.target.value = "";
    if (file) onFile(file);
  };

  const download = (codes: readonly string[] | null) => {
    const name = codes === null ? "satu-channel" : "semua-channel";
    downloadBlob(new Blob([buildIssuanceImportTemplateCsv(codes)], { type: "text/csv;charset=utf-8" }), `template-import-issuance-${type}-${name}.csv`);
  };

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <h2 className="text-sm font-semibold text-foreground">1. Unggah</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label>Periode *</Label>
          <MonthPicker value={period} onChange={onPeriodChange} className="w-full" disabled={pending} max={latestClosedPeriod()} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="issuance-import-channel">Channel (untuk file SKU,QTY)</Label>
          <Select value={channel} onValueChange={onChannelChange} disabled={pending}>
            <SelectTrigger id="issuance-import-channel" aria-label="Channel" className="w-full">
              <SelectValue placeholder="Pilih Channel" />
            </SelectTrigger>
            <SelectContent>
              {channels.map((entry) => <SelectItem key={entry.code} value={entry.code}>{entry.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input ref={inputRef} type="file" hidden accept=".csv,text/csv" disabled={pending} aria-label="File CSV" onChange={onChange} />
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => inputRef.current?.click()}>
          Pilih File
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="sm">Unduh Template</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onSelect={() => download(null)}>Template Satu Channel</DropdownMenuItem>
            <DropdownMenuItem disabled={channels.length === 0} onSelect={() => download(channels.map((entry) => entry.code))}>
              Template Semua Channel
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {pending && <p className="text-sm text-muted-foreground">Memproses file...</p>}
    </section>
  );
}
