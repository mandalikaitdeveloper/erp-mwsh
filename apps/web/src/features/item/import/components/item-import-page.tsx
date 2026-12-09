import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { usePageTitle } from "@/components/providers/page-title";
import { Button } from "@/components/ui/button";
import type { ItemImportPreviewResponseDTO } from "@erp/shared/item/import/import.schema";
import { validateItemListSearch } from "@/features/item/item-search";
import { ITEM_ENTITY_LABEL, type ItemListType } from "@/features/item/components/item-labels";
import { importWritableCount } from "../import-view";
import type { ItemImportMode } from "../import.service";
import { useActionItemImport, useItemImportPreview, useItemImportStatus } from "../use.import";
import { useItemImportSearch } from "../use.import-search";
import { ImportExecuteSection } from "./import-execute-section";
import { ImportLoadFailedAlert } from "./import-load-failed-alert";
import { ImportPreviewSection } from "./import-preview-section";
import { ImportProgressSection } from "./import-progress-section";
import { ImportUploadSection } from "./import-upload-section";

/** The import wizard of one item type (ui.md → Import page): upload, preview, execute, progress. */
export function ItemImportPage({ type }: { type: ItemListType }) {
  const title = `Import ${ITEM_ENTITY_LABEL[type]}`;
  usePageTitle(title);

  const { preview, execute } = useActionItemImport(type);
  // The preview of this page's own upload. After a reload, the GET preview of the URL import id loads it.
  const [uploaded, setUploaded] = useState<ItemImportPreviewResponseDTO | null>(null);
  const { importId: urlImportId, setImportId } = useItemImportSearch(type);
  const reloaded = useItemImportPreview(type, uploaded ? "" : urlImportId);
  const previewData = uploaded ?? reloaded.data ?? null;
  const [mode, setMode] = useState<ItemImportMode>("update");
  // The import id of the job that was started. The status poll stays idle until it is set.
  const [submittedId, setSubmittedId] = useState("");
  const status = useItemImportStatus(type, submittedId);

  const onFile = async (file: File) => {
    setSubmittedId("");
    try {
      const result = await preview.mutateAsync(file);
      setUploaded(result);
      setImportId(result.import_id);
    } catch {
      // The hook shows the error toast.
      setUploaded(null);
      setImportId(undefined);
    }
  };

  const onExecute = async () => {
    if (!previewData) return;
    try {
      await execute.mutateAsync({ importId: previewData.import_id, mode });
      setSubmittedId(previewData.import_id);
    } catch {
      // The hook shows the error toast.
    }
  };

  const canExecute = previewData !== null && importWritableCount(previewData, mode) > 0;

  return (
    <section className="grid gap-4 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
        <Button variant="outline" size="sm" asChild>
          <Link to={type === "fg" ? "/item/fg" : "/item/rm"} search={validateItemListSearch({})}>Kembali</Link>
        </Button>
      </header>
      <ImportUploadSection type={type} pending={preview.isPending} onFile={onFile} />
      {!uploaded && reloaded.isError && (
        <ImportLoadFailedAlert title="Pratinjau tidak dapat dimuat" onRetry={() => void reloaded.refetch()} />
      )}
      {previewData && (
        <>
          <ImportPreviewSection rows={previewData.rows} mode={mode} />
          <ImportExecuteSection
            type={type}
            mode={mode}
            onModeChange={setMode}
            canExecute={canExecute}
            pending={execute.isPending}
            onExecute={onExecute}
          />
        </>
      )}
      {submittedId && status.data && <ImportProgressSection type={type} status={status.data} />}
      {submittedId && status.isError && (
        <ImportLoadFailedAlert title="Status import tidak dapat dimuat" onRetry={() => void status.refetch()} />
      )}
    </section>
  );
}
