import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as positionService from "@/features/rbac/position/position.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

const BASE = "/rbac/positions";

describe("positionService", () => {
    it("list GETs /rbac/positions with division filter", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 20 } as never);
        await positionService.list({ page: 1, take: 20, division_id: "div-1" });
        expect(apiFetchMock).toHaveBeenCalledWith(BASE, {
            searchParams: expect.objectContaining({ division_id: "div-1" }),
        });
    });

    it("create POSTs the full position body", async () => {
        apiFetchMock.mockResolvedValueOnce({} as never);
        const body = { division_id: "div-1", name: "Staff", slug: "staff", is_system: false, permissions: [] };
        await positionService.create(body);
        expect(apiFetchMock).toHaveBeenCalledWith(BASE, { method: "POST", json: body });
    });

    it("update PATCHes /:id (profile only)", async () => {
        apiFetchMock.mockResolvedValueOnce({} as never);
        await positionService.update("p1", { name: "Senior Staff" });
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/p1`, { method: "PATCH", json: { name: "Senior Staff" } });
    });

    it("updatePermissions PUTs /:id/permissions", async () => {
        apiFetchMock.mockResolvedValueOnce({} as never);
        await positionService.updatePermissions("p1", { permissions: ["inventory:view", "inventory:issuance:view"] });
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/p1/permissions`, {
            method: "PUT",
            json: { permissions: ["inventory:view", "inventory:issuance:view"] },
        });
    });

    it("softDelete DELETEs /:id and hardDelete DELETEs /:id/hard", async () => {
        apiFetchMock.mockResolvedValue({ message: "ok" } as never);
        await positionService.softDelete("p1");
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/p1`, { method: "DELETE" });
        await positionService.hardDelete("p1");
        expect(apiFetchMock).toHaveBeenCalledWith(`${BASE}/p1/hard`, { method: "DELETE" });
    });
});
