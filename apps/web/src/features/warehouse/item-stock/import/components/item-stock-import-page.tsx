import { useState } from "react";
import type { ResponseEnqueueItemStockImportDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { ArrowLeft } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { validateItemStockSearch } from "../../stock/stock-state";
import { useItemStockLocations } from "../../stock/use.stock";
import { IMPORT_RATE_LIMIT_MESSAGE, importUploadErrorMessage } from "../import-view";
import { useActionItemStockImport, useItemStockImportPreview, useItemStockImportStatus } from "../use.import";
import { useItemStockImportSearch } from "../use.import-search";
import { ImportLoadFailedAlert } from "./import-load-failed-alert";
import { ImportSteps } from "./import-steps";
import { ImportPreviewSection } from "./import-preview-section";
import { ImportUploadSection } from "./import-upload-section";
import { ImportProgressSection } from "./import-progress-section";
import { ImportResultSection } from "./import-result-section";

type ItemStockType = "fg" | "rm";

interface Props {
  type: ItemStockType;
}

// The list route types its search by the validated output, so the typed link names the defaults of an empty URL.
const LIST_SEARCH = validateItemStockSearch({});

/** The link back to the Daftar tab of the type. It is a page action, so it sits in the header at the right (DS-B02). */
function BackLink({ type }: { type: ItemStockType }) {
  return (
    <Button asChild variant="outline" size="sm" className="self-start sm:self-auto">
      {type === "fg" ? (
        <Link to="/warehouse/item-stock/fg" search={LIST_SEARCH}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          Kembali ke Daftar
        </Link>
      ) : (
        <Link to="/warehouse/item-stock/rm" search={LIST_SEARCH}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          Kembali ke Daftar
        </Link>
      )}
    </Button>
  );
}

/** The import wizard of one item type (ui.md → Import page, DS-F05). This part holds the header and step 1. */
export function ItemStockImportPage({ type }: Props) {
  const title = `Import Saldo Awal ${type.toUpperCase()}`;
  usePageTitle(title);

  const locations = useItemStockLocations(type);
  const { preview, template, execute } = useActionItemStockImport(type);
  // The import id lives in the URL, so a reload reads the preview again (AC76).
  const { importId, setImportId } = useItemStockImportSearch(type);
  const previewQuery = useItemStockImportPreview(type, importId);
  const [executeState, setExecuteState] = useState<ResponseEnqueueItemStockImportDTO | null>(null);
  const statusQuery = useItemStockImportStatus(type, executeState?.import_id ?? "");
  const setError = useSetAtom(errorAtom);
  // The Alert of a refused upload. Row errors never go here: they show in the preview table.
  const [message, setMessage] = useState<string | null>(null);

  const upload = async (file: File, location: string) => {
    setMessage(null);
    setExecuteState(null);
    // A new file drops the old preview first. A refused file leaves no import id in the URL.
    setImportId(undefined);
    try {
      const result = await preview.mutateAsync({ file, request: { location_slug: location } });
      setImportId(result.import_id);
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 429) {
        setError({ message: IMPORT_RATE_LIMIT_MESSAGE });
      } else {
        setMessage(importUploadErrorMessage(error));
      }
    }
  };

  const runImport = async () => {
    setMessage(null);
    try {
      setExecuteState(await execute.mutateAsync(importId));
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 429) {
        setError({ message: IMPORT_RATE_LIMIT_MESSAGE });
      } else if (error instanceof ApiClientError && error.status === 404) {
        setMessage("Pratinjau tidak ditemukan. Unggah file lagi.");
      } else if (error instanceof ApiClientError && error.status === 409) {
        setMessage("Import untuk gudang ini sedang berjalan. Coba lagi nanti.");
      } else if (error instanceof ApiClientError && apiErrorCode(error) === "IMPORT_NO_VALID_ROWS") {
        setMessage("Tidak ada baris yang valid untuk diimpor.");
      } else {
        setMessage("Import gagal dijalankan. Coba lagi.");
      }
    }
  };

  return (
    <section className="flex w-full flex-col gap-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        {!statusQuery.failed && <BackLink type={type} />}
      </header>
      <ImportSteps current={statusQuery.done || statusQuery.failed ? 4 : executeState ? 3 : importId ? 2 : 1} />
      {executeState && statusQuery.isLoading && (
        <div role="status" aria-label="Memuat status impor"><Skeleton className="h-24 w-full" /></div>
      )}
      {executeState && statusQuery.isError && (
        statusQuery.error instanceof ApiClientError && statusQuery.error.status === 429 ? (
          <Alert variant="destructive"><AlertDescription>{IMPORT_RATE_LIMIT_MESSAGE}</AlertDescription>
            <Button variant="outline" onClick={() => void statusQuery.refetch()}>Coba Lagi</Button></Alert>
        ) : statusQuery.error instanceof ApiClientError && statusQuery.error.status === 404 ? (
          <Alert variant="destructive">
            <AlertDescription>Status impor tidak ditemukan atau sudah kedaluwarsa.</AlertDescription>
          </Alert>
        ) : (
          <Alert>
            <AlertDescription>
              Status impor tidak dapat dimuat. Impor mungkin masih berjalan. Coba lagi untuk memeriksa hasilnya.
            </AlertDescription>
            <Button variant="outline" onClick={() => void statusQuery.refetch()}>Coba Lagi</Button>
          </Alert>
        )
      )}
      {executeState && statusQuery.data && !(statusQuery.done || statusQuery.failed) && (
        <ImportProgressSection status={statusQuery.data} />
      )}
      {executeState && statusQuery.data && (statusQuery.done || statusQuery.failed) && (
        <ImportResultSection status={statusQuery.data} backLink={statusQuery.failed ? <BackLink type={type} /> : undefined} />
      )}
      {!importId && locations.isError && (
        <ImportLoadFailedAlert title="Daftar gudang tidak dapat dimuat" onRetry={() => void locations.refetch()} />
      )}
      {message && (
        <Alert variant="destructive">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}
      {!importId && <ImportUploadSection
        locations={locations.data?.locations ?? []}
        pending={preview.isPending}
        locationsLoading={locations.isLoading}
        templatePending={template.isPending}
        onTemplate={() => template.mutate()}
        onFile={(file, location) => void upload(file, location)}
      />}
      {importId && !executeState && previewQuery.isLoading && (
        <div role="status" aria-label="Memuat pratinjau"><Skeleton className="h-24 w-full" /></div>
      )}
      {importId && !executeState && previewQuery.isError && (
        previewQuery.error instanceof ApiClientError && previewQuery.error.status === 404 ? (
          <Alert variant="destructive"><AlertDescription>Pratinjau tidak ditemukan. Unggah file lagi.</AlertDescription></Alert>
        ) : previewQuery.error instanceof ApiClientError && previewQuery.error.status === 429 ? (
          <Alert variant="destructive">
            <AlertDescription>{IMPORT_RATE_LIMIT_MESSAGE}</AlertDescription>
            <Button variant="outline" onClick={() => void previewQuery.refetch()}>Coba Lagi</Button>
          </Alert>
        ) : (
          <ImportLoadFailedAlert title="Pratinjau tidak dapat dimuat" onRetry={() => void previewQuery.refetch()} />
        )
      )}
      {importId && !executeState && previewQuery.data && (
        <ImportPreviewSection preview={previewQuery.data} pending={execute.isPending} onExecute={() => void runImport()} />
      )}
      {importId && !executeState && (
        <Button type="button" variant="outline" onClick={() => { setMessage(null); setImportId(undefined); }}>
          Unggah file lain
        </Button>
      )}
    </section>
  );
}
