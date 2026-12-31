import { describe, expect, test } from "vitest";
import { PO_PROCESS_DEADLINE_DAYS, poProcessDeadline, poProcessDeadlineText } from "@/features/purchase/po/po-process-deadline";

// 2026-12-31 10:00 WIB.
const CREATED = "2026-12-31T03:00:00.000Z";
const wib = (value: string) => new Date(`${value}+07:00`);
const draft = { status: "DRAFT", created_at: CREATED } as const;

describe("PO process deadline (H+7, Asia/Jakarta)", () => {
    test("counts seven calendar days from the creation day", () => {
        expect(PO_PROCESS_DEADLINE_DAYS).toBe(7);
        expect(poProcessDeadline(draft, new Date("2026-12-31T05:00:00.000Z")))
            .toEqual({ day: "2027-01-07", daysLeft: 7, tone: "normal" });
    });

    test("uses the WIB day of created_at across the midnight boundary", () => {
        const late = { status: "DRAFT", created_at: "2026-12-31T17:30:00.000Z" } as const;
        expect(poProcessDeadline(late, wib("2027-01-01T09:00:00"))?.day).toBe("2027-01-08");
    });

    test.each([
        ["2027-01-04T12:00:00", 3, "normal", null],
        ["2027-01-05T12:00:00", 2, "soon", "Sisa 2 hari"],
        ["2027-01-06T12:00:00", 1, "soon", "Sisa 1 hari"],
        ["2027-01-07T12:00:00", 0, "soon", "Batas hari ini"],
        ["2027-01-07T23:30:00", 0, "soon", "Batas hari ini"],
        ["2027-01-08T00:30:00", -1, "overdue", "Lewat 1 hari"],
        ["2027-01-10T12:00:00", -3, "overdue", "Lewat 3 hari"],
    ] as const)("at %s WIB: daysLeft %i, tone %s", (now, daysLeft, tone, suffix) => {
        const result = poProcessDeadline(draft, wib(now));
        expect(result).toEqual({ day: "2027-01-07", daysLeft, tone });
        expect(result && poProcessDeadlineText(result)).toEqual({ label: "Batas Ordered", date: "07/01/2027", suffix });
    });

    test("applies to PENDING_APPROVAL", () => {
        expect(poProcessDeadline({ status: "PENDING_APPROVAL", created_at: CREATED }, wib("2027-01-10T12:00:00")))
            .toEqual({ day: "2027-01-07", daysLeft: -3, tone: "overdue" });
    });

    test.each(["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"] as const)("returns null for %s", (status) => {
        expect(poProcessDeadline({ status, created_at: CREATED }, wib("2027-01-10T12:00:00"))).toBeNull();
    });

    test("reads an ISO string and a Date the same way", () => {
        const now = wib("2027-01-05T12:00:00");
        expect(poProcessDeadline({ status: "DRAFT", created_at: new Date(CREATED) }, now)).toEqual(poProcessDeadline(draft, now));
    });
});
