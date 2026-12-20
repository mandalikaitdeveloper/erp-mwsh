import { describe, test, expect, vi, beforeEach, type Mock } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as poService from "@/features/purchase/po/po.service";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
const calls = () => apiFetchMock.mock.calls;

const body = {
    idempotency_key: "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f",
    expected_version: 5,
    outcome: "REPLACE" as const,
    reason: "Cetakan cacat",
};

const decision = (overrides: Record<string, unknown> = {}) => ({
    followup: {
        slug: "fu-1",
        status: "DONE",
        outcome: "REPLACE",
        reason: "Cetakan cacat",
        decided_by: "buyer@test.local",
        decided_at: "2026-11-21T03:00:00.000Z",
    },
    version: 6,
    ...overrides,
});

beforeEach(() => {
    apiFetchMock.mockReset();
});

describe("po.service rejectFollowup", () => {
    test("decideRejectFollowup posts the outcome to the follow-up route and parses the decision", async () => {
        apiFetchMock.mockResolvedValueOnce(decision());
        const result = await poService.decideRejectFollowup("po/a b", "fu/1", body);
        expect(calls()).toEqual([["/purchase/po/po%2Fa%20b/reject-followups/fu%2F1", { method: "POST", json: body }]]);
        expect(result.version).toBe(6);
        expect(result.followup.outcome).toBe("REPLACE");
        expect(result.followup.decided_at).toBeInstanceOf(Date);
    });

    test("a replayed response keeps the replayed flag", async () => {
        apiFetchMock.mockResolvedValueOnce(decision({ replayed: true }));
        const result = await poService.decideRejectFollowup("po-a", "fu-1", body);
        expect(result.replayed).toBe(true);
    });

    test("a response that breaks the contract is rejected", async () => {
        apiFetchMock.mockResolvedValueOnce({ followup: { slug: "fu-1" } });
        await expect(poService.decideRejectFollowup("po-a", "fu-1", body)).rejects.toThrow();
    });
});

describe("po.service rejectFollowupPhotoLink (lot-inspection AB12)", () => {
    const link = { url: "https://files.example.com/a.jpg?sig=1", expires_at: "2026-12-16T03:05:00.000Z" };

    test("reads the link of one photo through the PO", async () => {
        apiFetchMock.mockResolvedValueOnce(link);
        expect((await poService.rejectFollowupPhotoLink("po/a", "foto 1")).url).toBe(link.url);
        expect(calls()).toEqual([["/purchase/po/po%2Fa/reject-followups/photos/foto%201"]]);
    });

    test("refuses an address that is no safe file link", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...link, url: "javascript:alert(1)" });
        await expect(poService.rejectFollowupPhotoLink("po-a", "photo-1")).rejects.toMatchObject({ status: 502, message: "Tautan foto tidak aman." });
    });
});
