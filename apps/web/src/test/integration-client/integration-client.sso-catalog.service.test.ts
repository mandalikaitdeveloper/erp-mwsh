import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import * as service from "@/features/integration-client/integration-client.service";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
beforeEach(() => apiFetchMock.mockReset());

const manifest = {
    format: 1 as const,
    app: "ecommerce",
    permissions: [{ key: "ecommerce:order:read", description: "Lihat order", group: "Order", level: "view" as const, depends_on: [] }],
};

describe("integration-client.service SSO catalog calls", () => {
    test("catalog read, preview, and apply use the sso/catalog sub-resource", async () => {
        apiFetchMock.mockResolvedValue({});
        await service.ssoCatalog("ecommerce");
        await service.previewSsoCatalog("ecommerce", manifest);
        await service.applySsoCatalog("ecommerce", { manifest, catalog_version: 3 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/integration-clients/ecommerce/sso/catalog"],
            ["/integration-clients/ecommerce/sso/catalog/preview", { method: "POST", json: manifest }],
            ["/integration-clients/ecommerce/sso/catalog", { method: "PUT", json: { manifest, catalog_version: 3 } }],
        ]);
    });
});
