import { useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { RequestPreviewItemStockImportSchema, type RequestPreviewItemStockImportDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { SelectForm } from "@/components/ui/form/select";

interface Props {
  locations: { slug: string; name: string }[];
  pending: boolean;
  locationsLoading?: boolean;
  onFile: (file: File, location: string) => void;
  onTemplate: () => void;
}

export function ImportUploadSection({ locations, pending, locationsLoading, onFile, onTemplate }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const form = useForm<RequestPreviewItemStockImportDTO>({
    resolver: zodResolver(RequestPreviewItemStockImportSchema),
    defaultValues: { location_slug: "" },
  });
  return <Form methods={form} className="grid gap-3">
    <div className="flex flex-wrap items-end gap-3">
      <div className="w-56">
        <SelectForm name="location_slug" label="Gudang" required placeholder="Pilih Gudang"
          options={locations.map(({ slug, name }) => ({ value: slug, label: name }))}
          error={form.formState.errors.location_slug} isLoading={locationsLoading} disabled={pending} />
      </div>
      <Button type="button" variant="outline" onClick={onTemplate} disabled={pending}>Unduh Template</Button>
      <Button type="button" variant="outline" disabled={pending}
        onClick={() => void form.trigger("location_slug").then((valid) => { if (valid) input.current?.click(); })}>
        Pilih File
      </Button>
      <input ref={input} type="file" accept=".csv,text/csv" className="hidden" aria-label="File CSV"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file, form.getValues("location_slug"));
        }} />
    </div>
    <div className="text-sm text-muted-foreground">
      <p>Kolom QTY: jumlah tanpa pemisah ribuan. Desimal boleh pakai titik atau koma.</p>
      <p>RM maksimal 2 angka di belakang pemisah. FG bilangan bulat. Contoh: 12, 2,5, 2.5</p>
      <p>Pemisah kolom: koma atau titik koma. Di file berkoma, tulis desimal koma pakai tanda kutip: "2,5".</p>
    </div>
    {pending && <p>Memproses file...</p>}
  </Form>;
}
