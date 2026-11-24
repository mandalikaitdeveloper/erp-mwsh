import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import {
    DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS,
    RequestDiscontinueMaterialReportSchema,
    type QueryDiscontinueMaterialDTO,
    type RequestDiscontinueMaterialReportDTO,
    type RequestDiscontinueWorkOrderSaveDTO,
    type ResponseDiscontinueWorkOrderSaveDTO,
} from "@erp/shared/forecast/discontinue/discontinue.schema";
import { ApiClientError } from "@/lib/api";
import { printHtmlInHost } from "@/lib/utils/print-host";
import { downloadTableReportCsv } from "@/lib/utils/table-report";
import { errorAtom, notificationAtom } from "@/shared/store";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { discontinueSignOffQueries } from "./sign-off/sign-off.queries";
import { DISCONTINUE_KEY, discontinueQueries } from "./discontinue.queries";
import { renderDiscontinuePrintHtml } from "./discontinue-print";
import * as discontinueService from "./discontinue.service";

type ReportColumnKey = (typeof DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS)[number];

const REPORT_FILENAME = "discontinue-material.csv";

const isReportColumn = (id: string): id is ReportColumnKey => DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS.some((key) => key === id);

// 1. READ — a null input keeps the query idle (inactive tab)
export const useDiscontinueMaterials = (params: QueryDiscontinueMaterialDTO | null) => useQuery(discontinueQueries.materialList(params));

const describeSave = (result: ResponseDiscontinueWorkOrderSaveDTO): string => {
    const counts = `${result.created} dibuat, ${result.updated} diperbarui, ${result.deleted} dihapus, ${result.skipped.length} dilewati`;
    return result.replayed ? `Permintaan ini sudah tersimpan sebelumnya. ${counts}` : counts;
};

// 2. ACTION — Work Order save with the idempotency key lifecycle (FS10): one key per dialog open,
// the same key on a retry of the same payload, a new key when the payload changes or after success.
export function useActionDiscontinueWorkOrderSave(open: boolean) {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());
    const prevOpenRef = useRef(open);
    const lastPayloadKeyRef = useRef<string | null>(null);

    const resetIdempotencyKey = useCallback(() => {
        setIdempotencyKey(crypto.randomUUID());
        lastPayloadKeyRef.current = null;
    }, []);

    useEffect(() => {
        if (open && !prevOpenRef.current) resetIdempotencyKey();
        prevOpenRef.current = open;
    }, [open, resetIdempotencyKey]);

    return useMutation<ResponseDiscontinueWorkOrderSaveDTO, ApiClientError, Omit<RequestDiscontinueWorkOrderSaveDTO, "idempotency_key">>({
        mutationKey: [DISCONTINUE_KEY, "work-order", "save"],
        mutationFn: (body) => {
            const payloadKey = JSON.stringify({ month: body.month, year: body.year });
            let activeKey = idempotencyKey;
            if (lastPayloadKeyRef.current !== null && lastPayloadKeyRef.current !== payloadKey) {
                activeKey = crypto.randomUUID();
                setIdempotencyKey(activeKey);
            }
            lastPayloadKeyRef.current = payloadKey;
            return discontinueService.saveWorkOrders({ ...body, idempotency_key: activeKey });
        },
        onSuccess: (result) => {
            setNotif({ title: "Work Order Discontinue", message: describeSave(result) });
            resetIdempotencyKey();
            // The saved Work Orders show in the PO Candidate list.
            void qc.invalidateQueries({ queryKey: [DISCONTINUE_KEY], type: "all" });
            void qc.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" });
        },
        onError: (error) => setError({ message: error.message || "Gagal menyimpan Work Order Discontinue" }),
    });
}

// 3. REPORT — CSV only: the contract has no print endpoint, so `useActionTableReport` does not fit.
type ReportOptions = {
    scope: "ALL" | "SELECTED";
    query: QueryDiscontinueMaterialDTO;
    columnIds: readonly string[];
    selectedSlugs: readonly string[];
};

export function buildDiscontinueMaterialReportRequest(options: ReportOptions): RequestDiscontinueMaterialReportDTO {
    const { page: _page, take: _take, ...query } = options.query;
    const columns = [...new Set(options.columnIds.filter(isReportColumn))];
    if (!columns.length) throw new Error("Pilih minimal satu kolom laporan");
    return RequestDiscontinueMaterialReportSchema.parse({
        scope: options.scope,
        query,
        columns,
        ...(options.scope === "SELECTED" ? { selected_ids: [...new Set(options.selectedSlugs)] } : {}),
    });
}

export function useActionDiscontinueMaterialReport() {
    const setError = useSetAtom(errorAtom);
    const setNotif = useSetAtom(notificationAtom);
    const busy = useRef(false);
    const [isPending, setPending] = useState(false);
    const csv = useMutation<Blob, ApiClientError, RequestDiscontinueMaterialReportDTO>({
        mutationFn: (body) => discontinueService.exportMaterialReportCsv(body),
    });

    const exportCsv = async (options: ReportOptions): Promise<void> => {
        if (busy.current) return;
        busy.current = true;
        setPending(true);
        try {
            downloadTableReportCsv(await csv.mutateAsync(buildDiscontinueMaterialReportRequest(options)), REPORT_FILENAME);
            setNotif({ title: "Laporan", message: "CSV berhasil diunduh" });
        } catch (error) {
            setError({ message: error instanceof Error ? error.message : "Gagal membuat laporan" });
        } finally {
            busy.current = false;
            setPending(false);
        }
    };
    return { exportCsv, isPending };
}

// 4. PRINT — the shown rows and a fresh sign-off, in the noopener print host (N8, L057). Both load together
// right before the print opens, so the presigned signature URLs are new. The host opens in the click task.
export function useActionDiscontinueMaterialPrint() {
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const busy = useRef(false);
    const [isPending, setPending] = useState(false);

    const printPdf = async (query: QueryDiscontinueMaterialDTO): Promise<void> => {
        if (busy.current) return;
        busy.current = true;
        setPending(true);
        try {
            const period = { month: query.month, year: query.year };
            await printHtmlInHost(async () => {
                const [materials, signOff] = await Promise.all([
                    qc.query({ ...discontinueQueries.materialList(query), staleTime: 0 }),
                    qc.query({ ...discontinueSignOffQueries.view(period), staleTime: 0 }),
                ]);
                // A search or a longer list than the page: the table holds part of the unit (F2).
                return renderDiscontinuePrintHtml(materials.items, period, signOff, Boolean(query.search) || materials.total > materials.items.length);
            });
        } catch (error) {
            // Only an ApiClientError carries text that the backend wrote for the user; any other error gets the fallback (FS06).
            setError({ message: error instanceof ApiClientError ? error.message : "Gagal membuat laporan" });
        } finally {
            busy.current = false;
            setPending(false);
        }
    };
    return { printPdf, isPending };
}
