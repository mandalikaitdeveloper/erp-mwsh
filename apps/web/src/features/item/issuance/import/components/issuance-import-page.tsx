import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { checkItemIssuanceImportHeaders, type ResponseItemIssuanceImportPreviewDTO } from "@erp/shared/item/issuance/import/import.schema";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { usePageTitle } from "@/components/providers/page-title";
import { RMIssuanceDisabled } from "@/features/auth/components/rm-issuance-disabled";
import { useRmIssuanceEnabled } from "@/features/auth/use.auth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useItemIssuanceActiveChannels } from "@/features/item/issuance/use.issuance";
import { apiErrorCode, ApiClientError } from "@/lib/api";
import { ImportLoadFailedAlert } from "@/features/item/import/components/import-load-failed-alert";
import { ISSUANCE_LIST_SEARCH, ISSUANCE_TITLE, type IssuancePeriod } from "@/features/item/issuance/components/issuance-labels";
import type { ItemIssuanceType } from "@/features/item/issuance/issuance.service";
import { importExecutableCount, importFileHeaders, readFileHead } from "../import-view";
import {
  INVALID_CSV_FORMAT, useActionItemIssuanceImport, useItemIssuanceImportPreview, useItemIssuanceImportStatus,
} from "../use.import";
import { useIssuanceImportSearch } from "../use.import-search";
import { ImportExecuteSection } from "./import-execute-section";
import { ImportPreviewSection } from "./import-preview-section";
import { ImportProgressSection } from "./import-progress-section";
import { ImportUploadSection } from "./import-upload-section";

interface FileMessage {
  title: string;
  message: string;
}

const CHANNEL_REQUIRED: FileMessage = {
  title: "Channel belum dipilih",
  message: "File SKU,QTY butuh satu channel. Pilih channel, lalu pilih file lagi.",
};

/**
 * The import wizard of one issuance type (ui.md → Import page, BR8): period and file, preview, execute, progress.
 * While FG Forecast is active, the RM page is the info page and no hook runs (BR4, AC12). An RM import that was already started
 * keeps its read-only progress panel, and its final result stays until the user leaves the page (as the RM Issuance import).
 */
export function IssuanceImportPage({ type }: { type: ItemIssuanceType }) {
  const rmEnabled = useRmIssuanceEnabled();
  // The id of the started job lives here, so the panel outlives the flag turning false.
  const [submittedId, setSubmittedId] = useState("");
  const readOnly = type === "rm" && !rmEnabled;
  if (readOnly && submittedId === "") return <RMIssuanceDisabled title={`Import ${ISSUANCE_TITLE.rm}`} />;
  return <IssuanceImportScreen type={type} readOnly={readOnly} submittedId={submittedId} onSubmitted={setSubmittedId} />;
}

interface IssuanceImportScreenProps {
  type: ItemIssuanceType;
  /** The RM mode is off and a job was started: only the progress panel shows. */
  readOnly: boolean;
  submittedId: string;
  onSubmitted: (importId: string) => void;
}

/**
 * The file mode comes from its header row: a `SKU,QTY` file sends the chosen channel, a channel-column file sends none.
 */
function IssuanceImportScreen({ type, readOnly, submittedId, onSubmitted: setSubmittedId }: IssuanceImportScreenProps) {
  usePageTitle(`Import ${ISSUANCE_TITLE[type]}`);

  const { preview, execute } = useActionItemIssuanceImport(type);
  const channels = useItemIssuanceActiveChannels();
  const [period, setPeriod] = useState<IssuancePeriod>(() => latestClosedPeriod());
  const [channel, setChannel] = useState("");
  const [fileMessage, setFileMessage] = useState<FileMessage | null>(null);
  // True from the pick of a file until its preview settles: reading the header and the preview request.
  const [processing, setProcessing] = useState(false);
  const busy = processing || preview.isPending;
  // The preview of this page's own upload. After a reload, the GET preview of the URL import id loads it.
  const [uploaded, setUploaded] = useState<ResponseItemIssuanceImportPreviewDTO | null>(null);
  const { importId: urlImportId, setImportId } = useIssuanceImportSearch(type);
  const reloaded = useItemIssuanceImportPreview(type, uploaded ? "" : urlImportId);
  const previewData = uploaded ?? reloaded.data ?? null;
  // The status poll stays idle until the import id of a started job is set.
  const status = useItemIssuanceImportStatus(type, submittedId);

  const channelOptions = channels.options.map((option) => ({ code: String(option.value), name: option.label }));

  const onFile = async (file: File) => {
    // The upload state starts at once: the old preview goes away and its import id leaves the URL (FU04).
    setProcessing(true);
    setSubmittedId("");
    setFileMessage(null);
    setUploaded(null);
    setImportId(undefined);
    try {
      // A header the contract refuses is sent as it is: the API answers with the message that names the column.
      const check = checkItemIssuanceImportHeaders(importFileHeaders(await readFileHead(file)));
      const single = "mode" in check && check.mode === "single";
      if (single && channel === "") {
        setFileMessage(CHANNEL_REQUIRED);
        return;
      }
      const result = await preview.mutateAsync({
        file,
        request: { year: period.year, month: period.month, ...(single ? { channel_code: channel } : {}) },
      });
      setUploaded(result);
      setImportId(result.import_id);
    } catch (error) {
      // The hook shows a toast for every other failure.
      if (error instanceof ApiClientError && apiErrorCode(error) === INVALID_CSV_FORMAT) {
        setFileMessage({ title: "File ditolak", message: error.message });
      }
    } finally {
      setProcessing(false);
    }
  };

  const onExecute = async () => {
    if (!previewData) return;
    try {
      await execute.mutateAsync(previewData.import_id);
      setSubmittedId(previewData.import_id);
    } catch {
      // The hook shows the error toast.
    }
  };

  const canExecute = !busy && previewData !== null && submittedId === "" && importExecutableCount(previewData) > 0;

  return (
    <section className="grid gap-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{`Import ${ISSUANCE_TITLE[type]}`}</h1>
        <Button variant="outline" size="sm" asChild>
          {type === "fg"
            ? <Link to="/item/issuance/fg" search={ISSUANCE_LIST_SEARCH}>Kembali</Link>
            : <Link to="/item/issuance/rm" search={ISSUANCE_LIST_SEARCH}>Kembali</Link>}
        </Button>
      </header>
      {!readOnly && (
        <>
          <ImportUploadSection
            type={type}
            period={period}
            onPeriodChange={setPeriod}
            channel={channel}
            onChannelChange={setChannel}
            channels={channelOptions}
            pending={busy}
            onFile={(file) => void onFile(file)}
          />
          {fileMessage && (
            <Alert variant="destructive">
              <AlertTitle>{fileMessage.title}</AlertTitle>
              <AlertDescription>{fileMessage.message}</AlertDescription>
            </Alert>
          )}
          {!busy && !uploaded && reloaded.isError && (
            <ImportLoadFailedAlert title="Pratinjau tidak dapat dimuat" onRetry={() => void reloaded.refetch()} />
          )}
          {!busy && previewData && (
            <>
              <ImportPreviewSection key={previewData.import_id} preview={previewData} />
              <ImportExecuteSection type={type} canExecute={canExecute} pending={execute.isPending} onExecute={() => void onExecute()} />
            </>
          )}
        </>
      )}
      {submittedId && status.data && <ImportProgressSection type={type} status={status.data} />}
      {submittedId && status.isError && (
        <ImportLoadFailedAlert title="Status import tidak dapat dimuat" onRetry={() => void status.refetch()} />
      )}
    </section>
  );
}
