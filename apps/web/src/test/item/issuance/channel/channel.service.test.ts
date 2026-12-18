import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as channelService from "@/features/item/issuance/channel/channel.service";

// T20: the channel API is mounted at /item/issuance/channels (T9). The old /inventory path answers 404.
describe("item issuance channel service", () => {
    beforeEach(() => {
        vi.mocked(apiFetch).mockReset();
        vi.mocked(apiFetch).mockResolvedValue({} as never);
    });

    it("calls the item issuance path for every endpoint", async () => {
        await channelService.list({ is_active: true, page: 2, take: 20 });
        await channelService.create({ code: "ONLINE", name: "Online" });
        await channelService.update(5, { name: "Online 2" });
        await channelService.deleteChannel(5);

        expect(vi.mocked(apiFetch).mock.calls).toEqual([
            ["/item/issuance/channels", { searchParams: { is_active: true, page: 2, take: 20 } }],
            ["/item/issuance/channels", { method: "POST", json: { code: "ONLINE", name: "Online" } }],
            ["/item/issuance/channels/5", { method: "PATCH", json: { name: "Online 2" } }],
            ["/item/issuance/channels/5", { method: "DELETE" }],
        ]);
    });
});
