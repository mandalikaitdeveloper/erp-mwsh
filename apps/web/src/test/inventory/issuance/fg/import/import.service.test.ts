import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async () => {
    const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
    return { ...actual, apiFetch: vi.fn() };
});

import { ApiClientError, apiFetch } from "@/lib/api";
import * as importService from "@/features/inventory/issuance/fg/import/import.service";

const id = "11111111-1111-4111-8111-111111111111";
const multiPreview = { import_id: id, total: 1, valid: 1, invalid: 0, created_at: 0, mode: "multi", source_rows: 1, empty_cells: 1, channels: [{ code: "ONLINE", name: "Online" }, { code: "OFFLINE", name: "Offline" }], rows: [{ code: "FG-001", qty: 0, errors: [], channel_code: "ONLINE", source_row: 2 }] };

const apiFetchMock = vi.mocked(apiFetch);

beforeEach(() => vi.clearAllMocks());

describe("fg issuance import.service", () => {
    it("POSTs a multipart file to /import/preview", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: id, total: 1, valid: 1, invalid: 0, created_at: 0, rows: [{ code: "FG-001", qty: 10, errors: [] }] } as never);
        const file = new File(["CODE,QTY\nFG-001,10"], "import.csv", { type: "text/csv" });

        await importService.preview(file);

        expect(apiFetchMock).toHaveBeenCalledWith(
            "/inventory/issuance/fg/import/preview",
            expect.objectContaining({ method: "POST", formData: expect.any(FormData) }),
        );
    });

    it("GETs /import/preview/:id", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: id, total: 0, valid: 0, invalid: 0, created_at: 0, rows: [] } as never);

        await importService.getPreview("x");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/fg/import/preview/x");
    });

    it("POSTs /import/execute with the body", async () => {
        const body = { import_id: id, year: 2026, month: 7, channel_code: "ALL" };
        apiFetchMock.mockResolvedValueOnce({ import_id: id, jobId: "x", state: "queued" } as never);

        await importService.execute(body);

        expect(apiFetchMock).toHaveBeenCalledWith(
            "/inventory/issuance/fg/import/execute",
            { method: "POST", json: body },
        );
    });

    it("GETs /import/status/:id", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: id, state: "completed", progress: 100 } as never);

        await importService.getStatus("x");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/fg/import/status/x");
    });
    it("sends only import ID and period for multi execution", async () => {
        const body = { import_id: id, year: 2026, month: 7 };
        apiFetchMock.mockResolvedValueOnce({ import_id: id, jobId: id, state: "queued" });
        await importService.execute(body);
        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/issuance/fg/import/execute", { method: "POST", json: body });
    });

    it("returns validated multi-channel preview metadata and explicit zero", async () => {
        apiFetchMock.mockResolvedValueOnce(multiPreview);
        expect(await importService.getPreview(id)).toEqual(multiPreview);
    });

    it("rejects incomplete multi preview with the API error boundary", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...multiPreview, channels: undefined });
        await expect(importService.getPreview(id)).rejects.toBeInstanceOf(ApiClientError);
    });

    it("rejects malformed multi result rather than treating it as legacy ALL", async () => {
        apiFetchMock.mockResolvedValueOnce({ import_id: id, state: "completed", progress: 100, result: { import_id: id, year: 2026, month: 7, mode: "multi", channel_code: "ALL", total: 1, applied: 1, skipped: 0, warnings: [] } });
        await expect(importService.getStatus(id)).rejects.toBeInstanceOf(ApiClientError);
    });

    it("validates multi status result and retains old single result shapes", async () => {
        const result = { import_id: id, year: 2026, month: 7, total: 1, applied: 1, skipped: 0, warnings: [] };
        const multi = { import_id: id, state: "completed", progress: 100, result: { ...result, mode: "multi", channel_codes: ["ONLINE"], source_rows: 1, empty_cells: 0 } };
        const legacy = { ...multi, result: { ...result, channel_code: "ALL" } };
        apiFetchMock.mockResolvedValueOnce(multi).mockResolvedValueOnce(legacy);
        expect(await importService.getStatus(id)).toEqual(multi);
        expect(await importService.getStatus(id)).toEqual(legacy);
    });

    it("preserves authentication and server errors unchanged", async () => {
        const error = new ApiClientError(403, "Permission required");
        apiFetchMock.mockRejectedValueOnce(error);
        await expect(importService.getPreview(id)).rejects.toBe(error);
    });

});
