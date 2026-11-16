import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "@/lib/api";
import * as service from "@/features/me/sso/sso.service";
import { SSO_KEY, ssoQueries } from "@/features/me/sso/sso.queries";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
beforeEach(() => apiFetchMock.mockReset());

const request = {
    client_id: "drp", redirect_uri: "https://drp.example/callback", response_type: "code" as const, scope: "openid profile",
    state: "s1", nonce: "n1", code_challenge: "a".repeat(43), code_challenge_method: "S256" as const,
};

describe("sso.service", () => {
    test("authorize posts the query parameters unchanged; apps reads the own app list", async () => {
        apiFetchMock.mockResolvedValue({});
        await service.authorize(request);
        await service.apps();

        expect(apiFetchMock.mock.calls).toEqual([
            ["/me/sso/authorize", { method: "POST", json: request }],
            ["/me/sso/apps"],
        ]);
    });
});

describe("sso.queries", () => {
    test("the app list key nests under the root key", () => {
        expect(ssoQueries.apps().queryKey).toEqual([SSO_KEY, "apps"]);
    });

    test("the app list queryFn calls the service once", async () => {
        apiFetchMock.mockResolvedValue([]);
        await ssoQueries.apps().queryFn?.({} as never); // reason: queryFn context is unused by the factory
        expect(apiFetchMock.mock.calls).toEqual([["/me/sso/apps"]]);
    });
});
