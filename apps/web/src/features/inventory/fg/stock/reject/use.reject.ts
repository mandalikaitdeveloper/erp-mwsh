import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import type { Option } from "@/components/ui/form/select";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { outletQueries } from "@/features/outlet/outlet.queries";
import { OUTLET_STOCK_QUERY_ROOT } from "@/features/outlet/stock/stock.queries";
import { forecastKeys } from "@/features/forecast/forecast.queries";
import { forecastOthersKeys } from "@/features/forecast/others/others.queries";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import type { ResponseOutletDTO } from "@erp/shared/outlet/outlet.schema";
import { rejectQueries } from "./reject.queries";
import * as rejectService from "./reject.service";
import type {
    QueryRejectFGDTO,
    RequestRejectFGDTO,
    ResponseRejectFGDTO,
} from "@erp/shared/inventory/fg/stock/reject/reject.schema";
import type {
    ResponseDocumentAttachmentDTO,
} from "@erp/shared/inventory/document-attachment/document-attachment.schema";

export const invalidateAllFGStockCaches = (qc: QueryClient) =>
    Promise.all([
        qc.invalidateQueries({ queryKey: ["inventory.fg.stock.reject"], type: "all" }),
        qc.invalidateQueries({ queryKey: ["inventory.fg.stock"], type: "all" }),
        qc.invalidateQueries({ queryKey: ["inventory.fg.stock.summary"], type: "all" }),
        qc.invalidateQueries({ queryKey: ["inventory", "fg", "stock", "summary"], type: "all" }),
        qc.invalidateQueries({ queryKey: ["inventory-fg-stock"], type: "all" }),
        qc.invalidateQueries({ queryKey: OUTLET_STOCK_QUERY_ROOT, type: "all" }),
        qc.invalidateQueries({ queryKey: forecastKeys.all, type: "all" }),
        qc.invalidateQueries({ queryKey: forecastOthersKeys.all, type: "all" }),
    ]);


// 1. READ — list and detail via skipToken
export function useRejectFG(params?: QueryRejectFGDTO, slug?: string) {
    const isListActive = !!params && !slug;
    const isDetailActive = !!slug && !params;

    const list = useQuery({
        queryKey: rejectQueries.list(params as QueryRejectFGDTO).queryKey,
        queryFn: isListActive ? rejectQueries.list(params as QueryRejectFGDTO).queryFn : skipToken,
    });
    const detail = useQuery({
        queryKey: rejectQueries.detail(slug ?? "").queryKey,
        queryFn: isDetailActive ? rejectQueries.detail(slug as string).queryFn : skipToken,
    });

    const isLoading = (isListActive && list.isLoading) || (isDetailActive && detail.isLoading) || false;
    const isError = (isListActive && list.isError) || (isDetailActive && detail.isError) || false;
    const isFetching = (isListActive && list.isFetching) || (isDetailActive && detail.isFetching) || false;

    return {
        rejects: list.data,
        reject: detail.data,
        isLoading,
        isError,
        isFetching,
        refetch: async () => {
            if (isListActive) await list.refetch();
            if (isDetailActive) await detail.refetch();
        },
    };
}

// 2. WRITE — create reject
export function useFormRejectFG() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const create = useMutation<ResponseRejectFGDTO, ApiClientError, RequestRejectFGDTO>({
        mutationKey: ["inventory.fg.stock.reject", "create"],
        mutationFn: (body) => rejectService.create(body),
        onSuccess: () => {
            setNotif({ title: "Reject FG", message: "Dokumen reject FG berhasil dibuat" });
            void invalidateAllFGStockCaches(qc);
        },
    });

    return { create };
}

// 3. ACTION — reverse and attachments
export function useActionRejectFG(open?: boolean) {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const [reverseIdempotencyKey, setReverseIdempotencyKey] = useState<string>(() => crypto.randomUUID());
    const prevOpenRef = useRef<boolean | undefined>(open);
    const reverseKeyRef = useRef<string>(reverseIdempotencyKey);
    const lastReversePayloadKeyRef = useRef<string | null>(null);

    const resetReverseIdempotencyKey = useCallback(() => {
        const next = crypto.randomUUID();
        reverseKeyRef.current = next;
        setReverseIdempotencyKey(next);
        lastReversePayloadKeyRef.current = null;
        return next;
    }, []);

    useEffect(() => {
        if (open && !prevOpenRef.current) {
            resetReverseIdempotencyKey();
        }
        prevOpenRef.current = open;
    }, [open, resetReverseIdempotencyKey]);

    const invalidateRejectsOnly = () =>
        qc.invalidateQueries({ queryKey: ["inventory.fg.stock.reject"], type: "all" });

    const reverse = useMutation<
        ResponseRejectFGDTO,
        ApiClientError,
        {
            slug: string;
            body: {
                expected_version: number;
                idempotency_key?: string;
                reason: string;
            };
        }
    >({
        mutationKey: ["inventory.fg.stock.reject", "reverse"],
        mutationFn: ({ slug, body }) => {
            const payloadCopy = {
                slug,
                expected_version: body.expected_version,
                reason: body.reason,
            };
            const payloadKey = JSON.stringify(payloadCopy);
            let activeKey = body.idempotency_key || reverseKeyRef.current;

            if (lastReversePayloadKeyRef.current !== null && lastReversePayloadKeyRef.current !== payloadKey) {
                activeKey = crypto.randomUUID();
                reverseKeyRef.current = activeKey;
                setReverseIdempotencyKey(activeKey);
            }
            lastReversePayloadKeyRef.current = payloadKey;

            return rejectService.reverse(slug, {
                expected_version: body.expected_version,
                reason: body.reason,
                idempotency_key: activeKey,
            });
        },
        onSuccess: () => {
            setNotif({ title: "Reverse Reject", message: "Dokumen reject FG berhasil dibatalkan (reverse)" });
            resetReverseIdempotencyKey();
            void invalidateAllFGStockCaches(qc);
        },
    });

    const uploadAttachment = useMutation<
        ResponseDocumentAttachmentDTO,
        ApiClientError,
        { slug: string; formData: FormData }
    >({
        mutationKey: ["inventory.fg.stock.reject", "attachment", "upload"],
        mutationFn: ({ slug, formData }) => rejectService.uploadAttachment(slug, formData),
        onSuccess: () => {
            setNotif({ title: "Upload Lampiran", message: "Lampiran berhasil diunggah" });
            void invalidateRejectsOnly();
        },
    });

    const deleteAttachment = useMutation<
        ResponseDocumentAttachmentDTO,
        ApiClientError,
        {
            slug: string;
            attachmentSlug: string;
            body: { expected_version: number; idempotency_key: string; reason: string };
        }
    >({
        mutationKey: ["inventory.fg.stock.reject", "attachment", "delete"],
        mutationFn: ({ slug, attachmentSlug, body }) =>
            rejectService.deleteAttachment(slug, attachmentSlug, body),
        onSuccess: () => {
            setNotif({ title: "Hapus Lampiran", message: "Lampiran berhasil dihapus" });
            void invalidateRejectsOnly();
        },
    });

    return {
        reverse,
        uploadAttachment,
        deleteAttachment,
        reverseIdempotencyKey,
        resetReverseIdempotencyKey,
    };
}

// Location options for reject — returns location_slug for both warehouse and outlet
export function useRejectFGLocationOptions(locationType?: "WAREHOUSE" | "OUTLET") {
    const wh = useQuery(warehouseQueries.fgOptions());
    const out = useQuery(outletQueries.list({ take: 100, sortOrder: "asc" }));

    const options = useMemo<Option[]>(() => {
        const whOps: Option[] = (wh.data?.items ?? []).map((w: ResponseWarehouseDTO) => ({
            value: w.slug,
            label: w.name,
        }));
        const outOps: Option[] = (out.data?.items ?? []).map((o: ResponseOutletDTO) => ({
            value: o.slug,
            label: o.name,
        }));

        if (locationType === "WAREHOUSE") return whOps;
        if (locationType === "OUTLET") return outOps;
        return [
            ...whOps.map((op) => ({ ...op, label: `[WH] ${op.label}` })),
            ...outOps.map((op) => ({ ...op, label: `[Outlet] ${op.label}` })),
        ];
    }, [wh.data, out.data, locationType]);

    return { options, isLoading: wh.isLoading || out.isLoading };
}

// 4. QUERY WRAPPER
export function useRejectFGQuery(params: QueryRejectFGDTO) {
    const q = useRejectFG(params);
    return {
        data: q.rejects?.items ?? [],
        meta: q.rejects,
        ...q,
    };
}
