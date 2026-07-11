import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as divisionService from "@/features/rbac/division/division.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

const BASE = "/rbac/divisions";

describe("divisionService", () => {
    it("list GETs /rbac/divisions with query params", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 20 } as never);
        await divisionService.list({ page: 1, take: 20, search: "ops" });
        expect(apiFetchMock).toHaveBeenCalledWith(BASE, {
            searchParams: expect.objectContaining({ page: 1, take: 20, search: "ops" }),
        });
    });

    it("create POSTs name+slug", async () => {
        apiFetchMock.mockResolvedValueOnce({} as never);
        await divisionService.create({ name: "Operasional", slug: "operasional" });
        expect(apiFetchMock).toHaveBeenCalledWith(BASE, {
            method: "POST",
            json: { name: "Operasional", slug: "operasional" },
        });
    });

    it("update PATCHes /:id partial", async () => {
        apiFetchMock.mockResolvedValueOnce({} as never);
        await divisionService.update("abc", { name: "Ops" });
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/abc`, { method: "PATCH", json: { name: "Ops" } });
    });

    it("changeVisibility PATCHes /:id/visibility with action query", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "ok" } as never);
        await divisionService.changeVisibility("abc", "hide");
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/abc/visibility`, {
            method: "PATCH",
            searchParams: { action: "hide" },
        });
    });

    it("hardDelete DELETEs /:id/hard", async () => {
        apiFetchMock.mockResolvedValueOnce({ message: "ok" } as never);
        await divisionService.hardDelete("abc");
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/abc/hard`, { method: "DELETE" });
    });
});
