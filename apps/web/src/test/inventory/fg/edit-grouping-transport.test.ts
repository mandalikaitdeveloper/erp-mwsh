import { afterEach, expect, test, vi } from "vitest";
import { update } from "@/features/inventory/fg/fg.service";
import { fgGroupingFixture } from "./fg-grouping-fixture";
vi.mock("@/lib/ssr", () => ({ backendOrigin: () => "http://api.test", forwardedCookieHeader: async () => undefined }));
afterEach(() => vi.unstubAllGlobals());
test("PATCH transport serializes explicit detach and preserves partial normal fields", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "success", data: fgGroupingFixture() }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const body = { name: "Renamed", forecast_group_change: { current: { id: "11111111-1111-4111-8111-111111111111", version: 3 }, next: null } };
    await update("fg-a", body);
    expect(fetch).toHaveBeenCalledWith("http://api.test/api/app/inventory/fg/fg-a", expect.objectContaining({ method: "PATCH", body: JSON.stringify(body) }));
});
test("ordinary PATCH transport does not emit create assignment or grouping change", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "success", data: fgGroupingFixture() }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await update("fg-a", { name: "Renamed" });
    expect(fetch.mock.calls[0][1].body).toBe('{"name":"Renamed"}');
});
