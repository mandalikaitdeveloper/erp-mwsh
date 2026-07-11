import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
}));

import { apiFetch } from "@/lib/api";
import * as importService from "@/features/suppliers/import/import.service";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
    apiFetchMock.mockReset();
});

describe("supplierImportService.preview", () => {
    it("POSTs multipart form-data with the file under key 'file'", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: "id1", total: 2, valid: 2, invalid: 0 } as never);
        const file = new File(["x"], "suppliers.csv");
        await importService.preview(file);

        const [url, opts] = apiFetchMock.mock.calls[0];
        expect(url).toBe("/suppliers/import/preview");
        expect((opts as { method?: string }).method).toBe("POST");
        const fd = (opts as { formData?: FormData }).formData;
        expect(fd).toBeInstanceOf(FormData);
        expect(fd?.get("file")).toBe(file);
    });
});

describe("supplierImportService.getPreview / getStatus", () => {
    it("GETs the preview by import id", async () => {
        apiFetchMock.mockResolvedValueOnce({ rows: [] } as never);
        await importService.getPreview("id1");
        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/import/preview/id1");
    });

    it("GETs the status by import id", async () => {
        apiFetchMock.mockResolvedValueOnce({ state: "queued", progress: 0 } as never);
        await importService.getStatus("id1");
        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/import/status/id1");
    });
});

describe("supplierImportService.execute", () => {
    it("POSTs {import_id, mode} to /execute and defaults mode to update", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: "id1", jobId: "j1", state: "queued" } as never);
        await importService.execute("id1");
        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/import/execute", {
            method: "POST",
            json: { import_id: "id1", mode: "update" },
        });
    });

    it("forwards an explicit skip mode", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: "id1", jobId: "j1", state: "queued" } as never);
        await importService.execute("id1", "skip");
        expect(apiFetchMock).toHaveBeenCalledWith("/suppliers/import/execute", {
            method: "POST",
            json: { import_id: "id1", mode: "skip" },
        });
    });
});
