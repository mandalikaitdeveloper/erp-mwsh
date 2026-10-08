import { describe, expect, it } from "vitest";
import { OUTLET_UPLOAD_MAX_FILE_BYTES } from "@erp/shared/outlet/upload/upload.schema";
import { initialUploadState, uploadReducer, canSaveUpload, uploadFileError } from "@/features/outlet/upload/upload-state";
import { preview, saved } from "./fixtures";
const file = new File(["[]"], "x.json");
const selected = () => uploadReducer(initialUploadState, { type: "select", file });
const ready = () => uploadReducer(selected(), { type: "preview", version: 1, preview });
describe("upload session state", () => {
    it("allows saving only a valid current preview before expiry", () => {
        expect(canSaveUpload(selected(), Date.now(), false)).toBe(false);
        expect(canSaveUpload(ready(), Date.now(), false)).toBe(true);
        expect(canSaveUpload(ready(), preview.expires_at.getTime(), false)).toBe(false);
        expect(canSaveUpload(ready(), Date.now(), true)).toBe(false);
        expect(canSaveUpload({ ...ready(), preview: { ...preview, summary: { ...preview.summary, valid_rows: 0 } } }, Date.now(), false)).toBe(false);
    });
    it("clears previous preview/result when selecting another file", () => {
        const complete = uploadReducer(ready(), { type: "saved", version: 1, result: saved });
        expect(canSaveUpload(complete, Date.now(), false)).toBe(false);
        const next = uploadReducer(complete, { type: "select", file });
        expect(next.preview).toBeNull(); expect(next.result).toBeNull(); expect(next.version).toBe(2);
    });
    it("ignores late responses from an older file selection", () => {
        const next = uploadReducer(ready(), { type: "select", file });
        expect(uploadReducer(next, { type: "preview", version: 1, preview })).toEqual(next);
        expect(uploadReducer(next, { type: "saved", version: 1, result: saved })).toEqual(next);
    });
    it("requires preview again after a missing or stale session", () => {
        const invalid = uploadReducer(ready(), { type: "session-invalid", version: 1 });
        expect(invalid.preview).toEqual(preview);
        expect(canSaveUpload(invalid, Date.now(), false)).toBe(false);
        expect(canSaveUpload(uploadReducer(invalid, { type: "preview", version: 1, preview }), Date.now(), false)).toBe(true);
    });
    it("reset clears data and invalidates pending callbacks", () => {
        const reset = uploadReducer(ready(), { type: "reset" });
        expect(reset.file).toBeNull(); expect(reset.preview).toBeNull(); expect(reset.version).toBe(2);
    });
    it("accepts JSON extensions and rejects oversized or empty files", () => {
        expect(uploadFileError(file)).toBeNull();
        expect(uploadFileError(new File(["[]"], "X.JSON"))).toBeNull();
        expect(uploadFileError(new File(["[]"], "x.csv"))).toContain("JSON");
        expect(uploadFileError(new File([], "x.json"))).toContain("kosong");
        const large = new File([new Uint8Array(OUTLET_UPLOAD_MAX_FILE_BYTES + 1)], "large.json");
        expect(uploadFileError(large)).toContain("10 MiB");
        const state = uploadReducer(ready(), { type: "select", file: large });
        expect(state.file).toBeNull(); expect(state.preview).toBeNull(); expect(state.fileError).toBeTruthy();
    });
});
