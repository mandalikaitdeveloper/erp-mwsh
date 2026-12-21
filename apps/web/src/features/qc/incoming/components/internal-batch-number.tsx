import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { useInternalBatchSuggestion } from "../use.incoming";
import { InternalBatchBadge } from "./internal-batch-badge";

/** What the number box shows of the suggestion read (BR57, BR58). */
export type InternalBatchSuggestionState = Pick<ReturnType<typeof useInternalBatchSuggestion>, "number" | "isSuccess" | "isError" | "isLoading" | "retry">;

type InternalBatchNumberProps = {
  /** The "Nomor tanpa batch" input of the caller: each dialog binds it to its own form and maps its own refusals. */
  field: ReactNode;
  suggestion: InternalBatchSuggestionState;
};

/**
 * "Nomor tanpa batch" of Terima Fisik and Ubah Terima Fisik (final-decision BR57, BR58, BR61): one field per Incoming, shown
 * while a line or a lot has "Tidak ada batch". It starts with the suggestion of the server; the warehouse may change it. A
 * failed read leaves the field to type in.
 */
export function InternalBatchNumber({ field, suggestion }: InternalBatchNumberProps) {
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-border bg-muted/20 p-2.5 sm:p-3">
      <div className="flex flex-col gap-1.5 md:flex-row md:items-start md:gap-3">
        <div className="w-full md:max-w-xs md:shrink-0">{field}</div>
        <p className="text-xs text-muted-foreground md:pt-6">Saran dari sistem; boleh diubah. Nomor tidak boleh sama dengan Incoming lain.</p>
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
      {suggestion.isSuccess && suggestion.number === null && <p className="text-xs text-muted-foreground">Ketik nomor tanpa batch.</p>}
    </div>
  );
}

type InternalBatchTextProps = {
  /** The internal batch number of the Incoming, or "" while the field is empty. */
  number: string;
};

/** The batch of a line or lot with "Tidak ada batch": the internal number with "Tanpa batch supplier" (BR60), or a hint while it is empty. */
export function InternalBatchText({ number }: InternalBatchTextProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="block text-[10px] font-extrabold uppercase text-muted-foreground">Batch</span>
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 text-sm">
        {number.trim() === ""
          ? <span className="text-muted-foreground">Nomor tanpa batch belum diisi</span>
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
