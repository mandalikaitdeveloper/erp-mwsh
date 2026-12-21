import type { UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { InputForm } from "@/components/ui/form/input";
import type { useInternalBatchSuggestion } from "../use.incoming";
import type { ReceiveFormValues } from "./receive-item";

/**
 * "Nomor tanpa batch" of Terima Fisik (final-decision BR57, BR58): one field per receipt, shown while a line has "Tidak ada
 * batch". It starts with the suggestion of the server; the warehouse may change it. A failed read leaves the field to type in.
 */
export function ReceiveInternalBatch({ form, suggestion }: {
  form: UseFormReturn<ReceiveFormValues>;
  suggestion: Pick<ReturnType<typeof useInternalBatchSuggestion>, "number" | "isSuccess" | "isError" | "isLoading" | "retry">;
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-border p-3">
      <InputForm name="internal_batch_number" control={form.control} label="Nomor tanpa batch" required autoComplete="off" />
      <p className="text-xs text-muted-foreground">Saran dari sistem; boleh diubah. Nomor tidak boleh sama dengan Incoming lain.</p>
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
