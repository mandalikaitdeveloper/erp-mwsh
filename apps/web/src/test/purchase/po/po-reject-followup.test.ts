import { describe, expect, it } from "vitest";
import {
    canFollowUpReject,
    rejectFollowupFormSchema,
    rejectFollowupLabel,
} from "@/features/purchase/po/po-reject-followup";

const row = (overrides: Record<string, unknown> = {}) => ({
    slug: "fu-1",
    po_item_slug: "item-a",
    lot_code: "LOT-1",
    qc_incoming_code: "QCI-1",
    reject_qty: 10,
    qc_reason: "Cetakan cacat",
    status: "PENDING" as const,
    outcome: null,
    reason: null,
    decided_by: null,
    decided_at: null,
    voided_by: null,
    voided_at: null,
    voided_reason: null,
    viewer_can_follow_up: true,
    ...overrides,
});

describe("canFollowUpReject (BR16, AC21)", () => {
    it("shows the action when the server says the viewer may follow up", () => {
        expect(canFollowUpReject(row({ viewer_can_follow_up: true }))).toBe(true);
    });

    it("hides the action for the user who made the QC decision, whatever the status", () => {
        expect(canFollowUpReject(row({ viewer_can_follow_up: false }))).toBe(false);
    });

    it("hides the action on a DONE or VOIDED row even if a stale flag says true", () => {
        expect(canFollowUpReject(row({ status: "DONE", outcome: "REPLACE", viewer_can_follow_up: true }))).toBe(false);
        expect(canFollowUpReject(row({ status: "VOIDED", viewer_can_follow_up: true }))).toBe(false);
    });
});

describe("rejectFollowupFormSchema", () => {
    it("requires a reason (AC8)", () => {
        const result = rejectFollowupFormSchema.safeParse({ outcome: "REPLACE", reason: "  " });
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.message).toBe("Catatan wajib diisi");
    });

    it("accepts both outcomes and limits the reason to 500 characters", () => {
        expect(rejectFollowupFormSchema.safeParse({ outcome: "CLOSE_SHORT", reason: "Tutup" }).success).toBe(true);
        expect(rejectFollowupFormSchema.safeParse({ outcome: "REPLACE", reason: "x".repeat(501) }).success).toBe(false);
        expect(rejectFollowupFormSchema.safeParse({ outcome: "OTHER", reason: "x" }).success).toBe(false);
    });
});

describe("rejectFollowupLabel", () => {
    it("names the waiting, closed and voided states in Indonesian", () => {
        expect(rejectFollowupLabel(row())).toBe("Menunggu tindak lanjut");
        expect(rejectFollowupLabel(row({ status: "DONE", outcome: "REPLACE" }))).toBe("Minta pengganti");
        expect(rejectFollowupLabel(row({ status: "DONE", outcome: "CLOSE_SHORT" }))).toBe("Tutup kurang");
        expect(rejectFollowupLabel(row({ status: "VOIDED" }))).toBe("Dibatalkan oleh koreksi QC");
    });
});
