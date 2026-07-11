import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as fgImportService from "@/features/inventory/fg/import/import.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

describe("fgImportService", () => {
    it("preview POSTs the CSV file as multipart FormData", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: "abc", total: 3, valid: 3 } as never);
        const file = new File(["CODE,NAME"], "fg.csv", { type: "text/csv" });

        await fgImportService.preview(file);

        const [path, opts] = apiFetchMock.mock.calls[0];
        expect(path).toBe("/inventory/fg/import/preview");
        expect(opts?.method).toBe("POST");
        expect(opts?.formData).toBeInstanceOf(FormData);
        expect((opts?.formData as FormData).get("file")).toBe(file);
    });

    it("getPreview GETs /preview/:import_id", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: "abc", rows: [] } as never);

        await fgImportService.getPreview("abc");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/import/preview/abc");
    });

    it("execute POSTs the import_id + mode body", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: "abc", jobId: "1", state: "queued" } as never);

        await fgImportService.execute("abc", "skip");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/import/execute", {
            method: "POST",
            json: { import_id: "abc", mode: "skip" },
        });
    });

    it("execute defaults mode to update", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: "abc", jobId: "1", state: "queued" } as never);

        await fgImportService.execute("abc");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/import/execute", {
            method: "POST",
            json: { import_id: "abc", mode: "update" },
        });
    });

    it("getStatus GETs /status/:import_id", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: "abc", state: "active", progress: 50 } as never);

        await fgImportService.getStatus("abc");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/import/status/abc");
    });
});
