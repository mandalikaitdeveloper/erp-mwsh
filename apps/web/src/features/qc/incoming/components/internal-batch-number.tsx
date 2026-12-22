import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { useInternalBatchSuggestion } from "../use.incoming";
import { InternalBatchBadge } from "./internal-batch-badge";

/** What the number box shows of the suggestion read (BR57, BR58). */
export type InternalBatchSuggestionState = Pick<ReturnType<typeof useInternalBatchSuggestion>, "number" | "isSuccess" | "isError" | "isLoading" | "retry">;

type InternalBatchNumberProps = {
  /** The "Nomor internal" input of the caller: each dialog binds it to its own form and maps its own refusals. */
  field: ReactNode;
  suggestion: InternalBatchSuggestionState;
  /** Terima Fisik: the hint stands beside the field from md. Ubah Terima Fisik keeps one column. */
  compact?: boolean;
};

/**
 * "Nomor internal" of Terima Fisik and Ubah Terima Fisik (final-decision BR57, BR58, BR61, BR64): one field per Incoming, shown
 * while a line or a lot has "Tidak ada batch", or while "Tidak ada nomor SJ" is checked. It starts with the suggestion of the
 * server; the warehouse may change it. A failed read leaves the field to type in.
 */
export function InternalBatchNumber({ field, suggestion, compact = false }: InternalBatchNumberProps) {
  return (
    <div className={cn("flex flex-col gap-1.5 rounded-md border border-border p-3", compact && "bg-muted/20 max-sm:p-2.5")}>
      <div className={cn("flex flex-col gap-1.5", compact && "md:flex-row md:items-start md:gap-3")}>
        <div className={cn("w-full", compact && "md:max-w-xs md:shrink-0")}>{field}</div>
        <p className={cn("text-xs text-muted-foreground", compact && "md:pt-6")}>Saran dari sistem; boleh diubah. Nomor tidak boleh sama dengan Incoming lain.</p>
      </div>
      {suggestion.isLoading && <p role="status" className="text-xs text-muted-foreground">Memuat saran nomor...</p>}
      {suggestion.isError && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs text-destructive">Saran nomor gagal dimuat.</p>
          <Button type="button" variant="outline" size="sm" className="max-sm:h-11" disabled={suggestion.isLoading} onClick={suggestion.retry}>
            Coba Lagi
          </Button>
        </div>
      )}
      {suggestion.isSuccess && suggestion.number === null && <p className="text-xs text-muted-foreground">Ketik nomor internal.</p>}
    </div>
  );
}

/** The text of an empty "Nomor internal" where a line, a lot, or the Surat Jalan shows the number (ui.md). */
export const INTERNAL_NUMBER_EMPTY_MESSAGE = "Nomor internal belum diisi";

type InternalBatchTextProps = {
  /** The internal batch number of the Incoming, or "" while the field is empty. */
  number: string;
  /** Terima Fisik: the text has the height of the inputs in its row. */
  compact?: boolean;
};

/** The batch of a line or lot with "Tidak ada batch": the internal number with "Tanpa batch supplier" (BR60), or a hint while it is empty. */
export function InternalBatchText({ number, compact = false }: InternalBatchTextProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">Batch</span>
      <div className={cn("flex flex-wrap items-center gap-1.5 text-sm", compact && "min-h-9")}>
        {number.trim() === ""
          ? <span className="text-muted-foreground">{INTERNAL_NUMBER_EMPTY_MESSAGE}</span>
          : (
            <>
              {/* I17 keeps inner spaces, so a run of spaces shows as typed (BR60). */}
              <strong className="whitespace-pre-wrap break-all">{number}</strong>
              <InternalBatchBadge />
            </>
          )}
      </div>
    </div>
  );
}
