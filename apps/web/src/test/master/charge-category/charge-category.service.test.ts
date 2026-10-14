import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import * as service from "@/features/master/charge-category/charge-category.service";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
beforeEach(() => apiFetchMock.mockReset());

describe("charge-category.service", () => {
    test("list passes query as searchParams", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query: {} });
        await service.list({ is_active: true, take: 500 });
        expect(apiFetchMock).toHaveBeenCalledWith("/master/charge-category", { searchParams: { is_active: true, take: 500 } });
    });
    test("create posts JSON and update puts partial body", async () => {
        apiFetchMock.mockResolvedValue({});
        await service.create({ name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" });
        expect(apiFetchMock).toHaveBeenCalledWith("/master/charge-category", { method: "POST", json: { name: "Freight", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" } });
        await service.update(7, { is_active: false });
        expect(apiFetchMock).toHaveBeenCalledWith("/master/charge-category/7", { method: "PUT", json: { is_active: false } });
    });
    test("remove deletes by id", async () => {
        apiFetchMock.mockResolvedValue({ deleted: 1 });
        await expect(service.remove(7)).resolves.toEqual({ deleted: 1 });
        expect(apiFetchMock).toHaveBeenCalledWith("/master/charge-category/7", { method: "DELETE" });
    });
});
