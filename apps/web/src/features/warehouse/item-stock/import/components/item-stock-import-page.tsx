import { useState } from "react";
import { useSetAtom } from "jotai";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { useItemStockLocations } from "../../stock/use.stock";
import { useActionItemStockImport } from "../use.import";
import { ImportLoadFailedAlert } from "./import-load-failed-alert";
import { ImportSteps } from "./import-steps";
import { ImportUploadSection } from "./import-upload-section";

export function ItemStockImportPage({ type, setImportId }: {
  type: "fg" | "rm";
  setImportId?: (id: string | undefined) => void;
}) {
  const title = `Import Saldo Awal ${type.toUpperCase()}`;
  usePageTitle(title);
  const locations = useItemStockLocations(type);
  const { preview, template } = useActionItemStockImport(type);
  const setError = useSetAtom(errorAtom);
  const [message, setMessage] = useState<string | null>(null);
  const upload = async (file: File, location: string) => {
    setMessage(null);
    try {
      const result = await preview.mutateAsync({ file, request: { location_slug: location } });
      setImportId?.(result.import_id);
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 429) {
        setError({ message: "Terlalu banyak permintaan impor. Tunggu sebentar, lalu coba lagi." });
      } else if (error instanceof ApiClientError) {
        setMessage(apiErrorCode(error) === "IMPORT_FILE_INVALID"
          ? 'File CSV tidak valid. Di file berkoma, tulis desimal koma pakai tanda kutip: "2,5". Atau simpan file dengan pemisah titik koma.'
          : error.message);
      } else setMessage("File gagal diunggah. Coba lagi.");
    }
  };
  return <section className="flex w-full flex-col gap-5">
    <h1 className="text-2xl font-bold">{title}</h1>
    <ImportSteps />
    {locations.isError && <ImportLoadFailedAlert message="Daftar gudang gagal dimuat." onRetry={() => void locations.refetch()} />}
    {message && <Alert variant="destructive"><AlertDescription>{message}</AlertDescription></Alert>}
    <ImportUploadSection locations={locations.data?.locations ?? []} pending={preview.isPending} locationsLoading={locations.isLoading}
      onTemplate={() => template.mutate()} onFile={(file, location) => void upload(file, location)} />
  </section>;
}
