import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import type { ResponseCleanWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
}));

import { apiFetch } from "@/lib/api";
import * as warehouseService from "@/features/warehouse/warehouse.service";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
    apiFetchMock.mockReset();
});

describe("warehouseService.list", () => {
    it("GETs /warehouse with only BE-known params (drops trash:false)", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);

        await warehouseService.list({ search: "pusat", type: "RAW_MATERIAL", page: 1, take: 25, trash: false });

        expect(apiFetchMock).toHaveBeenCalledWith("/warehouse", {
            searchParams: expect.objectContaining({
                search: "pusat",
                type: "RAW_MATERIAL",
                page: 1,
                take: 25,
                trash: undefined,
            }),
        });
    });

    it("forwards trash:true", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);

        await warehouseService.list({ trash: true });

        const [, opts] = apiFetchMock.mock.calls[0];
        expect(opts?.searchParams).toMatchObject({ trash: true });
    });

    it("forwards stock_role parameter", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);

        await warehouseService.list({ stock_role: "QC_INCOMING" });

        const [, opts] = apiFetchMock.mock.calls[0];
        expect(opts?.searchParams).toMatchObject({ stock_role: "QC_INCOMING" });
    });
});

describe("warehouseService.detail / create / update", () => {
    it("GETs /warehouse/:slug", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "gudang-pusat" } as never);

        await warehouseService.detail("gudang-pusat");

        expect(apiFetchMock).toHaveBeenCalledWith("/warehouse/gudang-pusat");
    });

    it("POSTs /warehouse with the body", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "gudang-pusat" } as never);

        await warehouseService.create({ name: "Gudang Pusat", type: ["FINISH_GOODS", "RAW_MATERIAL"] });

        expect(apiFetchMock).toHaveBeenCalledWith("/warehouse", {
            method: "POST",
            json: { name: "Gudang Pusat", type: ["FINISH_GOODS", "RAW_MATERIAL"] },
        });
    });

    it("PUTs /warehouse/:slug with a partial body", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "gudang-pusat" } as never);

        await warehouseService.update("gudang-pusat", { name: "Gudang Baru" });

        expect(apiFetchMock).toHaveBeenCalledWith("/warehouse/gudang-pusat", {
            method: "PUT",
            json: { name: "Gudang Baru" },
        });
    });

    it("PUTs one supply relation field without adding the other", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "gudang-pusat" } as never);

        await warehouseService.update("gudang-pusat", { supplies_to_warehouse_slugs: ["gudang-cabang"] });

        expect(apiFetchMock.mock.calls).toEqual([["/warehouse/gudang-pusat", {
            method: "PUT",
            json: { supplies_to_warehouse_slugs: ["gudang-cabang"] },
        }]]);
    });
});

describe("warehouseService.setMain (supply api.md, Main mark, BR10)", () => {
    it("POSTs { main_kind } to /warehouse/:slug/main", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "gudang-rm", main_kind: "RAW_MATERIAL" } as never);

        const result = await warehouseService.setMain("gudang-rm", { main_kind: "RAW_MATERIAL" });

        expect(apiFetchMock.mock.calls).toEqual([["/warehouse/gudang-rm/main", { method: "POST", json: { main_kind: "RAW_MATERIAL" } }]]);
        expect(result).toEqual({ slug: "gudang-rm", main_kind: "RAW_MATERIAL" });
    });
});

describe("warehouseService trash lifecycle (against route SOURCE — mirrors RM)", () => {
    it("soft-deletes via DELETE /warehouse/:slug", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: true } as never);

        await warehouseService.softDelete("gudang-pusat");

        expect(apiFetchMock).toHaveBeenCalledWith("/warehouse/gudang-pusat", { method: "DELETE" });
    });

    it("restores via PATCH /warehouse/restore/:slug (not POST /:slug/restore)", async () => {
        apiFetchMock.mockResolvedValueOnce({ restored: true } as never);

        await warehouseService.restore("gudang-pusat");

        expect(apiFetchMock).toHaveBeenCalledWith("/warehouse/restore/gudang-pusat", { method: "PATCH" });
    });

    it("cleans trash via DELETE /warehouse/clean (not /trash/clean)", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: 3 } as never);

        await warehouseService.clean();

        expect(apiFetchMock).toHaveBeenCalledWith("/warehouse/clean", { method: "DELETE" });
    });

    it("returns the clean answer typed as ResponseCleanWarehouseDTO with the skipped count (BR48, AC78)", async () => {
        apiFetchMock.mockResolvedValueOnce({ deleted: 1, skipped: 1 } as never);

        expectTypeOf(warehouseService.clean).returns.toEqualTypeOf<Promise<ResponseCleanWarehouseDTO>>();
        const answer = await warehouseService.clean();

        expect(answer).toEqual({ deleted: 1, skipped: 1 });
        expect(apiFetchMock.mock.calls).toEqual([["/warehouse/clean", { method: "DELETE" }]]);
    });
});
