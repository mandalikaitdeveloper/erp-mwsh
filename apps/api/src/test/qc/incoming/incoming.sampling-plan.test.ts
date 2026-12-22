import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import pg from "pg";
import {
    QueryQCIncomingSchema,
    ResponseQCIncomingSamplingPlansSchema,
    ResponseQCIncomingSchema,
    type QCSamplingPlanApplicableDTO,
    type QCSamplingPlanDTO,
    type QCSamplingPlanNotApplicableDTO,
    type QCSamplingPlanReasonDTO,
    type QCSamplingPlanStoredDTO,
    type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as samplingStandardService from "../../../modules/application/qc/sampling-standard/sampling-standard.service.js";
import {
    commitTemplateDraft,
    commitTemplateVersion,
    connectTestClient,
    matrixOf,
    type MatrixRange,
    type PlanValues,
    type StandardRow,
} from "../sampling-standard/sampling-standard.fixture.js";
import { staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { auth, BASE, token } from "./incoming.routes.fixture.js";
import {
    cleanupPlanIncoming,
    commitArchive,
    commitDefaultMove,
    countedLot,
    publishNamedVersion,
    seedPlanIncoming,
    type PlanItemInput,
    type PlanLotInput,
    type SeededPlanIncoming,
    type StoredPlanInput,
} from "./incoming.sampling-plan.fixture.js";

// T14 (plan 2026-12-04-qc-sampling-standard): the sampling plan of each lot in the Incoming detail
// (docs/modules/qc/sampling-standard/api.md → Sampling plan in the Incoming detail, Plan key; flow.md → Main flow — plan of a lot).
// Each test commits its own versions, Incoming, decisions, and plan rows; every hook removes them (cleanupQcRows, L494).

const observer = await connectTestClient();
afterAll(async () => {
    await observer.end();
});
beforeEach(async () => {
    await cleanupPlanIncoming();
});
afterEach(async () => {
    setSystemTime();
    await cleanupPlanIncoming();
});

type LotView = NonNullable<ResponseQCIncomingDTO["items"]>[number]["lots"][number];

const PLAN_KEY = /^[0-9a-f]{64}$/;

const detailOf = (slug: string): Promise<ResponseQCIncomingDTO> => incomingService.detail(slug, SYSTEM_ACTOR);
const lotsOf = (view: ResponseQCIncomingDTO): LotView[] => (view.items ?? []).flatMap((item) => item.lots);
const lotOf = (view: ResponseQCIncomingDTO, slug: string): LotView => {
    const lot = lotsOf(view).find((candidate) => candidate.slug === slug);
    if (!lot) throw new Error(`the detail has no lot ${slug}`);
    return lot;
};
/** The plan field of lot `index` (input order) in a fresh detail read. */
const planOf = async (seeded: SeededPlanIncoming, index = 0): Promise<QCSamplingPlanDTO | undefined> =>
    lotOf(await detailOf(seeded.slug), seeded.lot_slugs[index]!).sampling_plan;

/** Version n of the golden set (T10.6): the template matrix, Level III, the full-inspection limit 3, IK.QC.01.01 Rev 00. */
const publishVersion = (versionNumber: number, input: { effective_from?: string; ranges?: readonly MatrixRange[] } = {}): Promise<StandardRow> =>
    commitTemplateVersion(observer, versionNumber, {
        default_level: "III",
        full_inspection_limit: 3,
        document_code: "IK.QC.01.01",
        revision: "Rev 00",
        effective_from: input.effective_from ?? "2026-07-13",
        ...(input.ranges && { ranges: input.ranges }),
    });

const pcsItem = (...lots: PlanLotInput[]): PlanItemInput => ({ rm_unit: "PCS", lots });
/**
 * The version of a stored plan. Without `name`, the fixture name: the slug of the version (sampling-standard.fixture.ts →
 * standardInsert).
 */
const label = (standard: StandardRow, versionNumber: number, name = standard.slug) => ({
    slug: standard.slug, version_number: versionNumber, document_code: "IK.QC.01.01", revision: "Rev 00", name,
});
/** The version of a live plan: the stored label and the default mark of today (plan 2026-12-09, api.md → Sampling plan). */
const liveLabel = (standard: StandardRow, versionNumber: number, isDefault = true) => ({ ...label(standard, versionNumber), is_default: isDefault });

/** A stored plan row of Level III without a full inspection: n unit and Ac equal the cell values. */
const storedRow = (standard: StandardRow, lotQty: number, range: [number, number | null], sampleSize: number, ac: number): PlanValues => ({
    standard_id: standard.id,
    level: "III",
    lot_min: range[0],
    lot_max: range[1],
    lot_qty: String(lotQty),
    cell_sample_size: sampleSize,
    cell_ac: ac,
    sample_size: sampleSize,
    ac,
    full_inspection_reason: null,
});

/**
 * The wire form of a stored plan row of `storedRow`. A row without `was_default` and `chosen_reason` is a plan stored
 * before plan 2026-12-09: both read empty, so it shows no default mark (AC31).
 */
const storedPlan = (standard: StandardRow, versionNumber: number, row: StoredPlanInput, name = standard.slug): QCSamplingPlanStoredDTO => ({
    state: "APPLICABLE",
    standard: label(standard, versionNumber, name),
    level: row.level,
    lot_min: row.lot_min,
    lot_max: row.lot_max,
    lot_qty: Number(row.lot_qty),
    is_provisional: false,
    cell_sample_size: row.cell_sample_size,
    cell_ac: row.cell_ac,
    sample_size: row.sample_size,
    ac: row.ac,
    re: row.ac + 1,
    full_inspection: row.full_inspection_reason,
    was_default: row.was_default ?? null,
    chosen_reason: row.chosen_reason ?? null,
});

/** The wire form of a NOT_APPLICABLE plan (api.md → state table rows 2 to 5): UNIT_NOT_PCS also shows the effective unit. */
const notApplicable = (reason: QCSamplingPlanReasonDTO, unit?: string): QCSamplingPlanNotApplicableDTO => {
    const plan_key: string = expect.stringMatching(PLAN_KEY);
    if (reason !== "UNIT_NOT_PCS") return { state: "NOT_APPLICABLE", reason, plan_key };
    if (unit === undefined) throw new Error("a UNIT_NOT_PCS plan shows the effective unit");
    return { state: "NOT_APPLICABLE", reason, unit, plan_key };
};

// ─── T14.1, T14.2: provisional, counted, and ranges (AC13, AC14) ──────────────

describe("T14.1 provisional and counted (AC13)", () => {
    test("T14.1 a PCS lot received 152 and not counted gives n unit 50, Ac 5, Re 6 with the provisional mark", async () => {
        const version = await publishVersion(1);
        const seeded = await seedPlanIncoming([pcsItem({ received: "152" })]);

        expect(await planOf(seeded)).toEqual({
            state: "APPLICABLE",
            standard: liveLabel(version, 1),
            level: "III",
            lot_min: 151,
            lot_max: 280,
            lot_qty: 152,
            is_provisional: true,
            cell_sample_size: 50,
            cell_ac: 5,
            sample_size: 50,
            ac: 5,
            re: 6,
            full_inspection: null,
            plan_key: expect.stringMatching(PLAN_KEY),
        });
    });

    test("T14.1 the same lot counted as 150 gives n unit 32, Ac 3, Re 4 without the provisional mark", async () => {
        const version = await publishVersion(1);
        const seeded = await seedPlanIncoming([pcsItem({ received: "152", counted: "150" })]);

        expect(await planOf(seeded)).toEqual({
            state: "APPLICABLE",
            standard: liveLabel(version, 1),
            level: "III",
            lot_min: 91,
            lot_max: 150,
            lot_qty: 150,
            is_provisional: false,
            cell_sample_size: 32,
            cell_ac: 3,
            sample_size: 32,
            ac: 3,
            re: 4,
            full_inspection: null,
            plan_key: expect.stringMatching(PLAN_KEY),
        });
    });
});

describe("T14.2 ranges (AC14)", () => {
    test.each([
        ["T14.2 a counted lot of 10.000 uses the range 3.201–10.000 × Level III: 315, Ac 21, Re 22", "10000", 3201, 10000],
        ["T14.2 a counted lot of 600.000 uses the range from 500.001: 315, Ac 21, Re 22", "600000", 500001, null],
    ] as const)("%s", async (_name, quantity, lotMin, lotMax) => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([pcsItem({ received: quantity, counted: quantity })]);

        expect(await planOf(seeded)).toMatchObject({
            state: "APPLICABLE", level: "III", lot_min: lotMin, lot_max: lotMax, lot_qty: Number(quantity),
            is_provisional: false, cell_sample_size: 315, cell_ac: 21, sample_size: 315, ac: 21, re: 22, full_inspection: null,
        });
    });
});

// ─── T11 (plan 2026-12-09): the default selects the version, the date does not (BR11) ─
// These cases replace T14.3, which proved the old BR6 (the latest effective date on or before the Jakarta day wins,
// and the higher number on equal dates). sampling-standard-simplify BR11 removes that rule (L234).

describe("T11 BR11 the default version gives the lot plan, not the effective date", () => {
    const versionAt = async (seeded: SeededPlanIncoming, instant: string): Promise<number | undefined> => {
        setSystemTime(new Date(instant));
        const plan = await planOf(seeded);
        setSystemTime();
        return plan?.state === "APPLICABLE" ? plan.standard.version_number : undefined;
    };

    test("T11 version 2 with a later effective date does not replace the default version 1, before or after that day", async () => {
        await publishVersion(1, { effective_from: "2026-07-13" });
        await publishVersion(2, { effective_from: "2026-12-10" });
        const seeded = await seedPlanIncoming([pcsItem(countedLot("150"))]);

        expect(await versionAt(seeded, "2026-12-09T16:59:59.000Z")).toBe(1);
        expect(await versionAt(seeded, "2026-12-09T17:00:00.000Z")).toBe(1);
    });

    test("T11 a default version whose effective date is in the future still gives the plan", async () => {
        const version = await publishVersion(1, { effective_from: "2099-12-31" });
        const seeded = await seedPlanIncoming([pcsItem(countedLot("150"))]);

        expect(await planOf(seeded)).toMatchObject({ state: "APPLICABLE", standard: liveLabel(version, 1), sample_size: 32, ac: 3 });
    });

    test("T11 after the default moves to version 2, the plan uses version 2 with its name and the default mark", async () => {
        await publishVersion(1);
        const two = await publishVersion(2);
        const seeded = await seedPlanIncoming([pcsItem(countedLot("150"))]);
        expect(await planOf(seeded)).toMatchObject({ standard: { version_number: 1, is_default: true } });

        await commitDefaultMove(observer, two);

        expect(await planOf(seeded)).toMatchObject({ state: "APPLICABLE", standard: liveLabel(two, 2) });
    });
});

// ─── T14.4, T14.5: reasons and the bound (AC12, AC21, AC22, AC32, AB6) ────────

describe("T14.4 reasons on the read", () => {
    test("T14.4 QTY_NOT_WHOLE for a PCS lot of 100,50 (AC21)", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([pcsItem({ received: "100.50", counted: "100.50" })]);

        expect(await planOf(seeded)).toEqual(notApplicable("QTY_NOT_WHOLE"));
    });

    // Plan 2026-12-09 T11: NO_ACTIVE_STANDARD now means that no version is the default, so no version is PUBLISHED (BR9).
    // The case of a future effective date moved to T11 BR11: such a default version gives a plan.
    test("T14.4 NO_ACTIVE_STANDARD for a PCS lot when only a draft exists (AC22, BR9)", async () => {
        await commitTemplateDraft(observer, { default_level: "III", full_inspection_limit: 3 });
        const seeded = await seedPlanIncoming([pcsItem({ received: "150", counted: "150" })]);

        expect(await planOf(seeded)).toEqual(notApplicable("NO_ACTIVE_STANDARD"));
    });

    test("T14.4 UNIT_NOT_PCS with unit ML for an ML lot (AC12)", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([{ rm_unit: "ML", lots: [{ received: "150", counted: "150" }] }]);

        expect(await planOf(seeded)).toEqual(notApplicable("UNIT_NOT_PCS", "ML"));
    });

    test("T14.4 UNIT_NOT_PCS with unit ROLL for a ROLL lot without an active version: the one reason is the unit (AC32)", async () => {
        const seeded = await seedPlanIncoming([{ rm_unit: "ROLL", lots: [{ received: "150", counted: "150" }] }]);

        expect(await planOf(seeded)).toEqual(notApplicable("UNIT_NOT_PCS", "ROLL"));
    });

    // Main's case "UNIT_NOT_PCS with an empty unit for a lot without a unit" is dropped by BR5: an item always has a unit, so the lot of an
    // item has no empty unit (the unit is read by id from the PO line and the item). The ROLL case above is the same reason with a unit.

    test("T14.4 QTY_ABOVE_LIMIT for a PCS lot of 1.000.000.000.000", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([pcsItem({ received: "1000000000000", counted: "1000000000000" })]);

        expect(await planOf(seeded)).toEqual(notApplicable("QTY_ABOVE_LIMIT"));
    });
});

describe("T14.5 bound (AB6, api.md → lot_qty)", () => {
    test("T14.5 a counted lot of 999.999.999.999 gives lot_qty as that JSON whole number", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([pcsItem({ received: "999999999999", counted: "999999999999" })]);

        const view = await detailOf(seeded.slug);
        const wire = JSON.stringify(view);

        expect(lotOf(view, seeded.lot_slugs[0]!).sampling_plan).toMatchObject({ state: "APPLICABLE", lot_qty: 999_999_999_999, lot_min: 500001, lot_max: null });
        expect(wire).toContain(`"lot_qty":999999999999,`);
        expect(ResponseQCIncomingSchema.safeParse(JSON.parse(wire)).success).toBe(true);
    });
});

// ─── T14.6: the unit source ───────────────────────────────────────────────────

describe("T14.6 unit source", () => {
    test("T14.6 the unit is the unit of the item: PCS gives a plan, ROLL shows ROLL", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([
            { rm_unit: "PCS", lots: [{ received: "150", counted: "150" }] },
            { rm_unit: "ROLL", lots: [{ received: "150", counted: "150" }] },
        ]);

        const view = await detailOf(seeded.slug);

        expect(lotOf(view, seeded.lot_slugs[0]!).sampling_plan).toMatchObject({ state: "APPLICABLE", sample_size: 32 });
        expect(lotOf(view, seeded.lot_slugs[1]!).sampling_plan).toEqual(notApplicable("UNIT_NOT_PCS", "ROLL"));
    });

    // Back-merge BR5 (item unit): main's rule "a text snapshot wins over the RM unit" is gone. The unit is found by id on the PO line and its
    // item, never by the text snapshot (`lot-unit.shared.ts`), so a snapshot changes nothing.
    test("T14.6 the text snapshot of the Incoming item is ignored: PCS stays PCS under an ML snapshot, ML stays ML under a PCS snapshot", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([
            { rm_unit: "PCS", uom_snapshot: "ML", lots: [{ received: "150", counted: "150" }] },
            { rm_unit: "ML", uom_snapshot: "PCS", lots: [{ received: "150", counted: "150" }] },
        ]);

        const view = await detailOf(seeded.slug);

        expect(lotOf(view, seeded.lot_slugs[0]!).sampling_plan).toMatchObject({ state: "APPLICABLE", sample_size: 32 });
        expect(lotOf(view, seeded.lot_slugs[1]!).sampling_plan).toEqual(notApplicable("UNIT_NOT_PCS", "ML"));
    });
});

// ─── T14.7: plan_key (BR12) ───────────────────────────────────────────────────

describe("T14.7 plan_key", () => {
    const holdLots = (): PlanItemInput[] => [
        pcsItem({ received: "150", counted: "150" }, { received: "100.50", counted: "100.50" }),
        { rm_unit: "ML", lots: [{ received: "150", counted: "150" }] },
    ];
    /** The plans of the lots in input order: items of one create tie on created_at, so the detail orders them by random id. */
    const plansOf = (seeded: SeededPlanIncoming, view: ResponseQCIncomingDTO) => seeded.lot_slugs.map((slug) => lotOf(view, slug).sampling_plan);
    const keysOf = (seeded: SeededPlanIncoming, view: ResponseQCIncomingDTO): Array<string | undefined> => plansOf(seeded, view).map((plan) => plan?.plan_key);

    test("T14.7 each plan of a lot with HOLD carries a plan_key: applicable, QTY_NOT_WHOLE, and UNIT_NOT_PCS", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming(holdLots());

        const view = await detailOf(seeded.slug);

        expect(plansOf(seeded, view).map((plan) => plan?.state)).toEqual(["APPLICABLE", "NOT_APPLICABLE", "NOT_APPLICABLE"]);
        expect(keysOf(seeded, view)).toEqual([expect.stringMatching(PLAN_KEY), expect.stringMatching(PLAN_KEY), expect.stringMatching(PLAN_KEY)]);
    });

    test("T14.7 two reads of an unchanged lot give equal keys", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming(holdLots());

        const first = keysOf(seeded, await detailOf(seeded.slug));
        const second = keysOf(seeded, await detailOf(seeded.slug));

        expect(first.every((key) => key !== undefined && PLAN_KEY.test(key))).toBe(true);
        expect(second).toEqual(first);
    });

    test("T14.7 the key of an applicable plan changes after the default moves to another version (BR14), and not after a publish alone", async () => {
        await publishVersion(1, { effective_from: "2026-07-13" });
        const seeded = await seedPlanIncoming(holdLots());
        const before = await planOf(seeded);

        const two = await publishVersion(2, { effective_from: "2026-07-14" });
        const published = await planOf(seeded);
        await commitDefaultMove(observer, two);
        const after = await planOf(seeded);
        // The keys as text before any toMatchObject: an asymmetric matcher must not stand in for a compared key.
        const [beforeKey, publishedKey, afterKey] = [before?.plan_key, published?.plan_key, after?.plan_key];

        expect([beforeKey, publishedKey, afterKey].every((key) => typeof key === "string" && PLAN_KEY.test(key))).toBe(true);
        expect(publishedKey).toBe(beforeKey);
        expect(afterKey).not.toBe(beforeKey);
        expect(before).toMatchObject({ state: "APPLICABLE", standard: { version_number: 1 } });
        expect(after).toMatchObject({ state: "APPLICABLE", standard: { version_number: 2 } });
    });
});

// ─── T14.8: lots without HOLD (AC32, BR12, BR13) ──────────────────────────────

describe("T14.8 lot without HOLD", () => {
    test("T14.8 a lot counted as 0 has no plan field, while a lot with HOLD of the same Incoming has one (AC32)", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([pcsItem({ received: "100", counted: "0" }, { received: "150", counted: "150" })]);

        const view = await detailOf(seeded.slug);

        expect("sampling_plan" in lotOf(view, seeded.lot_slugs[0]!)).toBe(false);
        expect(lotOf(view, seeded.lot_slugs[1]!).sampling_plan).toMatchObject({ state: "APPLICABLE", plan_key: expect.stringMatching(PLAN_KEY) });
    });

    test("T14.8 a decided lot shows its stored plan, also on the decision, and no plan_key", async () => {
        const version = await publishVersion(1);
        const row = storedRow(version, 150, [91, 150], 32, 3);
        const seeded = await seedPlanIncoming([pcsItem({ received: "150", counted: "150", decisions: [{ plan: row }] })]);

        const lot = lotOf(await detailOf(seeded.slug), seeded.lot_slugs[0]!);

        expect(lot.sampling_plan).toEqual(storedPlan(version, 1, row));
        expect(lot.decisions.map((decision) => decision.sampling_plan)).toEqual([storedPlan(version, 1, row)]);
        expect([lot.sampling_plan, lot.decisions[0]!.sampling_plan].map((plan) => plan !== undefined && "plan_key" in plan)).toEqual([false, false]);
    });

    test.each([
        ["T14.8 two decisions, the latest corrected: the lot shows the plan of the earlier one", [false, true], 1],
        ["T14.8 two decisions, the earlier corrected: the lot shows the plan of the latest one", [true, false], 2],
        ["T14.8 two decisions, none corrected: the lot shows the plan of the latest one", [false, false], 2],
    ] as const)("%s", async (_name, corrected, shownVersion) => {
        const one = await publishVersion(1);
        const two = await publishVersion(2);
        const rows = [storedRow(one, 150, [91, 150], 32, 3), storedRow(two, 150, [91, 150], 32, 3)] as const;
        const seeded = await seedPlanIncoming([pcsItem({
            received: "150", counted: "150",
            decisions: [{ plan: rows[0], corrected: corrected[0] }, { plan: rows[1], corrected: corrected[1] }],
        })]);

        const lot = lotOf(await detailOf(seeded.slug), seeded.lot_slugs[0]!);

        expect(lot.decisions.map((decision) => decision.reversed)).toEqual([...corrected]);
        expect(lot.sampling_plan).toEqual(shownVersion === 1 ? storedPlan(one, 1, rows[0]) : storedPlan(two, 2, rows[1]));
    });

    test("T14.8 a decision recorded without a plan has no plan field, on the decision and on its lot", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([pcsItem({ received: "150", counted: "150", decisions: [{}] }, { received: "150", counted: "150" })]);

        const view = await detailOf(seeded.slug);
        const decided = lotOf(view, seeded.lot_slugs[0]!);

        expect(decided.decisions).toHaveLength(1);
        expect("sampling_plan" in decided.decisions[0]!).toBe(false);
        expect("sampling_plan" in decided).toBe(false);
        expect(lotOf(view, seeded.lot_slugs[1]!).sampling_plan).toMatchObject({ state: "APPLICABLE", plan_key: expect.stringMatching(PLAN_KEY) });
    });
});

// ─── T14.9, T14.10: the list answer and the detail contract ───────────────────

describe("T14.9 list answer", () => {
    test("T14.9 the list answer has no sampling_plan and no plan_key, while the detail of the same Incoming has both", async () => {
        const version = await publishVersion(1);
        const seeded = await seedPlanIncoming([pcsItem(
            { received: "150", counted: "150" },
            { received: "150", counted: "150", decisions: [{ plan: storedRow(version, 150, [91, 150], 32, 3) }] },
        )]);

        const page = await incomingService.list(QueryQCIncomingSchema.parse({ po_slug: seeded.po_slug }), SYSTEM_ACTOR);
        const listWire = JSON.stringify(page);
        const detailWire = JSON.stringify(await detailOf(seeded.slug));

        expect(page.items.map((row) => row.slug)).toEqual([seeded.slug]);
        expect([listWire.includes("sampling_plan"), listWire.includes("plan_key")]).toEqual([false, false]);
        expect([detailWire.includes("sampling_plan"), detailWire.includes("plan_key")]).toEqual([true, true]);
    });
});

describe("T14.10 detail contract", () => {
    test("T14.10 a detail with a live plan, a NOT_APPLICABLE plan, and a stored plan parses with ResponseQCIncomingSchema", async () => {
        const version = await publishVersion(1);
        const seeded = await seedPlanIncoming([
            pcsItem({ received: "150", counted: "150" }, { received: "150", counted: "150", decisions: [{ plan: storedRow(version, 150, [91, 150], 32, 3) }] }),
            { rm_unit: "ML", lots: [{ received: "150", counted: "150" }] },
        ]);

        const parsed = ResponseQCIncomingSchema.safeParse(JSON.parse(JSON.stringify(await detailOf(seeded.slug))));

        expect(parsed.success).toBe(true);
        // Items of one create tie on created_at, so the order of items is the random id: read each lot by its slug.
        const parsedLots = (parsed.data?.items ?? []).flatMap((item) => item.lots);
        const plans = seeded.lot_slugs.map((slug) => parsedLots.find((lot) => lot.slug === slug)?.sampling_plan);
        expect(plans.map((plan) => [plan?.state, plan?.plan_key === undefined])).toEqual([["APPLICABLE", false], ["APPLICABLE", true], ["NOT_APPLICABLE", false]]);
    });
});

// ─── T14.11: no N+1 (N11, D09, T09) ───────────────────────────────────────────

/** Counts the statements that reach the driver while `run` works, and keeps their SQL text (N11, L473). */
const traceStatements = async <T>(run: () => Promise<T>): Promise<{ result: T; statements: string[] }> => {
    const spy = spyOn(pg.Client.prototype, "query");
    spy.mockClear();
    try {
        const result = await run();
        const statements = spy.mock.calls.map(([query]) => {
            if (typeof query === "string") return query;
            const config: unknown = query;
            return typeof config === "object" && config !== null && "text" in config && typeof config.text === "string" ? config.text : "";
        });
        return { result, statements };
    } finally {
        spy.mockRestore();
    }
};
/** The statements that read FROM a table: Prisma writes `FROM "public"."<table>"`, a raw read `FROM <table>`. */
const readsOf = (statements: readonly string[], table: string): number =>
    statements.filter((text) => new RegExp(`FROM\\s+(?:"public"\\.)?"?${table}"?(?!\\w)`).test(text)).length;
/** The statements that name a table anywhere, a JOIN included. */
const mentionsOf = (statements: readonly string[], table: string): number =>
    statements.filter((text) => new RegExp(`\\b${table}\\b`).test(text)).length;

/** The kinds of rows in one answer: items, lots, computed plans (row 6), stored plans in the decision histories, corrections. */
const kindsOf = (view: ResponseQCIncomingDTO) => {
    const lots = lotsOf(view);
    return {
        items: view.items?.length ?? 0,
        lots: lots.length,
        computed: lots.filter((lot) => lot.sampling_plan?.state === "APPLICABLE" && lot.sampling_plan.plan_key !== undefined).length,
        stored: lots.flatMap((lot) => lot.decisions).filter((decision) => decision.sampling_plan !== undefined).length,
        corrections: lots.flatMap((lot) => lot.corrections).length,
    };
};

describe("T14.11 no N+1 (N11)", () => {
    test("T14.11 the detail sends an equal statement count for the small and the large input: one read of the version, the stored plans, and the units", async () => {
        // Small input: one item with an empty uom_snapshot, one PCS lot with HOLD, one decided lot with a stored plan,
        // one decision correction, and a version with one range.
        const oneRange = await publishVersion(1, { ranges: matrixOf([[2, null]]) });
        const smallSeed = await seedPlanIncoming([pcsItem(
            { received: "150", counted: "150" },
            { received: "150", counted: "150", decisions: [{ corrected: true }, { plan: storedRow(oneRange, 150, [2, null], 2, 0) }] },
        )]);
        const small = await traceStatements(() => detailOf(smallSeed.slug));
        await cleanupPlanIncoming();

        // Large input: five items of five RMs (one unit row each), each with an empty uom_snapshot; ten lots; five PCS lots
        // with HOLD, one of each RM; three decided lots with stored plans; two decided lots without a plan; one decision
        // correction; the template version with 15 ranges.
        const template = await publishVersion(1);
        const largeSeed = await seedPlanIncoming([
            pcsItem({ received: "150", counted: "150" }, { received: "150", counted: "150", decisions: [{ corrected: true }, { plan: storedRow(template, 150, [91, 150], 32, 3) }] }),
            pcsItem({ received: "152" }, { received: "280", counted: "280", decisions: [{ plan: storedRow(template, 280, [151, 280], 50, 5) }] }),
            pcsItem({ received: "10000", counted: "10000" }, { received: "20", counted: "20", decisions: [{ plan: storedRow(template, 20, [16, 25], 13, 1) }] }),
            pcsItem({ received: "600000", counted: "600000" }, { received: "90", counted: "90", decisions: [{}] }),
            pcsItem({ received: "2", counted: "2" }, { received: "60", counted: "60", decisions: [{}] }),
        ]);
        const large = await traceStatements(() => detailOf(largeSeed.slug));

        expect(kindsOf(small.result)).toEqual({ items: 1, lots: 2, computed: 1, stored: 1, corrections: 1 });
        expect(kindsOf(large.result)).toEqual({ items: 5, lots: 10, computed: 5, stored: 3, corrections: 1 });
        expect(small.statements.length).toBeGreaterThan(0);
        expect(large.statements.length).toBe(small.statements.length);
        for (const trace of [small, large]) {
            // The one read of the active version (flow.md): one statement for each of its three tables.
            expect(["qc_sampling_standards", "qc_sampling_ranges", "qc_sampling_cells"].map((table) => readsOf(trace.statements, table))).toEqual([1, 1, 1]);
            // The stored plans of all decisions: one statement, which joins the labels of their versions.
            expect(readsOf(trace.statements, "qc_decision_sampling_plans")).toBe(1);
            expect(mentionsOf(trace.statements, "qc_sampling_standards")).toBe(2);
            // The units of all lots (BR5): one statement for the line units and one for the item units, not one per lot or per item.
            expect(readsOf(trace.statements, "units")).toBe(2);
        }
    });
});

// ─── T11 (plan 2026-12-09-qc-sampling-standard-simplify): named versions, the chosen version, the stored plan ─
// docs/modules/qc/sampling-standard-simplify/api.md → Sampling plan in the Incoming detail, Plan key; flow.md → Main flow.

const UMUM = { name: "Umum AQL 4,0", aql: 4 } as const;
const KRITIS = { name: "Kritis AQL 1,0", aql: 1 } as const;
const CHOSEN_REASON = "Botol kaca, supplier baru";

/** The default "Umum AQL 4,0" as version 1 and "Kritis AQL 1,0" as version 2, both Level II with their ISO matrix. */
const publishUmumAndKritis = async (): Promise<{ umum: StandardRow; kritis: StandardRow }> => {
    const umum = await publishNamedVersion(observer, 1, UMUM);
    const kritis = await publishNamedVersion(observer, 2, KRITIS);
    return { umum, kritis };
};

/** A stored plan row of the counted lot of 1.000 at Level II: the range 501–1.200, n unit 80, and the Ac of the version. */
const storedLotOf1000 = (standard: StandardRow, ac: number, marks: Pick<StoredPlanInput, "was_default" | "chosen_reason"> = {}): StoredPlanInput => ({
    ...storedRow(standard, 1000, [501, 1200], 80, ac),
    level: "II",
    ...marks,
});

const samplingPlansOf = (seeded: SeededPlanIncoming, standard: StandardRow, actor = SYSTEM_ACTOR) =>
    incomingService.samplingPlans(seeded.slug, { standard: standard.slug }, actor);

describe("T11 AC13 the lot plan of the default version carries its name", () => {
    test("T11 with the default 'Umum AQL 4,0' (Level II), a counted PCS lot of 1.000 shows 80 pcs, Ac 7 / Re 8 and the name (AC13)", async () => {
        const { umum } = await publishUmumAndKritis();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);

        expect(await planOf(seeded)).toEqual({
            state: "APPLICABLE",
            standard: { slug: umum.slug, version_number: 1, document_code: "IK.QC.01.01", revision: "Rev 00", name: "Umum AQL 4,0", is_default: true },
            level: "II",
            lot_min: 501,
            lot_max: 1200,
            lot_qty: 1000,
            is_provisional: false,
            cell_sample_size: 80,
            cell_ac: 7,
            sample_size: 80,
            ac: 7,
            re: 8,
            full_inspection: null,
            plan_key: expect.stringMatching(PLAN_KEY),
        });
    });
});

describe("T11 AC14 the plans of a chosen version", () => {
    test("T11 'Kritis AQL 1,0' (Level II) gives the counted PCS lot of 1.000 80 pcs, Ac 2 / Re 3, without the default mark (AC14)", async () => {
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);

        const answer = await samplingPlansOf(seeded, kritis);

        expect(ResponseQCIncomingSamplingPlansSchema.safeParse(JSON.parse(JSON.stringify(answer))).success).toBe(true);
        expect(answer).toEqual({
            standard: { slug: kritis.slug, version_number: 2, name: "Kritis AQL 1,0", is_default: false },
            lots: [{
                lot_slug: seeded.lot_slugs[0]!,
                sampling_plan: {
                    state: "APPLICABLE",
                    standard: { slug: kritis.slug, version_number: 2, document_code: "IK.QC.01.01", revision: "Rev 00", name: "Kritis AQL 1,0", is_default: false },
                    level: "II",
                    lot_min: 501,
                    lot_max: 1200,
                    lot_qty: 1000,
                    is_provisional: false,
                    cell_sample_size: 80,
                    cell_ac: 2,
                    sample_size: 80,
                    ac: 2,
                    re: 3,
                    full_inspection: null,
                    plan_key: expect.stringMatching(PLAN_KEY),
                },
            }],
        });
    });

    test("T11 only the lots with HOLD above 0 are in the answer, counted or not (final-decision BR28); a decidable ML lot gets UNIT_NOT_PCS", async () => {
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedPlanIncoming([
            pcsItem(countedLot("1000"), { received: "500" }, { ...countedLot("150"), decisions: [{}] }),
            { rm_unit: "ML", lots: [countedLot("150")] },
        ]);

        const answer = await samplingPlansOf(seeded, kritis);
        const bySlug = new Map(answer.lots.map((lot) => [lot.lot_slug, lot.sampling_plan]));

        expect([...bySlug.keys()].sort()).toEqual([0, 1, 3].map((index) => seeded.lot_slugs[index]!).sort());
        expect(bySlug.get(seeded.lot_slugs[1]!)).toMatchObject({ state: "APPLICABLE", lot_qty: 500, is_provisional: true, sample_size: 50, ac: 1, re: 2 });
        expect(bySlug.get(seeded.lot_slugs[0]!)).toMatchObject({ state: "APPLICABLE", sample_size: 80, ac: 2, re: 3 });
        expect(bySlug.get(seeded.lot_slugs[3]!)).toEqual(notApplicable("UNIT_NOT_PCS", "ML"));
    });

    test("T11 the default version gives each decidable lot the plan and the plan_key of the Incoming detail (flow.md → one calculation)", async () => {
        const { umum } = await publishUmumAndKritis();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"), countedLot("150"), { received: "500" }), { rm_unit: "ML", lots: [countedLot("150")] }]);

        const answer = await samplingPlansOf(seeded, umum);
        const view = await detailOf(seeded.slug);

        expect(answer.standard).toEqual({ slug: umum.slug, version_number: 1, name: "Umum AQL 4,0", is_default: true });
        expect(answer.lots).toHaveLength(4);
        for (const lot of answer.lots) expect(lot.sampling_plan).toEqual(lotOf(view, lot.lot_slug).sampling_plan as typeof lot.sampling_plan);
    });

    test("T11 an unknown version answers 404 SAMPLING_STANDARD_NOT_FOUND, and an unknown Incoming 404", async () => {
        await publishUmumAndKritis();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);

        await expect(incomingService.samplingPlans(seeded.slug, { standard: "qcs-unknown" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 404, code: "SAMPLING_STANDARD_NOT_FOUND" });
        await expect(incomingService.samplingPlans("qcsp-in-unknown", { standard: "qcs-unknown" }, SYSTEM_ACTOR))
            .rejects.toMatchObject({ statusCode: 404, code: "QC_DOCUMENT_NOT_FOUND" });
    });

    test("T11 the draft and an archived version answer 409 SAMPLING_STANDARD_NOT_PUBLISHED (BR12)", async () => {
        const { kritis } = await publishUmumAndKritis();
        await commitArchive(observer, kritis);
        const draft = await commitTemplateDraft(observer, { name: "Draft" });
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);

        await expect(samplingPlansOf(seeded, kritis)).rejects.toMatchObject({ statusCode: 409, code: "SAMPLING_STANDARD_NOT_PUBLISHED" });
        await expect(samplingPlansOf(seeded, draft)).rejects.toMatchObject({ statusCode: 409, code: "SAMPLING_STANDARD_NOT_PUBLISHED" });
    });

    test("QA AC23 a reader with qc:incoming:read and without qc:sampling-standard:read sees the lot plan with the version name", async () => {
        await publishUmumAndKritis();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);
        const incomingReader = staffActor([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.categoryLocalRead]);

        const detail = await incomingService.detail(seeded.slug, incomingReader);
        const plan = detail.items?.[0]?.lots[0]?.sampling_plan;

        expect(plan).toMatchObject({ state: "APPLICABLE", standard: { name: "Umum AQL 4,0", is_default: true }, sample_size: 80, ac: 7 });
    });

    test("T11 a reader without the PO category grant answers 403 before the version is read", async () => {
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))], { category: "IMPORT" });
        const localOnly = staffActor([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingSamplingChoose, PERMISSIONS.qc.categoryLocalRead]);

        await expect(samplingPlansOf(seeded, kritis, localOnly)).rejects.toMatchObject({ statusCode: 403 });
        await expect(incomingService.samplingPlans(seeded.slug, { standard: "qcs-unknown" }, localOnly)).rejects.toMatchObject({ statusCode: 403 });
    });
});

describe("T11 AC17, AC31 the stored plan keeps its version name, its default mark, and its reason", () => {
    test("T11 a decision on a chosen version shows 'Kritis AQL 1,0', no default mark, and the reason, on the decision and on its lot (AC17)", async () => {
        const { kritis } = await publishUmumAndKritis();
        const row = storedLotOf1000(kritis, 2, { was_default: false, chosen_reason: CHOSEN_REASON });
        const seeded = await seedPlanIncoming([pcsItem({ ...countedLot("1000"), decisions: [{ plan: row }] })]);

        const lot = lotOf(await detailOf(seeded.slug), seeded.lot_slugs[0]!);

        expect(lot.decisions[0]!.sampling_plan).toEqual(storedPlan(kritis, 2, row, KRITIS.name));
        expect(lot.decisions[0]!.sampling_plan).toMatchObject({
            standard: { name: "Kritis AQL 1,0" }, sample_size: 80, ac: 2, re: 3, was_default: false, chosen_reason: CHOSEN_REASON,
        });
        expect(lot.sampling_plan).toEqual(storedPlan(kritis, 2, row, KRITIS.name));
    });

    test("T11 a decision stored on the default 'Umum AQL 4,0' keeps the mark Default after the default moves to 'Kritis AQL 1,0' (AC31)", async () => {
        const { umum, kritis } = await publishUmumAndKritis();
        const row = storedLotOf1000(umum, 7, { was_default: true });
        const seeded = await seedPlanIncoming([pcsItem({ ...countedLot("1000"), decisions: [{ plan: row }] })]);

        await commitDefaultMove(observer, kritis);
        const lot = lotOf(await detailOf(seeded.slug), seeded.lot_slugs[0]!);

        expect(lot.decisions[0]!.sampling_plan).toMatchObject({ standard: { slug: umum.slug, name: "Umum AQL 4,0" }, was_default: true, chosen_reason: null });
    });

    test("T11 a plan stored before plan 2026-12-09 shows its version name, no default mark, and no reason, and parses (AC31)", async () => {
        const { umum } = await publishUmumAndKritis();
        const row = storedLotOf1000(umum, 7);
        const seeded = await seedPlanIncoming([pcsItem({ ...countedLot("1000"), decisions: [{ plan: row }] })]);

        const view = await detailOf(seeded.slug);

        expect(lotOf(view, seeded.lot_slugs[0]!).decisions[0]!.sampling_plan).toMatchObject({ standard: { name: "Umum AQL 4,0" }, was_default: null, chosen_reason: null });
        expect(ResponseQCIncomingSchema.safeParse(JSON.parse(JSON.stringify(view))).success).toBe(true);
    });
});

describe("T11 no N+1 in the plans of a chosen version (D09)", () => {
    test("T11 samplingPlans sends an equal statement count for one lot and for ten lots of five items, with one read of the version", async () => {
        // Small input: one item with one decidable PCS lot.
        const small = await (async () => {
            const { kritis } = await publishUmumAndKritis();
            const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);
            return traceStatements(() => samplingPlansOf(seeded, kritis));
        })();
        await cleanupPlanIncoming();

        // Large input: five items of five RMs, ten lots: a decided lot, and nine that wait: decidable PCS lots, an ML lot, a lot not counted, and a decided lot.
        const { kritis } = await publishUmumAndKritis();
        const seeded = await seedPlanIncoming([
            pcsItem(countedLot("1000"), countedLot("150")),
            pcsItem(countedLot("10000"), { received: "500" }),
            pcsItem(countedLot("20"), { ...countedLot("150"), decisions: [{}] }),
            { rm_unit: "ML", lots: [countedLot("150"), countedLot("90")] },
            pcsItem(countedLot("2"), countedLot("600000")),
        ]);
        const large = await traceStatements(() => samplingPlansOf(seeded, kritis));

        expect(small.result.lots).toHaveLength(1);
        expect(large.result.lots).toHaveLength(9);
        expect(small.statements.length).toBeGreaterThan(0);
        expect(large.statements.length).toBe(small.statements.length);
        for (const trace of [small, large]) {
            expect(["qc_sampling_standards", "qc_sampling_ranges", "qc_sampling_cells"].map((table) => readsOf(trace.statements, table))).toEqual([1, 1, 1]);
            expect(readsOf(trace.statements, "qc_decision_sampling_plans")).toBe(0);
        }
    });
});

// ─── T12 (plan 2026-12-21-qc-special-test): the special plan of a lot and the plans of a special test ─────────
// docs/modules/qc/special-test/api.md → GET /qc/incoming/:slug, sampling-plans?purpose, Plan key (N5); README BR5–BR8, BR12, BR22.
// Data of the examples (README → Acceptance criteria): the visual default "Umum AQL 4,0" (Level II) gives the counted PCS lot
// of 1.000 n 80, Ac 7 / Re 8; "Uji Khusus AQL 1,0" (Level S2) gives n 13, Ac 0 / Re 1; "Kritis AQL 0,65" (Level S2) gives n 20,
// Ac 0 / Re 1 (ISO 2859-1: S2 on 501–1.200 is code letter C, and both AQL columns point down to the first plan).

const UJI_KHUSUS = { name: "Uji Khusus AQL 1,0", aql: 1, default_level: "S2" } as const;
const KRITIS_065 = { name: "Kritis AQL 0,65", aql: 0.65, default_level: "S2" } as const;

/** The visual default "Umum AQL 4,0" (version 1), "Uji Khusus AQL 1,0" (version 2), and "Kritis AQL 0,65" (version 3), none marked. */
const publishSpecialSet = async (): Promise<{ umum: StandardRow; ujiKhusus: StandardRow; kritis: StandardRow }> => ({
    umum: await publishNamedVersion(observer, 1, UMUM),
    ujiKhusus: await publishNamedVersion(observer, 2, UJI_KHUSUS),
    kritis: await publishNamedVersion(observer, 3, KRITIS_065),
});

/** A publisher moves the mark "Default Uji Khusus" to `standard` through the service of T11 (BR6). */
const markSpecialDefault = async (standard: StandardRow): Promise<void> => {
    const { version } = await samplingStandardService.detail(standard.slug);
    await samplingStandardService.setSpecialDefault(standard.slug, { expected_version: version, idempotency_key: crypto.randomUUID() }, SYSTEM_ACTOR);
};

/** The special plan of the counted PCS lot of 1.000 on a version at Level S2 with n 13 or 20 and Ac 0. */
const specialPlanOf1000 = (standard: StandardRow, versionNumber: number, name: string, sampleSize: number, isSpecialDefault: boolean): QCSamplingPlanApplicableDTO => ({
    state: "APPLICABLE",
    standard: { slug: standard.slug, version_number: versionNumber, document_code: "IK.QC.01.01", revision: "Rev 00", name, is_special_default: isSpecialDefault },
    level: "S2",
    lot_min: 501,
    lot_max: 1200,
    lot_qty: 1000,
    is_provisional: false,
    cell_sample_size: sampleSize,
    cell_ac: 0,
    sample_size: sampleSize,
    ac: 0,
    re: 1,
    full_inspection: null,
    plan_key: expect.stringMatching(PLAN_KEY),
});

const specialPlansOf = (seeded: SeededPlanIncoming, standard: StandardRow, actor = SYSTEM_ACTOR) =>
    incomingService.samplingPlans(seeded.slug, { standard: standard.slug, purpose: "SPECIAL" }, actor);

describe("T12 the special plan of a lot in the detail (BR5, BR7, BR8, BR12, BR22)", () => {
    test("T12 AC2: with the mark on 'Uji Khusus AQL 1,0', the counted PCS lot of 1.000 shows the special plan 13 pcs, Ac 0 / Re 1 next to the visual 80 pcs, with its own key", async () => {
        const { ujiKhusus } = await publishSpecialSet();
        await markSpecialDefault(ujiKhusus);
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);

        const view = await detailOf(seeded.slug);
        const lot = lotOf(view, seeded.lot_slugs[0]!);

        expect(ResponseQCIncomingSchema.safeParse(JSON.parse(JSON.stringify(view))).error).toBeUndefined();
        expect(lot.special_plan).toEqual(specialPlanOf1000(ujiKhusus, 2, UJI_KHUSUS.name, 13, true));
        expect(lot.sampling_plan).toMatchObject({ state: "APPLICABLE", standard: { name: "Umum AQL 4,0", is_default: true }, sample_size: 80, ac: 7, re: 8 });
        expect(lot.sampling_plan).not.toHaveProperty("standard.is_special_default");
        expect(lot.special_plan?.plan_key).not.toBe((lot.sampling_plan as { plan_key?: string }).plan_key);
        expect(lot).toMatchObject({ stock_place: "QC_WAREHOUSE", special_test_blockers: [], special_sample_qty: 0 });
    });

    test("T12 BR7: without a Default Uji Khusus the decidable lot shows special_plan null; the visual plan stays", async () => {
        await publishSpecialSet();
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);

        const lot = lotOf(await detailOf(seeded.slug), seeded.lot_slugs[0]!);

        expect(lot).toMatchObject({ special_plan: null, special_test_blockers: [], special_sample_qty: 0 });
        expect(lot.sampling_plan).toMatchObject({ state: "APPLICABLE", sample_size: 80 });
    });

    test("T12 AC18 read part: a KG lot without a plan, and a decided lot, show no special_plan and no blockers; the KG lot still shows special_sample_qty", async () => {
        const { ujiKhusus } = await publishSpecialSet();
        await markSpecialDefault(ujiKhusus);
        // Back-merge T6: the item names its unit KG (the item fixture unit is "PIQC-KG"), as main's RM unit KG.
        const seeded = await seedPlanIncoming([{ rm_unit: "KG", lots: [countedLot("1000")] }, pcsItem({ ...countedLot("1000"), decisions: [{}] })]);

        const view = await detailOf(seeded.slug);
        const kg = lotOf(view, seeded.lot_slugs[0]!);
        const decided = lotOf(view, seeded.lot_slugs[1]!);

        expect(kg.sampling_plan).toEqual(notApplicable("UNIT_NOT_PCS", "KG"));
        expect(kg).not.toHaveProperty("special_plan");
        expect(kg).not.toHaveProperty("special_test_blockers");
        expect(kg.special_sample_qty).toBe(0);
        expect(decided.sampling_plan).toBeUndefined();
        expect(decided).not.toHaveProperty("special_plan");
        expect(decided).not.toHaveProperty("special_test_blockers");
    });

    test("T12 BR12 blockers: NOT_COUNTED for a lot before its count (provisional special plan), DESTINATION for a lot in the destination warehouse; a DIRECT lot in Gudang QC has none", async () => {
        const { ujiKhusus } = await publishSpecialSet();
        await markSpecialDefault(ujiKhusus);
        const seeded = await seedPlanIncoming([pcsItem({ received: "1000" }, countedLot("1000"), countedLot("1000"))]);
        await prisma.qCIncoming.update({ where: { id: seeded.id }, data: { coverage_rule: "DIRECT" } });
        await prisma.qCLot.updateMany({ where: { incoming_id: seeded.id }, data: { stock_place: "QC_WAREHOUSE" } });
        await prisma.qCLot.update({ where: { id: seeded.lot_ids[1]! }, data: { stock_place: "DESTINATION" } });

        const view = await detailOf(seeded.slug);
        const [notCounted, destination, direct] = seeded.lot_slugs.map((slug) => lotOf(view, slug));

        expect(notCounted).toMatchObject({ special_test_blockers: ["NOT_COUNTED"], special_plan: { is_provisional: true, lot_qty: 1000, sample_size: 13 } });
        expect(destination).toMatchObject({ stock_place: "DESTINATION", special_test_blockers: ["DESTINATION"], special_plan: { sample_size: 13 } });
        expect(direct).toMatchObject({ stock_place: "QC_WAREHOUSE", special_test_blockers: [], special_plan: { sample_size: 13 } });
    });

    test("T12 AC10 key part: a move of the mark to 'Kritis AQL 0,65' gives the lot another special plan and key; the visual key stays", async () => {
        const { ujiKhusus, kritis } = await publishSpecialSet();
        await markSpecialDefault(ujiKhusus);
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);
        const before = lotOf(await detailOf(seeded.slug), seeded.lot_slugs[0]!);

        await markSpecialDefault(kritis);
        const after = lotOf(await detailOf(seeded.slug), seeded.lot_slugs[0]!);

        expect(after.special_plan).toEqual(specialPlanOf1000(kritis, 3, KRITIS_065.name, 20, true));
        expect(after.special_plan?.plan_key).not.toBe(before.special_plan?.plan_key);
        expect((after.sampling_plan as { plan_key?: string }).plan_key).toBe((before.sampling_plan as { plan_key?: string }).plan_key!);
    });

    test("T12 the special key changes with the lot quantity: two counted lots of 1.000 and 1.100 share n 13 and have their own keys", async () => {
        const { ujiKhusus } = await publishSpecialSet();
        await markSpecialDefault(ujiKhusus);
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"), countedLot("1100"))]);

        const view = await detailOf(seeded.slug);
        const [of1000, of1100] = seeded.lot_slugs.map((slug) => lotOf(view, slug).special_plan);

        expect([of1000?.sample_size, of1100?.sample_size]).toEqual([13, 13]);
        expect(of1100?.plan_key).not.toBe(of1000?.plan_key);
    });

    test("T12 D09: with the mark on another version, the detail reads both versions in one statement per table", async () => {
        const { ujiKhusus } = await publishSpecialSet();
        await markSpecialDefault(ujiKhusus);
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"), countedLot("150")), pcsItem(countedLot("500"))]);

        const trace = await traceStatements(() => detailOf(seeded.slug));

        // S2 gives code letter B (91–150) or C (281–500, 501–1.200); the AQL 1,0 column points each down to n 13.
        expect(lotsOf(trace.result).map((lot) => lot.special_plan?.sample_size)).toEqual([13, 13, 13]);
        expect(["qc_sampling_standards", "qc_sampling_ranges", "qc_sampling_cells"].map((table) => readsOf(trace.statements, table))).toEqual([1, 1, 1]);
    });
});

describe("T12 the plans of a special test: sampling-plans?purpose=SPECIAL (BR5, BR7, N5)", () => {
    test("T12 the Default Uji Khusus gives each decidable lot the special_plan and its key of the detail; the header carries the mark", async () => {
        const { ujiKhusus } = await publishSpecialSet();
        await markSpecialDefault(ujiKhusus);
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"), { received: "500" })]);

        const answer = await specialPlansOf(seeded, ujiKhusus);
        const view = await detailOf(seeded.slug);

        expect(ResponseQCIncomingSamplingPlansSchema.safeParse(JSON.parse(JSON.stringify(answer))).error).toBeUndefined();
        expect(answer.standard).toEqual({ slug: ujiKhusus.slug, version_number: 2, name: UJI_KHUSUS.name, is_default: false, is_special_default: true });
        expect(answer.lots).toHaveLength(2);
        for (const lot of answer.lots) expect(lot.sampling_plan).toEqual(lotOf(view, lot.lot_slug).special_plan!);
    });

    test("T12 BR7: a chosen version 'Kritis AQL 0,65' gives 20 pcs, Ac 0 / Re 1 without the mark, and a key apart from its visual key", async () => {
        const { ujiKhusus, kritis } = await publishSpecialSet();
        await markSpecialDefault(ujiKhusus);
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);

        const special = await specialPlansOf(seeded, kritis);
        const visual = await samplingPlansOf(seeded, kritis);

        expect(special.lots).toEqual([{ lot_slug: seeded.lot_slugs[0]!, sampling_plan: specialPlanOf1000(kritis, 3, KRITIS_065.name, 20, false) }]);
        expect(special.lots[0]!.sampling_plan.plan_key).not.toBe(visual.lots[0]!.sampling_plan.plan_key);
        expect(visual.standard).toEqual({ slug: kritis.slug, version_number: 3, name: KRITIS_065.name, is_default: false });
        expect(visual.lots[0]!.sampling_plan).not.toHaveProperty("standard.is_special_default");
    });

    test("T12 AC10 key part: the plan of 'Uji Khusus AQL 1,0' gets another key when the mark moves away from it", async () => {
        const { ujiKhusus, kritis } = await publishSpecialSet();
        await markSpecialDefault(ujiKhusus);
        const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);
        const before = await specialPlansOf(seeded, ujiKhusus);

        await markSpecialDefault(kritis);
        const after = await specialPlansOf(seeded, ujiKhusus);

        expect(after.standard.is_special_default).toBe(false);
        expect(after.lots[0]!.sampling_plan).toMatchObject({ sample_size: 13, standard: { is_special_default: false } });
        expect(after.lots[0]!.sampling_plan.plan_key).not.toBe(before.lots[0]!.sampling_plan.plan_key);
    });

    test("T12 AC18 read part: a decidable KG lot gets UNIT_NOT_PCS with a special key apart from its visual key", async () => {
        const { ujiKhusus } = await publishSpecialSet();
        await markSpecialDefault(ujiKhusus);
        // Back-merge T6: the item names its unit KG (the item fixture unit is "PIQC-KG"), as main's RM unit KG.
        const seeded = await seedPlanIncoming([{ rm_unit: "KG", lots: [countedLot("1000")] }]);

        const special = await specialPlansOf(seeded, ujiKhusus);
        const visual = await samplingPlansOf(seeded, ujiKhusus);

        expect(special.lots[0]!.sampling_plan).toEqual(notApplicable("UNIT_NOT_PCS", "KG"));
        expect(special.lots[0]!.sampling_plan.plan_key).not.toBe(visual.lots[0]!.sampling_plan.plan_key);
    });

    describe("GET /qc/incoming/:slug/sampling-plans?purpose=SPECIAL (S01, S05)", () => {
        const plansPath = (seeded: SeededPlanIncoming, standard: StandardRow, purpose = "SPECIAL") =>
            `${BASE}/${seeded.slug}/sampling-plans?standard=${standard.slug}&purpose=${purpose}`;
        const chooserToken = () => token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingSamplingChoose, PERMISSIONS.qc.categoryLocalRead]);

        test("T12 a staff token with the choose key, the read key, and the grant gets 200 with the special plan", async () => {
            const { ujiKhusus } = await publishSpecialSet();
            await markSpecialDefault(ujiKhusus);
            const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);

            const res = await app.request(plansPath(seeded, ujiKhusus), { headers: auth(await chooserToken()) });

            expect(res.status).toBe(200);
            const body = (await res.json()) as { data: unknown };
            const answer = ResponseQCIncomingSamplingPlansSchema.parse(body.data);
            expect(answer.lots).toEqual([{ lot_slug: seeded.lot_slugs[0]!, sampling_plan: specialPlanOf1000(ujiKhusus, 2, UJI_KHUSUS.name, 13, true) }]);
            expect(answer.lots[0]!.sampling_plan.plan_key).toBe(lotOf(await detailOf(seeded.slug), seeded.lot_slugs[0]!).special_plan!.plan_key);
        });

        test("T12 401 without a token, 403 without qc:incoming:sampling-choose, 403 without the PO category grant, 422 for an unknown purpose", async () => {
            const { ujiKhusus } = await publishSpecialSet();
            await markSpecialDefault(ujiKhusus);
            const seeded = await seedPlanIncoming([pcsItem(countedLot("1000"))]);
            const path = plansPath(seeded, ujiKhusus);

            const anonymous = await app.request(path);
            const withoutChoose = await app.request(path, {
                headers: auth(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingDecide, PERMISSIONS.qc.categoryLocalRead])),
            });
            const withoutGrant = await app.request(path, { headers: auth(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingSamplingChoose])) });
            const unknownPurpose = await app.request(plansPath(seeded, ujiKhusus, "DESTRUCTIVE"), { headers: auth(await chooserToken()) });

            expect(anonymous.status).toBe(401);
            expect(withoutChoose.status).toBe(403);
            expect(await withoutChoose.text()).not.toContain("plan_key");
            expect(withoutGrant.status).toBe(403);
            expect(await withoutGrant.text()).not.toContain("plan_key");
            expect(unknownPurpose.status).toBe(422);
            expect(((await unknownPurpose.json()) as { code?: string }).code).toBe("VALIDATION_ERROR");
            expect((await app.request(path, { headers: auth(await chooserToken()) })).status).toBe(200);
        });
    });
});
