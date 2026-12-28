import { useCallback, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import {
    DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS,
    RequestDiscontinueMaterialReportSchema,
    type QueryDiscontinueMaterialDTO,
    type RequestDiscontinueMaterialReportDTO,
    type RequestDiscontinueWorkOrderSaveDTO,
    type ResponseDiscontinueWorkOrderSaveDTO,
} from "@erp/shared/forecast/discontinue/discontinue.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useCommandAttemptSlot, type CommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { ApiClientError } from "@/lib/api";
import { printHtmlInHost } from "@/lib/utils/print-host";
import { downloadTableReportCsv } from "@/lib/utils/table-report";
import { errorAtom, notificationAtom } from "@/shared/store";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { invalidateRecommendationReads, recommendationQueries } from "@/features/forecast/recommendation/recommendation.queries";
import { discontinueSignOffQueries } from "./sign-off/sign-off.queries";
import { DISCONTINUE_KEY, discontinueQueries } from "./discontinue.queries";
import { renderDiscontinuePrintHtml } from "./discontinue-print";
import * as discontinueService from "./discontinue.service";

type ReportColumnKey = (typeof DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS)[number];

const REPORT_FILENAME = "discontinue-material.csv";

const isReportColumn = (id: string): id is ReportColumnKey => DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS.some((key) => key === id);

// 1. READ — a null input keeps the query idle (inactive tab)
export const useDiscontinueMaterials = (params: QueryDiscontinueMaterialDTO | null) => useQuery(discontinueQueries.materialList(params));

export const describeSave = (result: ResponseDiscontinueWorkOrderSaveDTO): string => {
    const counts = `${result.created} dibuat, ${result.updated} diperbarui, ${result.deleted} dihapus, ${result.skipped.length} dilewati`;
    return result.replayed ? `Permintaan ini sudah tersimpan sebelumnya. ${counts}` : counts;
};

export type WorkOrderSaveCommand = Omit<RequestDiscontinueWorkOrderSaveDTO, "idempotency_key">;
type WorkOrderSave = WorkOrderSaveCommand;

export type WorkOrderSaveSlot = CommandAttemptSlot<WorkOrderSave, string | null, string>;

// 2. ACTION — Work Order save through the outcome layer (FS10, FS12). The component that stays mounted while the dialog
// opens and closes owns the attempt slot and passes it in, so an unmounted dialog cannot lose a send or an uncertain
// attempt. A lost answer keeps the key and the payload; only `resend` sends them again. Without a slot the hook
// keeps its own (tests, one-shot use). The save has no post-replay code list: a rejected resend stays uncertain
// until the user checks the data.
export function useActionDiscontinueWorkOrderSave(suppliedSlot?: WorkOrderSaveSlot) {
    const qc = useQueryClient();
    const store = useStore();
    useAtomValue(currentUserAtom);
    const localSlot = useCommandAttemptSlot<WorkOrderSave, string | null, string>();
    const slot = suppliedSlot ?? localSlot;
    const readIdentity = useCallback(() => store.get(currentUserAtom)?.id ?? null, [store]);
    return useCommandOutcome<WorkOrderSave, ResponseDiscontinueWorkOrderSaveDTO, string | null, string>({
        slot,
        readIdentity,
        target: "work-order-save",
        execute: (body, key, isCurrent) => discontinueService.saveWorkOrders({ ...body, idempotency_key: key }, isCurrent),
        checkQueryKeys: [[DISCONTINUE_KEY]],
        onCommit: () => {
            // The saved Work Orders show in the PO Candidate list and change the content, fingerprint, and totals of the
            // Discontinue Recommendation unit (T19 extension, BR14b).
            void qc.invalidateQueries({ queryKey: [DISCONTINUE_KEY], type: "all" });
            void qc.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" });
            void invalidateRecommendationReads(qc);
        },
    });
}

// 3. REPORT — CSV only: the contract has no print endpoint, so `useActionTableReport` does not fit.
type ReportOptions = {
    scope: "ALL" | "SELECTED";
    query: QueryDiscontinueMaterialDTO;
    columnIds: readonly string[];
    selectedIds: readonly string[];
};

export function buildDiscontinueMaterialReportRequest(options: ReportOptions): RequestDiscontinueMaterialReportDTO {
    // The report query is strict (month, year, search, sort, order, priority). Page and take are list-only fields: pick the
    // supported ones, so no extra property reaches the schema (T61 r1, R1-R1-F7). Priority is a filter, so the report holds
    // every row that passes the screen filter (DS-B02, ARC report Priority item).
    const { month, year, search, sortBy, order, priority } = options.query;
    const query = {
        month, year,
        ...(search === undefined ? {} : { search }),
        ...(sortBy === undefined ? {} : { sortBy }),
        ...(order === undefined ? {} : { order }),
        ...(priority === undefined ? {} : { priority }),
    };
    const columns = [...new Set(options.columnIds.filter(isReportColumn))];
    if (!columns.length) throw new Error("Pilih minimal satu kolom laporan");
    return RequestDiscontinueMaterialReportSchema.parse({
        scope: options.scope,
        query,
        columns,
        ...(options.scope === "SELECTED" ? { selected_ids: [...new Set(options.selectedIds)] } : {}),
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
                // The unit read is the source of the boxes of a unit of the new flow; a legacy unit keeps its sign-off read (BR20, BR23, AC30).
                const readSource = async () => {
                    const unit = await qc.query({ ...recommendationQueries.unit({ kind: "DISCONTINUE", key: "DISCONTINUE", ...period }), staleTime: 0 });
                    return unit.flow === "RECOMMENDATION" ? unit : qc.query({ ...discontinueSignOffQueries.view(period), staleTime: 0 });
                };
                const [materials, source] = await Promise.all([
                    qc.query({ ...discontinueQueries.materialList(query), staleTime: 0 }),
                    readSource(),
                ]);
                // A search or a longer list than the page: the table holds part of the unit (F2).
                return renderDiscontinuePrintHtml(materials.items, period, source, Boolean(query.search) || query.priority !== undefined || materials.total > materials.items.length);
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
