import {
    OUTLET_UPLOAD_MAX_FILE_BYTES,
    type ResponseOutletUploadPreviewDTO,
    type ResponseOutletUploadDTO,
} from "@erp/shared/outlet/upload/upload.schema";

export type UploadState = {
    file: File | null;
    fileError: string | null;
    preview: ResponseOutletUploadPreviewDTO | null;
    result: ResponseOutletUploadDTO | null;
    requiresPreview: boolean;
    version: number;
};
type UploadEvent =
    | { type: "select"; file: File }
    | { type: "reset" }
    | { type: "preview"; version: number; preview: ResponseOutletUploadPreviewDTO }
    | { type: "saved"; version: number; result: ResponseOutletUploadDTO }
    | { type: "session-invalid"; version: number };

export const initialUploadState: UploadState = {
    file: null, fileError: null, preview: null, result: null, requiresPreview: false, version: 0,
};

export function uploadFileError(file: File): string | null {
    if (!file.name.toLowerCase().endsWith(".json")) return "Format tidak didukung. Pilih file JSON.";
    if (file.size === 0) return "File kosong. Pilih file JSON yang berisi data.";
    if (file.size > OUTLET_UPLOAD_MAX_FILE_BYTES) return "Ukuran file melebihi batas 10 MiB.";
    return null;
}

export function uploadReducer(state: UploadState, event: UploadEvent): UploadState {
    if (event.type === "reset") return { ...initialUploadState, version: state.version + 1 };
    if (event.type === "select") {
        const fileError = uploadFileError(event.file);
        return { ...initialUploadState, version: state.version + 1, file: fileError ? null : event.file, fileError };
    }
    if (event.version !== state.version) return state;
    if (event.type === "preview") return { ...state, preview: event.preview, result: null, requiresPreview: false };
    if (event.type === "saved") return { ...state, result: event.result };
    return { ...state, requiresPreview: true };
}

export function canSaveUpload(state: UploadState, now: number, busy: boolean): boolean {
    return !busy && !state.result && !state.requiresPreview && !!state.preview &&
        state.preview.summary.valid_rows > 0 && state.preview.expires_at.getTime() > now;
}
