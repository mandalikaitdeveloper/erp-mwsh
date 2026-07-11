import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
}));

import { apiFetch } from "@/lib/api";
import * as outletService from "@/features/inventory/outlet/outlet.service";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
    apiFetchMock.mockReset();
});

describe("outletService.list", () => {
    it("GETs /outlet with only BE-known params (drops trash:false)", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);

        await outletService.list({ search: "kuta", type: "RETAIL", page: 1, take: 25, trash: false });

        expect(apiFetchMock).toHaveBeenCalledWith("/outlet", {
            searchParams: expect.objectContaining({
                search: "kuta",
                type: "RETAIL",
                page: 1,
                take: 25,
                trash: undefined,
            }),
        });
    });

    it("forwards trash:true", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);

        await outletService.list({ trash: true });

        const [, opts] = apiFetchMock.mock.calls[0];
        expect(opts?.searchParams).toMatchObject({ trash: true });
    });
});

describe("outletService.detail / create / update", () => {
    it("GETs /outlet/:slug", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "toko-kuta" } as never);

        await outletService.detail("toko-kuta");

        expect(apiFetchMock).toHaveBeenCalledWith("/outlet/toko-kuta");
    });

    it("POSTs /outlet with the body, preserving supply order (= priority)", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "toko-kuta" } as never);

        await outletService.create({
            name: "Toko Kuta",
            type: "RETAIL",
            supply_warehouse_slugs: ["gudang-b", "gudang-a"],
        });

        expect(apiFetchMock).toHaveBeenCalledWith("/outlet", {
            method: "POST",
            json: {
                name: "Toko Kuta",
                type: "RETAIL",
                supply_warehouse_slugs: ["gudang-b", "gudang-a"],
            },
        });
    });

    it("PUTs /outlet/:slug with a partial body", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "toko-kuta" } as never);

        await outletService.update("toko-kuta", { phone: "+62 21 999" });

        expect(apiFetchMock).toHaveBeenCalledWith("/outlet/toko-kuta", {
            method: "PUT",
            json: { phone: "+62 21 999" },
        });
    });
});

describe("outletService trash lifecycle (against route SOURCE — mirrors warehouse/RM)", () => {
    it("soft-deletes via DELETE /outlet/:slug", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: true } as never);

        await outletService.softDelete("toko-kuta");

        expect(apiFetchMock).toHaveBeenCalledWith("/outlet/toko-kuta", { method: "DELETE" });
    });

    it("restores via PATCH /outlet/restore/:slug (not POST /:slug/restore)", async () => {
        apiFetchMock.mockResolvedValueOnce({ restored: true } as never);

        await outletService.restore("toko-kuta");

        expect(apiFetchMock).toHaveBeenCalledWith("/outlet/restore/toko-kuta", { method: "PATCH" });
    });

    it("cleans trash via DELETE /outlet/clean (not /trash/clean)", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: 2 } as never);

        await outletService.clean();

        expect(apiFetchMock).toHaveBeenCalledWith("/outlet/clean", { method: "DELETE" });
    });
});
