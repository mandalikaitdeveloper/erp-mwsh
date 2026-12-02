import { useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  RequestPreviewItemStockImportSchema,
  type RequestPreviewItemStockImportDTO,
} from "@erp/shared/warehouse/item-stock/import/import.schema";
import type { ResponseItemStockLocationsDTO } from "@erp/shared/warehouse/item-stock/stock/stock.schema";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";

interface Props {
  locations: ResponseItemStockLocationsDTO["locations"];
  pending: boolean;
  locationsLoading?: boolean;
  /** The Warehouse lookup failed. The page shows its own alert, so this section says nothing about it. */
  locationsError?: boolean;
  templatePending?: boolean;
  onFile: (file: File, location: string) => void;
  onTemplate: () => void;
}

/** Step 1 of the import page: pick the Warehouse, download the template, upload a CSV file (AC64, AC73). */
export function ImportUploadSection({
  locations,
  pending,
  locationsLoading,
  locationsError,
  templatePending,
  onFile,
  onTemplate,
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const form = useForm<RequestPreviewItemStockImportDTO>({
    resolver: zodResolver(RequestPreviewItemStockImportSchema),
    defaultValues: { location_slug: "" },
  });
  // No live STANDARD Warehouse: the select says so and the file picker stays closed (ui.md → States).
  // A failed lookup is not "no Warehouse": the select stays closed and the page alert names the failure.
  const noLocation = !locationsLoading && !locationsError && locations.length === 0;
  const locationClosed = noLocation || Boolean(locationsError);
  const location = form.watch("location_slug");

  // The file picker opens only after the Warehouse field passes its check.
  const openFilePicker = async () => {
    if (await form.trigger("location_slug")) input.current?.click();
  };

  return (
    <Form methods={form} className="grid gap-3">
      <div className="flex flex-wrap items-end gap-3">
        {/* A fixed width: the select sits in a flex row with two buttons (L388). */}
        <div className="w-56">
          <SelectForm
            name="location_slug"
            label="Gudang"
            required
            placeholder={noLocation ? "Belum ada gudang untuk stok" : "Pilih Gudang"}
            options={locations.map(({ slug, name }) => ({ value: slug, label: name }))}
            error={form.formState.errors.location_slug}
            isLoading={locationsLoading}
            disabled={pending || locationClosed}
          />
        </div>
        <Button type="button" variant="outline" onClick={onTemplate} disabled={pending || templatePending}>
          {templatePending ? "Mengunduh..." : "Unduh Template"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void openFilePicker()}
          disabled={pending || locationClosed || !location}
        >
          Pilih File
        </Button>
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          aria-label="File CSV"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Clear the value, so that the same file can be picked again after an upload.
            event.target.value = "";
            if (file) onFile(file, form.getValues("location_slug"));
          }}
        />
      </div>
      <div className="text-sm text-muted-foreground">
        <p>Kolom QTY: jumlah tanpa pemisah ribuan. Desimal boleh pakai titik atau koma.</p>
        <p>RM maksimal 2 angka di belakang pemisah. FG bilangan bulat. Contoh: 12, 2,5, 2.5</p>
        <p>Pemisah kolom: koma atau titik koma. Di file berkoma, tulis desimal koma pakai tanda kutip: "2,5".</p>
      </div>
      {pending && <p className="text-sm text-muted-foreground">Memproses file...</p>}
    </Form>
  );
}
