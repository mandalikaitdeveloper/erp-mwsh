import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));
import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as fg from "@/features/inventory/fg/fg.service";
import * as rm from "@/features/inventory/rm/rm.service";
import * as supplier from "@/features/suppliers/supplier.service";
import * as fragrance from "@/features/suppliers/fragrance/fragrance.service";

beforeEach(() => vi.resetAllMocks());
for (const [path, service] of [["/inventory/fg", fg], ["/inventory/rm", rm], ["/suppliers", supplier], ["/suppliers/fragrance", fragrance]] as const) {
    describe(`${path} report transport`, () => {
        it("POSTs a validated selected snapshot through the authenticated blob transport", async () => {
            const blob = new Blob(["NAME\r\nExample"]);
            vi.mocked(apiFetchBlob).mockResolvedValue(blob);
            expect(await service.exportReportCsv({ scope: "SELECTED", selected_ids: ["first", "second"], query: { search: "example", sortBy: "updated_at", sortOrder: "desc" }, columns: ["name"] })).toBe(blob);
            expect(apiFetchBlob).toHaveBeenCalledWith(`${path}/report/csv`, { method: "POST", json: { scope: "SELECTED", selected_ids: ["first", "second"], query: { search: "example", sortBy: "updated_at", sortOrder: "desc" }, columns: ["name"] } });
        });
        it("POSTs ALL without selected IDs and parses the response", async () => {
            const response = { title: "Master", columns: [{ key: "name", label: "Name" }], rows: [{ name: "Example" }], total: 1 };
            vi.mocked(apiFetch).mockResolvedValueOnce(response).mockResolvedValueOnce({ ...response, total: 2 });
            expect(await service.report({ scope: "ALL" })).toEqual(response);
            expect(apiFetch).toHaveBeenCalledWith(`${path}/report/print`, { method: "POST", json: { scope: "ALL" } });
            await expect(service.report({ scope: "ALL" })).rejects.toThrow();
        });
        it("rejects empty selection before transport", async () => {
            await expect(service.exportReportCsv({ scope: "SELECTED", selected_ids: [] })).rejects.toThrow();
            expect(apiFetchBlob).not.toHaveBeenCalled();
        });
        it("propagates transport failures", async () => {
            const error = new Error("denied");
            vi.mocked(apiFetchBlob).mockRejectedValue(error);
            await expect(service.exportReportCsv({ scope: "ALL" })).rejects.toBe(error);
        });
    });
}
