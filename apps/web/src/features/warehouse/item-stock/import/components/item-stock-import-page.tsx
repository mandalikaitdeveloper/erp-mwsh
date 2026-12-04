import { useState } from "react";
import type { ResponseEnqueueItemStockImportDTO } from "@erp/shared/warehouse/item-stock/import/import.schema";
import { Link } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { ArrowLeft } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { validateItemStockSearch } from "@/features/warehouse/item-stock/stock/stock-state";
import { useItemStockLocations } from "@/features/warehouse/item-stock/stock/use.stock";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { errorAtom } from "@/shared/store";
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

const STATUS_UNCERTAIN_TEXT =
  "Status impor tidak dapat dimuat. Impor mungkin masih berjalan. Coba lagi untuk memeriksa hasilnya.";
// The retry button sits inside the description: the Alert grid has no column for a direct child (DS-C08).
const ALERT_ROW_CLASS = "flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between";

const isApiStatus = (error: unknown, status: number) => error instanceof ApiClientError && error.status === status;

/** The link back to the Daftar tab of the type. It is a page action, so it sits in the header at the right (DS-B02). */
function BackLink({ type }: Props) {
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

interface RetryAlertProps {
  variant: "destructive" | "warning";
  text: string;
  onRetry: () => void;
}

/** A section status with its retry action (DS-M01: the status of a section is an Alert). */
function RetryAlert({ variant, text, onRetry }: RetryAlertProps) {
  return (
    <Alert variant={variant}>
      <AlertDescription className={ALERT_ROW_CLASS}>
        <span>{text}</span>
        <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={onRetry}>
          Coba Lagi
        </Button>
      </AlertDescription>
    </Alert>
  );
}

interface StatusErrorProps {
  error: unknown;
  onRetry: () => void;
}

/** The status poll failed. A lost answer is an uncertain outcome (DS-M07): the job may still run. */
function StatusErrorAlert({ error, onRetry }: StatusErrorProps) {
  if (isApiStatus(error, 429)) {
    return <RetryAlert variant="destructive" text={IMPORT_RATE_LIMIT_MESSAGE} onRetry={onRetry} />;
  }
  if (isApiStatus(error, 404)) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Status impor tidak ditemukan atau sudah kedaluwarsa.</AlertDescription>
      </Alert>
    );
  }
  return <RetryAlert variant="warning" text={STATUS_UNCERTAIN_TEXT} onRetry={onRetry} />;
}

/** The preview reload failed. */
function PreviewErrorAlert({ error, onRetry }: StatusErrorProps) {
  if (isApiStatus(error, 404)) {
    return (
      <Alert variant="destructive">
        <AlertDescription>Pratinjau tidak ditemukan. Unggah file lagi.</AlertDescription>
      </Alert>
    );
  }
  if (isApiStatus(error, 429)) {
    return <RetryAlert variant="destructive" text={IMPORT_RATE_LIMIT_MESSAGE} onRetry={onRetry} />;
  }
  return <ImportLoadFailedAlert title="Pratinjau tidak dapat dimuat" onRetry={onRetry} />;
}

/**
 * The import wizard of one item type (ui.md → Import page, DS-F05).
 * Step 1 uploads a file, step 2 shows its preview, step 3 follows the job, and step 4 shows the result.
 */
export function ItemStockImportPage({ type }: Props) {
  const title = `Import Saldo Awal ${type.toUpperCase()}`;
  usePageTitle(title);

  const locations = useItemStockLocations(type);
  const { preview, template, execute } = useActionItemStockImport(type);
  // The import id lives in the URL, so a reload reads the preview again (AC76).
  const { importId, setImportId } = useItemStockImportSearch(type);
  const previewQuery = useItemStockImportPreview(type, importId);
  const [started, setStarted] = useState<ResponseEnqueueItemStockImportDTO | null>(null);
  // A started job counts only while the URL still holds its import id.
  const activeExecute = started && started.import_id === importId ? started : null;
  const statusQuery = useItemStockImportStatus(type, activeExecute?.import_id ?? "");
  const statusDone = Boolean(activeExecute) && statusQuery.done;
  const statusFailed = Boolean(activeExecute) && statusQuery.failed;
  const setError = useSetAtom(errorAtom);
  // The Alert of a refused upload. Row errors never go here: they show in the preview table.
  const [message, setMessage] = useState<string | null>(null);

  const step = statusDone || statusFailed ? 4 : activeExecute ? 3 : importId ? 2 : 1;

  const upload = async (file: File, location: string) => {
    setMessage(null);
    setStarted(null);
    // A new file drops the old preview first. A refused file leaves no import id in the URL.
    setImportId(undefined);
    try {
      const result = await preview.mutateAsync({ file, request: { location_slug: location } });
      setImportId(result.import_id);
    } catch (error) {
      if (isApiStatus(error, 429)) {
        setError({ message: IMPORT_RATE_LIMIT_MESSAGE });
      } else {
        setMessage(importUploadErrorMessage(error));
      }
    }
  };

  const runImport = async () => {
    setMessage(null);
    try {
      setStarted(await execute.mutateAsync(importId));
    } catch (error) {
      if (isApiStatus(error, 429)) {
        setError({ message: IMPORT_RATE_LIMIT_MESSAGE });
      } else if (isApiStatus(error, 404)) {
        setMessage("Pratinjau tidak ditemukan. Unggah file lagi.");
      } else if (error instanceof ApiClientError && error.status === 409 && apiErrorCode(error) === "STOCK_WAREHOUSE_FROZEN") {
        setMessage(error.message);
      } else if (isApiStatus(error, 409)) {
        setMessage("Import untuk gudang ini sedang berjalan. Coba lagi nanti.");
      } else if (error instanceof ApiClientError && apiErrorCode(error) === "IMPORT_NO_VALID_ROWS") {
        setMessage("Tidak ada baris yang valid untuk diimpor.");
      } else {
        setMessage("Import gagal dijalankan. Coba lagi.");
      }
    }
  };

  const resetPreview = () => {
    setMessage(null);
    setImportId(undefined);
  };

  return (
    <section className="flex w-full flex-col gap-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        {!statusFailed && <BackLink type={type} />}
      </header>
      <ImportSteps current={step} />
      {activeExecute && statusQuery.isLoading && (
        <div role="status" aria-label="Memuat status impor">
          <Skeleton className="h-24 w-full" />
        </div>
      )}
      {activeExecute && statusQuery.isError && (
        <StatusErrorAlert error={statusQuery.error} onRetry={() => void statusQuery.refetch()} />
      )}
      {activeExecute && statusQuery.data && !(statusDone || statusFailed) && (
        <ImportProgressSection status={statusQuery.data} />
      )}
      {activeExecute && statusQuery.data && (statusDone || statusFailed) && (
        <ImportResultSection
          status={statusQuery.data}
          backLink={statusFailed ? <BackLink type={type} /> : undefined}
        />
      )}
      {!importId && locations.isError && (
        <ImportLoadFailedAlert title="Daftar gudang tidak dapat dimuat" onRetry={() => void locations.refetch()} />
      )}
      {message && (
        <Alert variant="destructive">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}
      {!importId && (
        <ImportUploadSection
          locations={locations.data?.locations ?? []}
          pending={preview.isPending}
          locationsLoading={locations.isLoading}
          locationsError={locations.isError}
          templatePending={template.isPending}
          onTemplate={() => template.mutate()}
          onFile={(file, location) => void upload(file, location)}
        />
      )}
      {importId && !activeExecute && previewQuery.isLoading && (
        <div role="status" aria-label="Memuat pratinjau">
          <Skeleton className="h-24 w-full" />
        </div>
      )}
      {importId && !activeExecute && previewQuery.isError && (
        <PreviewErrorAlert error={previewQuery.error} onRetry={() => void previewQuery.refetch()} />
      )}
      {importId && !activeExecute && previewQuery.data && (
        <ImportPreviewSection
          preview={previewQuery.data}
          pending={execute.isPending}
          onExecute={() => void runImport()}
        />
      )}
      {importId && !activeExecute && (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          disabled={execute.isPending}
          onClick={resetPreview}
        >
          Unggah file lain
        </Button>
      )}
    </section>
  );
}
