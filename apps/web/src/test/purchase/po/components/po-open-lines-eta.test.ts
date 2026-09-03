import { describe, expect, test } from "vitest";
import {
    formatOpenLineEta,
    getOpenLineEtaDays,
    isOpenLineEtaOverdue,
} from "@/features/purchase/po/components/po-open-lines-eta";

const today = new Date(2026, 7, 11); // 2026-08-11, local

describe("getOpenLineEtaDays", () => {
    test("measures whole local calendar days with sign", () => {
        expect(getOpenLineEtaDays(new Date(2026, 7, 11), today)).toBe(0);
        expect(getOpenLineEtaDays(new Date(2026, 7, 12), today)).toBe(1);
        expect(getOpenLineEtaDays(new Date(2026, 7, 16), today)).toBe(5);
        expect(getOpenLineEtaDays(new Date(2026, 7, 7), today)).toBe(-4);
    });
});

describe("formatOpenLineEta", () => {
    test("labels today, tomorrow, future, overdue, and missing dates", () => {
        expect(formatOpenLineEta(new Date(2026, 7, 11), today)).toBe("Hari ini");
        expect(formatOpenLineEta(new Date(2026, 7, 12), today)).toBe("Besok");
        expect(formatOpenLineEta(new Date(2026, 7, 16), today)).toBe("5 hari lagi");
        expect(formatOpenLineEta(new Date(2026, 7, 7), today)).toBe("Terlambat 4 hari");
        expect(formatOpenLineEta(null, today)).toBe("—");
    });
});

describe("isOpenLineEtaOverdue", () => {
    test("flags only a past date", () => {
        expect(isOpenLineEtaOverdue(new Date(2026, 7, 7), today)).toBe(true);
        expect(isOpenLineEtaOverdue(new Date(2026, 7, 12), today)).toBe(false);
        expect(isOpenLineEtaOverdue(null, today)).toBe(false);
    });
});
