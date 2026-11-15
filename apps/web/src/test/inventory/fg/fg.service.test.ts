import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as fgService from "@/features/inventory/fg/fg.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

afterEach(() => {
    apiFetchMock.mockReset();
    apiFetchBlobMock.mockReset();
});

describe("fgService.list", () => {
    it("GETs /inventory/fg with only BE-known params (drops trash:false)", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);

        await fgService.list({ search: "parfum", page: 1, take: 25, trash: false });

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg", {
            searchParams: expect.objectContaining({
                search: "parfum",
                page: 1,
                take: 25,
                trash: undefined,
            }),
        });
    });

    it("forwards the Discontinue exclusion when the list refreshes", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 });

        await fgService.list({ exclude_status: "DISCONTINUE" });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/inventory/fg", { searchParams: expect.objectContaining({ exclude_status: "DISCONTINUE" }) }],
        ]);
    });

    it("forwards trash:true and status filter", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);

        await fgService.list({ trash: true, status: "NEW_LAUNCHING", sortBy: "sku" });

        const [, opts] = apiFetchMock.mock.calls[0];
        expect(opts?.searchParams).toMatchObject({ trash: true, status: "NEW_LAUNCHING", sortBy: "sku" });
    });
});

describe("fgService.update", () => {
    it("PATCHes /inventory/fg/:slug with a partial body", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "fg-perfume-01" } as never);

        await fgService.update("fg-perfume-01", { name: "Renamed Product" });

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/fg-perfume-01", {
            method: "PATCH",
            json: { name: "Renamed Product" },
        });
    });
});

describe("fgService.changeStatus", () => {
    it("PATCHes /inventory/fg/status/:slug with the target status as a query param", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "fg-01", status: "NEW_LAUNCHING" } as never);

        await fgService.changeStatus("fg-01", "NEW_LAUNCHING");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/status/fg-01", {
            method: "PATCH",
            searchParams: { status: "NEW_LAUNCHING" },
        });
    });
});

describe("fgService.softDelete + restore", () => {
    it("DELETEs /inventory/fg/:slug with no query and returns the slug (no paired RM, IM5)", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "fg-01" });

        const res = await fgService.softDelete("fg-01");

        expect(apiFetchMock.mock.calls).toEqual([["/inventory/fg/fg-01", { method: "DELETE" }]]);
        expect(res).toEqual({ slug: "fg-01" });
    });

    it("POSTs a create with the SKU identity (IM1b)", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "fg-01" } as never);

        await fgService.create({ sku: "FG-01", name: "FG", size: 30 });

        expect(apiFetchMock.mock.calls).toEqual([["/inventory/fg", { method: "POST", json: { sku: "FG-01", name: "FG", size: 30 } }]]);
    });

    it("PATCHes /inventory/fg/restore/:slug to bring a trashed FG back", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "fg-01" } as never);

        await fgService.restore("fg-01");

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/restore/fg-01", {
            method: "PATCH",
        });
    });
});

describe("fgService.exportCsv", () => {
    it("GETs /inventory/fg/export as a blob with filter params, dropping pagination", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob() as never);

        await fgService.exportCsv({ gender: "MEN", page: 2, take: 25, trash: true });

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/inventory/fg/export", {
            searchParams: expect.objectContaining({
                gender: "MEN",
                trash: true,
                page: undefined,
                take: undefined,
            }),
            headers: { Accept: "text/csv" },
        });
    });

    it("defaults to no filters and returns the blob", async () => {
        const blob = new Blob(["a,b"]);
        apiFetchBlobMock.mockResolvedValueOnce(blob as never);

        const res = await fgService.exportCsv();

        expect(apiFetchBlobMock).toHaveBeenCalledWith("/inventory/fg/export", expect.any(Object));
        expect(res).toBe(blob);
    });
});

describe("fgService.clean", () => {
    it("DELETEs /inventory/fg/clean and parses purge and skipped counts", async () => {
        apiFetchMock.mockResolvedValueOnce({ count: 5, skipped_count: 2 } as never);

        const res = await fgService.clean();

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/clean", { method: "DELETE" });
        expect(res).toEqual({ count: 5, skipped_count: 2 });
    });

    it("rejects a malformed response", async () => {
        apiFetchMock.mockResolvedValueOnce({ count: 5 } as never);
        await expect(fgService.clean()).rejects.toThrow();
    });
});

describe("fgService.bulkForecast", () => {
    it("PATCHes /inventory/fg/forecast-eligibility with slugs + is_others body", async () => {
        apiFetchMock.mockResolvedValueOnce({ affected: 2 } as never);

        const res = await fgService.bulkForecast({ slugs: ["fg-a", "fg-b"], is_others: true });

        expect(apiFetchMock).toHaveBeenCalledWith("/inventory/fg/forecast-eligibility", {
            method: "PATCH",
            json: { slugs: ["fg-a", "fg-b"], is_others: true },
        });
        expect(res).toEqual({ affected: 2 });
    });
});

describe("fgService.changeBulkStatus", () => {
    it("PATCHes exactly the selected slugs and target status in one request", async () => {
        apiFetchMock.mockResolvedValueOnce({ changed_count: 2 });
        const request = { slugs: ["fg-01", "fg-04"], status: "NEW_LAUNCHING" as const };

        await expect(fgService.changeBulkStatus(request)).resolves.toEqual({ changed_count: 2 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/inventory/fg/bulk/status", { method: "PATCH", json: request }],
        ]);
    });
});

describe("fgService RM role (IM2, api.md New endpoints)", () => {
    const answer = { slug: "fg-a", sku: "FG-A", name: "FG A", status: "ACTIVE", roles: ["FG", "RM"] };

    it("addRmRole POSTs the RM role fields to /inventory/fg/:slug/rm-role", async () => {
        apiFetchMock.mockResolvedValueOnce(answer);

        await expect(fgService.addRmRole("fg-a", { min_stock: 5 })).resolves.toEqual(answer);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/inventory/fg/fg-a/rm-role", { method: "POST", json: { min_stock: 5 } }],
        ]);
    });

    it("addRmRole sends an empty body when no minimum stock is given", async () => {
        apiFetchMock.mockResolvedValueOnce(answer);

        await fgService.addRmRole("fg-a", {});

        expect(apiFetchMock.mock.calls).toEqual([["/inventory/fg/fg-a/rm-role", { method: "POST", json: {} }]]);
    });

    it("removeRmRole DELETEs /inventory/fg/:slug/rm-role", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...answer, roles: ["FG"] });

        await expect(fgService.removeRmRole("fg-a")).resolves.toEqual({ ...answer, roles: ["FG"] });

        expect(apiFetchMock.mock.calls).toEqual([["/inventory/fg/fg-a/rm-role", { method: "DELETE" }]]);
    });

    it("no longer exposes the paired RM endpoint (removed, IM19)", () => {
        expect("pairRm" in fgService).toBe(false);
    });
});
