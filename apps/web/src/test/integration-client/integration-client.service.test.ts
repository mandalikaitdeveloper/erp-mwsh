import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import * as service from "@/features/integration-client/integration-client.service";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
beforeEach(() => apiFetchMock.mockReset());

describe("integration-client.service", () => {
    test("list and detail read from /integration-clients", async () => {
        apiFetchMock.mockResolvedValue({});
        await service.list({ status: "ACTIVE", page: 2 });
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients", { searchParams: { status: "ACTIVE", page: 2 } });
        await service.detail("pos_main");
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients/pos_main");
    });

    test("create posts, update puts a partial body without code", async () => {
        apiFetchMock.mockResolvedValue({});
        const body = { code: "pos", name: "POS", scopes: ["integration:catalog:read" as const] };
        await service.create(body);
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients", { method: "POST", json: body });
        await service.update("pos", { name: "POS 2" });
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients/pos", { method: "PUT", json: { name: "POS 2" } });
    });

    test("status and key actions post to their sub-resources", async () => {
        apiFetchMock.mockResolvedValue({});
        await service.suspend("pos");
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients/pos/suspend", { method: "POST" });
        await service.activate("pos");
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients/pos/activate", { method: "POST" });
        await service.createKey("pos", { label: "prod", expires_at: null });
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients/pos/keys", { method: "POST", json: { label: "prod", expires_at: null } });
        await service.revokeKey("pos", "k7f3a9c2");
        expect(apiFetchMock).toHaveBeenCalledWith("/integration-clients/pos/keys/k7f3a9c2/revoke", { method: "POST" });
    });

    test("the outlet search reads /integration-clients/stock-location-options; update sends stock_outlet_slugs", async () => {
        apiFetchMock.mockResolvedValue({});
        await service.stockLocationOptions({ search: "kem", page: 1, take: 20 });
        await service.update("pos", { stock_outlet_slugs: ["kemang"] });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/integration-clients/stock-location-options", { searchParams: { search: "kem", page: 1, take: 20 } }],
            ["/integration-clients/pos", { method: "PUT", json: { stock_outlet_slugs: ["kemang"] } }],
        ]);
    });
});
