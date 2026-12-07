import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
}));

import { apiFetch } from "@/lib/api";
import * as unitService from "@/features/master/unit/unit.service";

const apiFetchMock = vi.mocked(apiFetch);

const isCurrent = () => true;

afterEach(() => vi.clearAllMocks());

describe("master unit service transport", () => {
    it("uses the expected paths and payloads for CRUD", async () => {
        apiFetchMock
            .mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 20, query: {} })
            .mockResolvedValueOnce({ id: 7, name: "Gram", slug: "gram" })
            .mockResolvedValueOnce({ id: 7, name: "Gram", slug: "gram" })
            .mockResolvedValueOnce({ id: 7, name: "Gram Baru", slug: "gram-baru" })
            .mockResolvedValueOnce({ deleted: 1 });

        await unitService.list({ page: 1, take: 20 });
        await unitService.detail(7);
        await unitService.create({ name: "Gram" }, isCurrent);
        await unitService.update(7, { name: "Gram Baru" }, isCurrent);
        await unitService.deleteUnit(7);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/master/unit", { searchParams: { page: 1, take: 20 } }],
            ["/master/unit/7"],
            ["/master/unit", { method: "POST", json: { name: "Gram" }, isCurrent, throwOnUnknownOutcome: true }],
            ["/master/unit/7", { method: "PUT", json: { name: "Gram Baru" }, isCurrent, throwOnUnknownOutcome: true }],
            ["/master/unit/7", { method: "DELETE" }],
        ]);
    });

    it("uses the bulk delete endpoint", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: 2 });

        await unitService.bulkDelete([7, 8]);

        expect(apiFetchMock).toHaveBeenCalledWith("/master/unit/bulk", {
            method: "DELETE",
            json: { ids: [7, 8] },
        });
    });
});
