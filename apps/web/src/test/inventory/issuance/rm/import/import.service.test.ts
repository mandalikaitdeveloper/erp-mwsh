import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async () => {
    const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from "@/lib/api";
import * as importService from "@/features/inventory/issuance/rm/import/import.service";

const apiFetchMock = vi.mocked(apiFetch);

beforeEach(() => vi.clearAllMocks());

describe("rm issuance import.service", () => {
    it("POSTs a multipart file to /rm/import/preview", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: "x", total: 1, valid: 1, invalid: 0, created_at: 0, rows: [] } as never);
        const file = new File(["BARCODE,QTY\nRM-001,1.5"], "import.csv", { type: "text/csv" });

        await importService.preview(file);

        expect(apiFetchMock).toHaveBeenCalledWith(
            "/inventory/issuance/rm/import/preview",
            expect.objectContaining({ method: "POST", formData: expect.any(FormData) }),
        );
    });

    it("GETs /rm/import/preview/:id", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: "x", total: 0, valid: 0, invalid: 0, created_at: 0, rows: [] } as never);

        await importService.getPreview("x");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/rm/import/preview/x");
    });

    it("POSTs /rm/import/execute with the body", async () => {
        const body = { import_id: "x", year: 2026, month: 7, channel_code: "ALL" };
        apiFetchMock.mockResolvedValueOnce({ import_id: "x", jobId: "x", state: "queued" } as never);

        await importService.execute(body);

        expect(apiFetchMock).toHaveBeenCalledWith(
            "/inventory/issuance/rm/import/execute",
            { method: "POST", json: body },
        );
    });

    it("GETs /rm/import/status/:id", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: "x", state: "completed", progress: 100 } as never);

        await importService.getStatus("x");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/rm/import/status/x");
    });
});
