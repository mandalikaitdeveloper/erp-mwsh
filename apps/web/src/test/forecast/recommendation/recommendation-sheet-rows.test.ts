import { describe, expect, test } from "vitest";
import type { ResponseRecommendationUnitsRowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import {
    sheetApproveRows,
    sheetBulkStates,
    sheetMonthOptions,
    sheetRowCause,
    SHEET_TABS,
} from "@/features/forecast/recommendation/components/recommendation-sheet-rows";
import { FINGERPRINT, LIFECYCLE_ID, MAKER_ID } from "./fixtures";
import { confirmedEmptyRow, draftRow, emptyRow, legacyEmptyRow, sheetRow, unitAt } from "./sheet-rows.fixtures";

// The enabled conditions and reasons of the four bulk buttons of the Sheet (ui.md → Persetujuan Bulan, README AC9, AC61).

const row = sheetRow;
const draft = draftRow;
const newEmpty = emptyRow;
const confirmedEmpty = confirmedEmptyRow;
const legacyEmpty = legacyEmptyRow;
const guid = (index: number) => unitAt(index).key;

const counts = { all: 9, ready: 3, empty: 2, not_ready: 3, done: 1 };

describe("sheetBulkStates", () => {
    test("no row selected: the three row buttons say 'Pilih unit dulu' (AC9)", () => {
        const states = sheetBulkStates({ selected: [], counts });
        expect(states.approve).toMatchObject({ enabled: false, count: 0, reason: "Pilih unit dulu" });
        expect(states.reject).toMatchObject({ enabled: false, count: 0, reason: "Pilih unit dulu" });
        expect(states.confirmEmpty).toMatchObject({ enabled: false, count: 0, reason: "Pilih unit dulu" });
    });

    test("Setujui (n) counts the selected ready rows only, and a selected row that is not ready gives its own reason", () => {
        const withReady = sheetBulkStates({ selected: [row(1), row(2), draft(3)], counts });
        expect(withReady.approve).toMatchObject({ enabled: true, count: 2, reason: null });
        const notReady = sheetBulkStates({ selected: [draft(3), row(4, { ready: false, blockers: [{ cause: "SIGN_OFF_STALE", owners: ["PPIC"], action: "REJECT_THEN_RESUBMIT" }] })], counts });
        expect(notReady.approve).toMatchObject({ enabled: false, count: 0, reason: "Pilih unit yang siap disetujui" });
    });

    test("Tolak (n) takes the selected new-flow units in Menunggu Approval, a stale one too (BR13)", () => {
        const stale = row(2, { ready: false, blockers: [{ cause: "SIGN_OFF_STALE", owners: ["PPIC"], action: "REJECT_THEN_RESUBMIT" }] });
        expect(sheetBulkStates({ selected: [row(1), stale, draft(3)], counts }).reject).toMatchObject({ enabled: true, count: 2, reason: null });
        expect(sheetBulkStates({ selected: [draft(3)], counts }).reject).toMatchObject({ enabled: false, reason: "Pilih unit yang menunggu approval" });
    });

    test("Konfirmasi Kosong gives its reasons in the order of ui.md (AC61)", () => {
        const reason = (selected: ResponseRecommendationUnitsRowDTO[]) => sheetBulkStates({ selected, counts }).confirmEmpty.reason;
        expect(reason([draft(1)])).toBe("Pilih unit kosong");
        expect(reason([legacyEmpty(1)])).toBe("Unit lama diselesaikan di alur lama");
        expect(reason([confirmedEmpty(1)])).toBe("Unit yang dipilih sudah terkonfirmasi kosong");
        expect(reason([legacyEmpty(1), confirmedEmpty(2)])).toBe("Unit yang dipilih sudah terkonfirmasi kosong");
        expect(reason([newEmpty(1, { unit: { kind: "PRODEV", key: guid(1), month: 1, year: 2027 } }), newEmpty(2, { unit: { kind: "PRODEV", key: guid(2), month: 2, year: 2027 } })]))
            .toBe("Konfirmasi Kosong hanya untuk satu bulan");
    });

    test("Konfirmasi Kosong (k) counts only the new-flow empty units that are not confirmed (AC61, AC43c)", () => {
        const states = sheetBulkStates({ selected: [legacyEmpty(1), newEmpty(2), confirmedEmpty(3)], counts });
        expect(states.confirmEmpty).toMatchObject({ enabled: true, count: 1, reason: null });
    });

    test("Setujui Semua yang Siap (m) reads counts.ready and ignores the selection (AC43)", () => {
        expect(sheetBulkStates({ selected: [], counts }).approveAll).toMatchObject({ enabled: true, count: 3, reason: null });
        expect(sheetBulkStates({ selected: [draft(1)], counts }).approveAll).toMatchObject({ enabled: true, count: 3 });
        const none = sheetBulkStates({ selected: [], counts: { ...counts, ready: 0 } }).approveAll;
        expect(none).toMatchObject({ enabled: false, count: 0, reason: "Tidak ada unit siap" });
    });

    test("without counts (the first page is not loaded) every button waits", () => {
        const states = sheetBulkStates({ selected: [row(1)], counts: null });
        // T61 r1 (R3-R1-F4): the counts of the months on screen are not known yet, so the action waits with its own reason.
        expect(states.approveAll).toMatchObject({ enabled: false, count: 0, reason: "Memuat jumlah unit" });
    });
});

describe("sheetApproveRows", () => {
    test("splits the selection into ready rows, the empty units of the box, and the rows that are named with a cause (AC9)", () => {
        const split = sheetApproveRows([row(1), row(2), draft(3), newEmpty(4), legacyEmpty(5), confirmedEmpty(6)]);
        expect(split.ready.map((r) => r.label)).toEqual(["Prodev 1", "Prodev 2"]);
        expect(split.ready[0]).toMatchObject({ fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID, lifecycle_id: LIFECYCLE_ID, work_order_count: 5 });
        expect(split.empty.map((r) => r.label)).toEqual(["Prodev 4"]);
        expect(split.empty[0]).toMatchObject({ fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID, work_order_count: 0 });
        expect(split.notReady.map((r) => [r.label, r.cause])).toEqual([
            ["Prodev 3", "Belum diajukan PPIC"],
            ["Prodev 5", "Unit masih memakai alur lama"],
            ["Prodev 6", "Sudah dikonfirmasi kosong"],
        ]);
        expect(split.notReady[0]?.month).toEqual({ month: 1, year: 2027 });
    });
});

describe("sheetRowCause and tabs", () => {
    test("the first blocker gives the cause; with no blocker the stage gives it", () => {
        expect(sheetRowCause(draft(1))).toBe("Belum diajukan PPIC");
        expect(sheetRowCause(draft(2, { blockers: [] }))).toBe("Belum diajukan PPIC");
        expect(sheetRowCause(row(3, { stage: "REVISION_REQUIRED", ready: false, blockers: [] }))).toBe("Perlu revisi");
    });

    test("five tabs with their label, filter, count key, and empty text (ui.md → States)", () => {
        expect(SHEET_TABS.map(({ label, filter, countKey, emptyText }) => [label, filter, countKey, emptyText])).toEqual([
            ["Semua", "ALL", "all", "Tidak ada unit"],
            ["Siap", "READY", "ready", "Tidak ada unit siap"],
            ["Kosong", "EMPTY", "empty", "Tidak ada unit kosong"],
            ["Belum Siap", "NOT_READY", "not_ready", "Tidak ada unit belum siap"],
            ["Selesai", "DONE", "done", "Belum ada unit selesai"],
        ]);
    });
});

describe("sheetMonthOptions", () => {
    test("12 months from the read month, across a year end", () => {
        const options = sheetMonthOptions({ month: 11, year: 2026 });
        expect(options).toHaveLength(12);
        expect(options[0]).toEqual({ month: 11, year: 2026 });
        expect(options[2]).toEqual({ month: 1, year: 2027 });
        expect(options[11]).toEqual({ month: 10, year: 2027 });
    });

    // T61 r1 (R3-R1-F9, FF05): the contract accepts years 2000 to 2100 only.
    test("from December 2100 the only option is that month, never a month of 2101", () => {
        expect(sheetMonthOptions({ month: 12, year: 2100 })).toEqual([{ month: 12, year: 2100 }]);
        expect(sheetMonthOptions({ month: 10, year: 2100 }).map(({ month, year }) => `${month}-${year}`)).toEqual(["10-2100", "11-2100", "12-2100"]);
    });
});

// T61 r1 (R3-R1-F1, F3, F4): act-as, the limits of the contract, and the counts that wait for their month.
describe("sheetBulkStates: act-as, limits, and unknown counts", () => {
    const many = (count: number, overrides: Record<string, unknown> = {}) => Array.from({ length: count }, (_, index) => row(index + 1, overrides));

    test("act-as holds the four buttons with the reason and keeps their counts", () => {
        const states = sheetBulkStates({ selected: [row(1)], counts, actAs: true });
        for (const id of ["approve", "reject", "confirmEmpty", "approveAll"] as const) {
            expect(states[id]).toMatchObject({ enabled: false, reason: "Tidak bisa dilakukan saat act-as" });
        }
    });

    test("Tolak and Konfirmasi Kosong hold above 200 units, with the limit as the reason", () => {
        expect(sheetBulkStates({ selected: many(201), counts }).reject).toMatchObject({ enabled: false, count: 201, reason: "Pilih paling banyak 200 unit" });
        const empties = Array.from({ length: 201 }, (_, index) => newEmpty(index + 1));
        expect(sheetBulkStates({ selected: empties, counts }).confirmEmpty).toMatchObject({ enabled: false, count: 201, reason: "Pilih paling banyak 200 unit" });
        expect(sheetBulkStates({ selected: many(200), counts }).reject).toMatchObject({ enabled: true, count: 200 });
    });

    test("Tolak holds when several units hold more than 2000 WOs together, and one unit above 2000 WOs stays live (BR8)", () => {
        expect(sheetBulkStates({ selected: many(2, { work_order_count: 1100 }), counts }).reject)
            .toMatchObject({ enabled: false, reason: "Terlalu banyak WO dalam satu aksi. Kurangi unit yang dipilih." });
        expect(sheetBulkStates({ selected: many(1, { work_order_count: 2500 }), counts }).reject).toMatchObject({ enabled: true, count: 1 });
    });

    test("counts not read yet hold Setujui Semua yang Siap with its own reason", () => {
        expect(sheetBulkStates({ selected: [], counts: null }).approveAll).toMatchObject({ enabled: false, reason: "Memuat jumlah unit" });
    });
});
