// apps/web/src/features/inventory/fg/stock/import/use.import.ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { invalidateRecipeBom } from "@/lib/recipe-bom-cache";
import { FetchError } from "@/lib/utils/error";
import { downloadTableReportCsv } from "@/lib/utils/table-report";
import { invalidateAllFGStockCaches } from "../reject/use.reject";
import { fgStockImportQueries } from "./import.queries";
import * as fgStockImportService from "./import.service";
import type {
  ResponseFGStockImportDTO,
  ResponseEnqueueFGStockImportDTO,
  RequestExecuteFGStockImportDTO,
} from "@erp/shared/inventory/fg/stock/import/import.schema";

export function useFGStockImportActions() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const qc = useQueryClient();

  const preview = useMutation<ResponseFGStockImportDTO, ApiClientError, File>({
    mutationKey: ["inventory.fg.stock.import", "preview"],
    mutationFn: (file) => fgStockImportService.preview(file),
    onSuccess: (r) =>
      setNotif({
        title: "Preview Import Stok",
        message: `${r.valid}/${r.total} baris valid`,
      }),
    onError: (err) => {
      if (err.status === 413) {
        setError({ message: "Gagal: File melebihi batas maksimum baris (5000 baris)." });
      } else {
        FetchError(err, setError);
      }
    },
  });

  const execute = useMutation<
    ResponseEnqueueFGStockImportDTO,
    ApiClientError,
    RequestExecuteFGStockImportDTO
  >({
    mutationKey: ["inventory.fg.stock.import", "execute"],
    mutationFn: (body) => fgStockImportService.execute(body),
    onSuccess: () =>
      setNotif({
        title: "Import Stok",
        message: "Import diproses di latar belakang",
      }),
    onError: (err) => FetchError(err, setError),
  });

  const downloadTemplate = useMutation<Blob, ApiClientError, void>({
    mutationKey: ["inventory.fg.stock.import", "template"],
    mutationFn: () => fgStockImportService.downloadTemplate(),
    onSuccess: (blob) => {
      downloadTableReportCsv(blob, "template-import-stok-fg.csv");
      setNotif({
        title: "Template Import Stok",
        message: "Template berhasil diunduh",
      });
    },
    onError: (err) => FetchError(err, setError),
  });

  return {
    preview,
    execute,
    downloadTemplate,
    invalidateFGStock: () =>
      Promise.all([invalidateAllFGStockCaches(qc), invalidateRecipeBom(qc)]),
  };
}

export function useFGStockImportPreview(importId: string) {
  return useQuery(fgStockImportQueries.preview(importId));
}

export function useFGStockImportStatus(importId: string) {
  const q = useQuery(fgStockImportQueries.status(importId));
  const done = q.data?.state === "completed";
  return {
    ...q,
    done,
    failed: q.data?.state === "failed",
    progress: q.data?.progress ?? 0,
    result: q.data?.result,
  };
}
