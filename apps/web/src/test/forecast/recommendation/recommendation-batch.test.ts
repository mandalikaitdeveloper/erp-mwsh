import { describe, expect, test } from "vitest";
import { RequestRecommendationApproveSchema } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import {
    approveBatchWaitingText,
    buildApproveBatch,
    type BatchEmptyUnit,
    type BatchReadyUnit,
} from "@/features/forecast/recommendation/recommendation-batch";
import { FINGERPRINT, LIFECYCLE_ID, MAKER_ID } from "./fixtures";

// The batch builder of the Setujui dialog (BR8, R24, R32, G1, S22): at most 200 entries and 2000 WOs, the empty units of
// the box first, then the ready units in table order, a unit above 2000 WOs alone. Both scopes use it.
const KEY = "5a4f9d7b-0c1e-4ab2-9d3e-546f708192a3";

const ready = (count: number, workOrders: number, from = 0): BatchReadyUnit[] =>
    Array.from({ length: count }, (_, index) => ({
        unit: { kind: "PRODEV", key: `00000000-0000-4000-8000-${String(from + index).padStart(12, "0")}`, month: 3, year: 2027 },
        fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID, work_order_count: workOrders,
    }));
const empty = (count: number, workOrders: number, from = 0): BatchEmptyUnit[] =>
    Array.from({ length: count }, (_, index) => ({
        unit: { kind: "PRODEV", key: `10000000-0000-4000-8000-${String(from + index).padStart(12, "0")}`, month: 3, year: 2027 },
        fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID, work_order_count: workOrders,
    }));
const modes = (entries: ReadonlyArray<{ mode: string }>) => entries.map((entry) => entry.mode);
const workOrdersOf = (units: Array<{ unit: { key: string }; work_order_count: number }>, entries: ReadonlyArray<{ unit: { key: string } }>) =>
    entries.reduce((sum, entry) => sum + units.find((candidate) => candidate.unit.key === entry.unit.key)!.work_order_count, 0);

describe("buildApproveBatch (BR8, S22, G1)", () => {
    test("AC43: 201 ready units of 5 WOs: the first batch holds 200 units (1000 WOs), one unit waits, the next batch holds the last unit", () => {
        const units = ready(201, 5);
        const first = buildApproveBatch({ empty: [], ready: units });
        expect(first.entries).toHaveLength(200);
        expect(first.entries.map((entry) => entry.unit.key)).toEqual(units.slice(0, 200).map(({ unit }) => unit.key));
        expect(workOrdersOf(units, first.entries)).toBe(1000);
        expect(first.waiting).toEqual({ ready: 1, empty: 0 });
        const second = buildApproveBatch({ empty: [], ready: units.slice(200) });
        expect(second.entries).toHaveLength(1);
        expect(second.entries[0]!.unit.key).toBe(units[200]!.unit.key);
        expect(second.waiting).toEqual({ ready: 0, empty: 0 });
    });

    test("AC43b: 3 empty units first, then 197 of the 200 ready units; 3 ready units wait", () => {
        const emptyUnits = empty(3, 0);
        const readyUnits = ready(200, 5);
        const batch = buildApproveBatch({ empty: emptyUnits, ready: readyUnits });
        expect(batch.entries).toHaveLength(200);
        expect(modes(batch.entries)).toEqual([...Array(3).fill("EMPTY"), ...Array(197).fill("SIGNED")]);
        expect(batch.entries.slice(3).map((entry) => entry.unit.key)).toEqual(readyUnits.slice(0, 197).map(({ unit }) => unit.key));
        expect(workOrdersOf([...emptyUnits, ...readyUnits], batch.entries)).toBe(985);
        expect(batch.waiting).toEqual({ ready: 3, empty: 0 });
    });

    test("AC43b: without the empty units the batch fills 200 ready units", () => {
        const batch = buildApproveBatch({ empty: [], ready: ready(200, 5) });
        expect(batch.entries).toHaveLength(200);
        expect(new Set(modes(batch.entries))).toEqual(new Set(["SIGNED"]));
        expect(batch.waiting).toEqual({ ready: 0, empty: 0 });
    });

    test("AC43d: 201 empty units with no WO and 5 ready units: 200 empty entries, no ready unit, 1 empty and 5 ready wait", () => {
        const batch = buildApproveBatch({ empty: empty(201, 0), ready: ready(5, 3) });
        expect(batch.entries).toHaveLength(200);
        expect(new Set(modes(batch.entries))).toEqual(new Set(["EMPTY"]));
        expect(batch.waiting).toEqual({ ready: 5, empty: 1 });
    });

    test("AC43d: a selection of 200 ready units and 1 empty unit with no WO: the empty entry and 199 ready units, 1 ready unit waits", () => {
        const batch = buildApproveBatch({ empty: empty(1, 0), ready: ready(200, 5) });
        expect(batch.entries).toHaveLength(200);
        expect(modes(batch.entries)[0]).toBe("EMPTY");
        expect(modes(batch.entries).filter((mode) => mode === "SIGNED")).toHaveLength(199);
        expect(batch.waiting).toEqual({ ready: 1, empty: 0 });
    });

    test("AC43e: the first ready unit holds 2500 WOs: it goes alone and the 4 other units wait; the next batch holds the 4 units", () => {
        const big = ready(1, 2500, 0);
        const others = ready(4, 10, 1);
        const first = buildApproveBatch({ empty: [], ready: [...big, ...others] });
        expect(first.entries.map((entry) => entry.unit.key)).toEqual([big[0]!.unit.key]);
        expect(first.waiting).toEqual({ ready: 4, empty: 0 });
        const second = buildApproveBatch({ empty: [], ready: others });
        expect(second.entries).toHaveLength(4);
        expect(second.waiting).toEqual({ ready: 0, empty: 0 });
    });

    test("AC43e: the 2500-WO unit is third of 5: the first batch holds the 4 others, the big unit waits and goes alone next", () => {
        const units = ready(5, 10);
        units[2] = { ...units[2]!, work_order_count: 2500 };
        const first = buildApproveBatch({ empty: [], ready: units });
        expect(first.entries.map((entry) => entry.unit.key)).toEqual([0, 1, 3, 4].map((index) => units[index]!.unit.key));
        expect(first.waiting).toEqual({ ready: 1, empty: 0 });
        const second = buildApproveBatch({ empty: [], ready: [units[2]!] });
        expect(second.entries.map((entry) => entry.unit.key)).toEqual([units[2]!.unit.key]);
    });

    test("AC43f: 200 empty units of 11 WOs (2200) and 1 ready unit of 10 WOs: 181 empty entries (1991 WOs), 19 empty and 1 ready wait", () => {
        const emptyUnits = empty(200, 11);
        const readyUnits = ready(1, 10);
        const batch = buildApproveBatch({ empty: emptyUnits, ready: readyUnits });
        expect(batch.entries).toHaveLength(181);
        expect(new Set(modes(batch.entries))).toEqual(new Set(["EMPTY"]));
        expect(workOrdersOf(emptyUnits, batch.entries)).toBe(1991);
        expect(batch.waiting).toEqual({ ready: 1, empty: 19 });
    });

    test("AC43f: the first empty unit holds 2500 WOs of quantity 0: it goes alone and the other empty units wait", () => {
        const emptyUnits = empty(3, 11);
        emptyUnits[0] = { ...emptyUnits[0]!, work_order_count: 2500 };
        const batch = buildApproveBatch({ empty: emptyUnits, ready: ready(1, 5) });
        expect(batch.entries.map((entry) => entry.unit.key)).toEqual([emptyUnits[0]!.unit.key]);
        expect(batch.waiting).toEqual({ ready: 1, empty: 2 });
    });

    test("AC43f: 100 empty units of 11 WOs and 100 ready units of 5 WOs: 200 entries, 1600 WOs, nothing waits", () => {
        const emptyUnits = empty(100, 11);
        const readyUnits = ready(100, 5);
        const batch = buildApproveBatch({ empty: emptyUnits, ready: readyUnits });
        expect(batch.entries).toHaveLength(200);
        expect(modes(batch.entries).slice(0, 100)).toEqual(Array(100).fill("EMPTY"));
        expect(workOrdersOf([...emptyUnits, ...readyUnits], batch.entries)).toBe(1600);
        expect(batch.waiting).toEqual({ ready: 0, empty: 0 });
    });

    test("a unit of exactly 2000 WOs is not above the bound: it enters a batch that stays at 2000", () => {
        const units = [...ready(1, 2000, 0), ...ready(1, 1, 1)];
        const batch = buildApproveBatch({ empty: [], ready: units });
        // The 2000-WO unit fills the bound, so the 1-WO unit waits; the big-unit rule does not apply to 2000.
        expect(batch.entries.map((entry) => entry.unit.key)).toEqual([units[0]!.unit.key]);
        expect(batch.waiting).toEqual({ ready: 1, empty: 0 });
    });

    test("a unit that does not fit the bound waits and the walk goes on with a smaller unit", () => {
        const units = [...ready(199, 10, 0), ...ready(1, 30, 199), ...ready(1, 5, 200)];
        const batch = buildApproveBatch({ empty: [], ready: units });
        expect(batch.entries).toHaveLength(200);
        expect(batch.entries.at(-1)!.unit.key).toBe(units[200]!.unit.key);
        expect(batch.waiting).toEqual({ ready: 1, empty: 0 });
    });

    test("an empty list gives an empty batch and no waiting units", () => {
        expect(buildApproveBatch({ empty: [], ready: [] })).toEqual({ entries: [], waiting: { ready: 0, empty: 0 } });
    });

    test("the entries have the shape of the approve body: SIGNED with the maker sign-off id, EMPTY with the lifecycle id, and the contract accepts them", () => {
        const batch = buildApproveBatch({ empty: empty(1, 0), ready: ready(1, 4) });
        expect(batch.entries).toEqual([
            { mode: "EMPTY", unit: empty(1, 0)[0]!.unit, fingerprint: FINGERPRINT, lifecycle_id: LIFECYCLE_ID },
            { mode: "SIGNED", unit: ready(1, 4)[0]!.unit, fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID },
        ]);
        expect(RequestRecommendationApproveSchema.safeParse({ idempotency_key: KEY, units: batch.entries }).success).toBe(true);
    });
});

describe("approveBatchWaitingText (AC43b, AC43d, AC43e, AC43f)", () => {
    test.each([
        [{ ready: 3, empty: 0 }, "3 unit siap menunggu aksi berikutnya"],
        [{ ready: 5, empty: 1 }, "1 unit kosong dan 5 unit siap menunggu aksi berikutnya"],
        [{ ready: 1, empty: 19 }, "19 unit kosong dan 1 unit siap menunggu aksi berikutnya"],
        [{ ready: 0, empty: 4 }, "4 unit kosong menunggu aksi berikutnya"],
        [{ ready: 0, empty: 0 }, null],
    ])("%j", (waiting, text) => {
        expect(approveBatchWaitingText(waiting)).toBe(text);
    });
});
