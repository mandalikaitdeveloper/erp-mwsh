// apps/web/src/features/inventory/rm/stock/import/use.import.ts
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { invalidateRecipeBom } from "@/lib/recipe-bom-cache";
import { FetchError } from "@/lib/utils/error";
import { downloadTableReportCsv } from "@/lib/utils/table-report";
import { invalidateAllRMStockCaches } from "../use.stock";
import { rmStockImportQueries } from "./import.queries";
import * as rmStockImportService from "./import.service";
import type {
  ResponseRMStockImportDTO,
  ResponseEnqueueRMStockImportDTO,
  RequestExecuteRMStockImportDTO,
} from "@erp/shared/inventory/rm/stock/import/import.schema";

export function useRMStockImportActions() {
  const setNotif = useSetAtom(notificationAtom);
  const setError = useSetAtom(errorAtom);
  const qc = useQueryClient();

  const preview = useMutation<ResponseRMStockImportDTO, ApiClientError, File>({
    mutationKey: ["inventory.rm.stock.import", "preview"],
    mutationFn: (file) => rmStockImportService.preview(file),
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
    ResponseEnqueueRMStockImportDTO,
    ApiClientError,
    RequestExecuteRMStockImportDTO
  >({
    mutationKey: ["inventory.rm.stock.import", "execute"],
    mutationFn: (body) => rmStockImportService.execute(body),
    onSuccess: () =>
      setNotif({
        title: "Import Stok",
        message: "Import diproses di latar belakang",
      }),
    onError: (err) => FetchError(err, setError),
  });

  const downloadTemplate = useMutation<Blob, ApiClientError, void>({
    mutationKey: ["inventory.rm.stock.import", "template"],
    mutationFn: () => rmStockImportService.downloadTemplate(),
    onSuccess: (blob) => {
      downloadTableReportCsv(blob, "template-import-stok-rm.csv");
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
    invalidateRMStock: () =>
      Promise.all([invalidateAllRMStockCaches(qc), invalidateRecipeBom(qc)]),
  };
}

export function useRMStockImportPreview(importId: string) {
  return useQuery(rmStockImportQueries.preview(importId));
}

export function useRMStockImportStatus(importId: string) {
  const q = useQuery(rmStockImportQueries.status(importId));
  const done = q.data?.state === "completed";
  return {
    ...q,
    done,
    failed: q.data?.state === "failed",
    progress: q.data?.progress ?? 0,
    result: q.data?.result,
  };
}
