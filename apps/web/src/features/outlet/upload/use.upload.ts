import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";
import type {
    OutletUploadKindDTO, QueryOutletUploadDTO, RequestOutletUploadDTO,
    ResponseOutletUploadDTO, ResponseOutletUploadPreviewDTO,
} from "@erp/shared/outlet/upload/upload.schema";
import * as uploadService from "./upload.service";
import { uploadQueries, UPLOAD_QUERY_ROOT } from "./upload.queries";
import { canSaveUpload, initialUploadState, uploadReducer } from "./upload-state";
import { VIEW_QUERY_ROOT } from "../view/view.queries";
import { recipeKeys } from "@/features/forecast/recipe/recipe.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { forecastKeys } from "@/features/forecast/forecast.queries";
import { SAFETY_STOCK_QUERY_ROOT } from "../safety-stock/safety-stock.queries";

export function useFormOutletUpload(kind: OutletUploadKindDTO) {
    return useMutation<ResponseOutletUploadPreviewDTO, ApiClientError, File>({
        mutationKey: [...UPLOAD_QUERY_ROOT, kind, "upload"],
        mutationFn: (file) => uploadService.preview(kind, file),
        retry: false,
    });
}

export function useActionOutletUpload(kind: OutletUploadKindDTO) {
    const queryClient = useQueryClient();
    const notify = useSetAtom(notificationAtom);
    return useMutation<ResponseOutletUploadDTO, ApiClientError, RequestOutletUploadDTO>({
        mutationKey: [...UPLOAD_QUERY_ROOT, kind, "save"],
        mutationFn: (body) => uploadService.execute(kind, body),
        retry: false,
        onSuccess: (result) => {
            queryClient.removeQueries({ queryKey: [...UPLOAD_QUERY_ROOT, kind, "preview", result.upload_id] });
            void queryClient.invalidateQueries({
                queryKey: VIEW_QUERY_ROOT,
                predicate: (query) => query.queryKey[2] === kind,
                refetchType: "none",
            });
            if (kind === "SALES") {
                void queryClient.invalidateQueries({ queryKey: SAFETY_STOCK_QUERY_ROOT, refetchType: "none" });
                for (const queryKey of [forecastKeys.all, forecastRmKeys.all, recipeKeys.all, recipeKeys.materialBom]) {
                    void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
                }
            }
            notify({ title: kind === "SALES" ? "Upload Sales" : "Upload BARDAT", message: "Data bulanan berhasil disimpan." });
        },
    });
}

export function useOutletUploadPreview(kind: OutletUploadKindDTO, uploadId: string | undefined, query: QueryOutletUploadDTO) {
    return useQuery({
        ...uploadQueries.preview(kind, uploadId ?? "", query),
        queryFn: uploadId ? uploadQueries.preview(kind, uploadId, query).queryFn : skipToken,
    });
}

export function useOutletUploadState(kind: OutletUploadKindDTO) {
    const [state, dispatch] = useReducer(uploadReducer, initialUploadState);
    const [now, setNow] = useState(Date.now);
    const current = useRef(state);
    current.current = state;
    // Prevent two clicks in the same render from executing the same request twice.
    const requestInFlight = useRef(false);
    const upload = useFormOutletUpload(kind);
    const execute = useActionOutletUpload(kind);
    const busy = upload.isPending || execute.isPending;

    useEffect(() => {
        if (!state.preview || state.result) return;
        setNow(Date.now());
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, [state.preview, state.result]);

    const clearErrors = () => { upload.reset(); execute.reset(); };
    const selectFile = (file: File) => {
        if (requestInFlight.current) return;
        clearErrors();
        dispatch({ type: "select", file });
    };
    const reset = () => {
        if (requestInFlight.current) return;
        clearErrors();
        dispatch({ type: "reset" });
    };
    const invalidateSession = useCallback(() => dispatch({ type: "session-invalid", version: current.current.version }), []);

    const createPreview = async (): Promise<void> => {
        const { file, version } = current.current;
        if (!file || requestInFlight.current) return;
        requestInFlight.current = true;
        clearErrors();
        try {
            const preview = await upload.mutateAsync(file);
            dispatch({ type: "preview", version, preview });
        } catch {
            // The mutation exposes the API error to the form; no success state is set.
        } finally { requestInFlight.current = false; }
    };
    const save = async (): Promise<void> => {
        const snapshot = current.current;
        if (requestInFlight.current || !canSaveUpload(snapshot, Date.now(), false) || !snapshot.preview) return;
        requestInFlight.current = true;
        try {
            const result = await execute.mutateAsync({ upload_id: snapshot.preview.upload_id });
            dispatch({ type: "saved", version: snapshot.version, result });
        } catch (error) {
            if (error instanceof ApiClientError && (error.status === 404 || error.status === 409)) {
                dispatch({ type: "session-invalid", version: snapshot.version });
            }
        } finally { requestInFlight.current = false; }
    };
    return { state, busy, previewPending: upload.isPending, savePending: execute.isPending,
        error: upload.error ?? execute.error, canSave: canSaveUpload(state, now, busy),
        expired: !!state.preview && state.preview.expires_at.getTime() <= now,
        selectFile, createPreview, save, reset, invalidateSession };
}
