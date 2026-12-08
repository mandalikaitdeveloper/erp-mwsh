import { afterEach, expect, test, vi } from "vitest";
import { update } from "@/features/inventory/fg/fg.service";
import { fgGroupingFixture } from "./fg-grouping-fixture";
vi.mock("@/lib/ssr", () => ({ backendOrigin: () => "http://api.test", forwardedCookieHeader: async () => undefined }));
afterEach(() => vi.unstubAllGlobals());
test("PATCH transport sends the partial body and no forecast field (BR13)", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "success", data: fgGroupingFixture() }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await update("fg-a", { name: "Renamed" });
    expect(fetch.mock.calls[0][1].body).toBe('{"name":"Renamed"}');
});
