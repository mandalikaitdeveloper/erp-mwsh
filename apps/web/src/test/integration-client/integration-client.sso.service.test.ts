import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import * as service from "@/features/integration-client/integration-client.service";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
beforeEach(() => apiFetchMock.mockReset());

describe("integration-client.service SSO calls", () => {
    test("settings, secret create, and secret revoke use the sso sub-resource", async () => {
        apiFetchMock.mockResolvedValue({});
        const settings = {
            sso_enabled: true, sso_access_permission: "sso:drp:access", sso_redirect_uris: ["https://drp.example/callback"],
            sso_backchannel_logout_uri: null, sso_launch_url: "https://drp.example",
        };
        await service.updateSso("drp", settings);
        await service.createSsoSecret("drp", { label: "prod" });
        await service.revokeSsoSecret("drp", "abcd1234");

        expect(apiFetchMock.mock.calls).toEqual([
            ["/integration-clients/drp/sso", { method: "PUT", json: settings }],
            ["/integration-clients/drp/sso/secrets", { method: "POST", json: { label: "prod" } }],
            ["/integration-clients/drp/sso/secrets/abcd1234/revoke", { method: "POST" }],
        ]);
    });
});
