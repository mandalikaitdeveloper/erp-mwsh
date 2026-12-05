import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import pg from "pg";
import {
    QueryQCIncomingSchema,
    ResponseQCIncomingSchema,
    type QCSamplingPlanDTO,
    type QCSamplingPlanNotApplicableDTO,
    type QCSamplingPlanReasonDTO,
    type QCSamplingPlanStoredDTO,
    type ResponseQCIncomingDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import {
    commitTemplateVersion,
    connectTestClient,
    matrixOf,
    type MatrixRange,
    type PlanValues,
    type StandardRow,
} from "../sampling-standard/sampling-standard.fixture.js";
import { SYSTEM_ACTOR } from "./incoming.fixture.js";
import { cleanupPlanIncoming, seedPlanIncoming, type PlanItemInput, type PlanLotInput, type SeededPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// T14 (plan 2026-12-04-qc-sampling-standard): the sampling plan of each lot in the Incoming detail
// (docs/modules/qc/sampling-standard/api.md → Sampling plan in the Incoming detail, Plan key; flow.md → Main flow — plan of a lot).
// Each test commits its own versions, Incoming, decisions, and plan rows; every hook removes them (cleanupQcRows, L477).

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
const label = (standard: StandardRow, versionNumber: number) => ({ slug: standard.slug, version_number: versionNumber, document_code: "IK.QC.01.01", revision: "Rev 00" });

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

/** The wire form of a stored plan row of `storedRow`. */
const storedPlan = (standard: StandardRow, versionNumber: number, row: PlanValues): QCSamplingPlanStoredDTO => ({
    state: "APPLICABLE",
    standard: label(standard, versionNumber),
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
            standard: label(version, 1),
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
            standard: label(version, 1),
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

// ─── T14.3: the day of the active version through the detail path (AC10, AC11) ─

describe("T14.3 day change through the detail path (AC10, AC11)", () => {
    const versionAt = async (seeded: SeededPlanIncoming, instant: string): Promise<number | undefined> => {
        setSystemTime(new Date(instant));
        const plan = await planOf(seeded);
        setSystemTime();
        return plan?.state === "APPLICABLE" ? plan.standard.version_number : undefined;
    };

    test("T14.3 at 2026-12-09 23:59:59 Asia/Jakarta (16:59:59 UTC) the plan uses version 1", async () => {
        await publishVersion(1, { effective_from: "2026-07-13" });
        await publishVersion(2, { effective_from: "2026-12-10" });
        const seeded = await seedPlanIncoming([pcsItem({ received: "150", counted: "150" })]);

        expect(await versionAt(seeded, "2026-12-09T16:59:59.000Z")).toBe(1);
    });

    test("T14.3 at 2026-12-10 00:00:00 Asia/Jakarta (2026-12-09 17:00:00 UTC) the plan uses version 2", async () => {
        await publishVersion(1, { effective_from: "2026-07-13" });
        await publishVersion(2, { effective_from: "2026-12-10" });
        const seeded = await seedPlanIncoming([pcsItem({ received: "150", counted: "150" })]);

        expect(await versionAt(seeded, "2026-12-09T17:00:00.000Z")).toBe(2);
    });

    test("T14.3 with versions 2 and 3 of 2026-12-10 the plan of that day uses version 3", async () => {
        await publishVersion(1, { effective_from: "2026-07-13" });
        await publishVersion(2, { effective_from: "2026-12-10" });
        await publishVersion(3, { effective_from: "2026-12-10" });
        const seeded = await seedPlanIncoming([pcsItem({ received: "150", counted: "150" })]);

        expect(await versionAt(seeded, "2026-12-10T03:00:00.000Z")).toBe(3);
    });

    test("T14.3 with the fixture of T11.13 (version 1 from 2026-12-10, version 2 from 2026-12-01) the plan of 2026-12-10 uses version 1", async () => {
        await publishVersion(1, { effective_from: "2026-12-10" });
        await publishVersion(2, { effective_from: "2026-12-01" });
        const seeded = await seedPlanIncoming([pcsItem({ received: "150", counted: "150" })]);

        expect(await versionAt(seeded, "2026-12-10T03:00:00.000Z")).toBe(1);
    });
});

// ─── T14.4, T14.5: reasons and the bound (AC12, AC21, AC22, AC32, AB6) ────────

describe("T14.4 reasons on the read", () => {
    test("T14.4 QTY_NOT_WHOLE for a PCS lot of 100,50 (AC21)", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([pcsItem({ received: "100.50", counted: "100.50" })]);

        expect(await planOf(seeded)).toEqual(notApplicable("QTY_NOT_WHOLE"));
    });

    test("T14.4 NO_ACTIVE_STANDARD for a PCS lot when today is before every effective date (AC22)", async () => {
        await publishVersion(1, { effective_from: "2099-12-31" });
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

    test("T14.4 UNIT_NOT_PCS with an empty unit for a lot without a unit (AC32)", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([{ rm_unit: null, lots: [{ received: "150", counted: "150" }] }]);

        expect(await planOf(seeded)).toEqual(notApplicable("UNIT_NOT_PCS", ""));
    });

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
    test("T14.6 with an empty uom_snapshot the unit is the RM unit name: PCS gives a plan, ROLL shows ROLL", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([
            { rm_unit: "PCS", uom_snapshot: null, lots: [{ received: "150", counted: "150" }] },
            { rm_unit: "ROLL", uom_snapshot: null, lots: [{ received: "150", counted: "150" }] },
        ]);

        const view = await detailOf(seeded.slug);

        expect(lotOf(view, seeded.lot_slugs[0]!).sampling_plan).toMatchObject({ state: "APPLICABLE", sample_size: 32 });
        expect(lotOf(view, seeded.lot_slugs[1]!).sampling_plan).toEqual(notApplicable("UNIT_NOT_PCS", "ROLL"));
    });

    test("T14.6 with a snapshot the snapshot wins: ML over an RM in PCS, PCS over an RM in ML", async () => {
        await publishVersion(1);
        const seeded = await seedPlanIncoming([
            { rm_unit: "PCS", uom_snapshot: "ML", lots: [{ received: "150", counted: "150" }] },
            { rm_unit: "ML", uom_snapshot: "PCS", lots: [{ received: "150", counted: "150" }] },
        ]);

        const view = await detailOf(seeded.slug);

        expect(lotOf(view, seeded.lot_slugs[0]!).sampling_plan).toEqual(notApplicable("UNIT_NOT_PCS", "ML"));
        expect(lotOf(view, seeded.lot_slugs[1]!).sampling_plan).toMatchObject({ state: "APPLICABLE", sample_size: 32 });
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

    test("T14.7 the key of an applicable plan changes after another version becomes active", async () => {
        await publishVersion(1, { effective_from: "2026-07-13" });
        const seeded = await seedPlanIncoming(holdLots());
        const before = await planOf(seeded);

        await publishVersion(2, { effective_from: "2026-07-14" });
        const after = await planOf(seeded);

        expect(before).toMatchObject({ state: "APPLICABLE", standard: { version_number: 1 }, plan_key: expect.stringMatching(PLAN_KEY) });
        expect(after).toMatchObject({ state: "APPLICABLE", standard: { version_number: 2 }, plan_key: expect.stringMatching(PLAN_KEY) });
        expect(after?.plan_key).not.toBe(before?.plan_key);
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

/** Counts the statements that reach the driver while `run` works, and keeps their SQL text (N11, L456). */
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
            // The RM units of all lots: one statement.
            expect(readsOf(trace.statements, "units")).toBe(1);
        }
    });
});
