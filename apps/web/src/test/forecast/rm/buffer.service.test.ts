import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as bufferService from "@/features/forecast/rm/buffer.service";

const apiFetchMock = apiFetch as unknown as Mock;

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("bufferService", () => {
    it("list calls GET /forecast/rm/buffers with searchParams", async () => {
        const query = { page: 1, take: 20, search: "leb", is_active: true };
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 20, query });

        const result = await bufferService.list(query);

        expect(result).toEqual({ items: [], total: 0, page: 1, take: 20, query });
        expect(apiFetchMock.mock.calls).toEqual([["/forecast/rm/buffers", { searchParams: query }]]);
    });

    it("active calls GET /forecast/rm/buffers/active and returns null when none", async () => {
        apiFetchMock.mockResolvedValueOnce(null);

        const result = await bufferService.active();

        expect(result).toBeNull();
        expect(apiFetchMock.mock.calls).toEqual([["/forecast/rm/buffers/active"]]);
    });

    it("create calls POST /forecast/rm/buffers with the JSON body", async () => {
        const body = { name: "Lebaran", percentage: 25, is_active: false };
        apiFetchMock.mockResolvedValueOnce({ id: 1, ...body });

        await bufferService.create(body);

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/rm/buffers", { method: "POST", json: body }]]);
    });

    it("update calls PATCH /forecast/rm/buffers/:id with the partial body", async () => {
        apiFetchMock.mockResolvedValueOnce({ id: 5, is_active: true });

        await bufferService.update(5, { is_active: true });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/rm/buffers/5", { method: "PATCH", json: { is_active: true } }],
        ]);
    });

    it("remove calls DELETE /forecast/rm/buffers/:id", async () => {
        apiFetchMock.mockResolvedValueOnce(undefined);

        await bufferService.remove(7);

        expect(apiFetchMock.mock.calls).toEqual([["/forecast/rm/buffers/7", { method: "DELETE" }]]);
    });
});
