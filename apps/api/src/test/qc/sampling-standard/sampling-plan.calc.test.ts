// T10 cases T10.1 to T10.4 (docs/plans/2026-12-04-qc-sampling-standard.md): the pure plan calculation
// of one lot (BR7–BR13) and its plan key (api.md → Plan key). The calculation reads no database and no
// clock; these tests build the active version by hand. The golden cases G1–G18 are in src/test/golden.
import { describe, expect, test } from "bun:test";
import { QCInspectionLevel, type QCInspectionLevelDTO } from "@erp/shared/enums";
import {
    QCSamplingPlanKeySchema,
    QCSamplingPlanLiveSchema,
    type QCSamplingPlanApplicableDTO,
    type QCSamplingPlanLiveDTO,
    type QCSamplingPlanReasonDTO,
} from "@erp/shared/qc/incoming/incoming.schema";
import {
    computeSamplingPlan,
    samplingPlanKey,
    type SamplingPlanContent,
    type SamplingPlanLot,
    type SamplingPlanRange,
    type SamplingPlanStandard,
} from "../../../modules/application/qc/internal/sampling-plan.calc.utils.js";

type CellValues = readonly [sampleSize: number, ac: number];

/** One range whose seven cells hold `values`, unless `byLevel` sets a level. */
const range = (
    lotMin: number,
    lotMax: number | null,
    values: CellValues,
    byLevel: Partial<Record<QCInspectionLevelDTO, CellValues>> = {},
): SamplingPlanRange => ({
    lot_min: lotMin,
    lot_max: lotMax,
    cells: QCInspectionLevel.map((level) => {
        const [sampleSize, ac] = byLevel[level] ?? values;
        return { level, sample_size: sampleSize, ac };
    }),
});

/** A small default version: 2–15 (n 3, Ac 0), 16–150 (n 20, Ac 1), 151 and up (n 50, Ac 5); Level II, limit 3. */
const standard = (overrides: Partial<SamplingPlanStandard> = {}): SamplingPlanStandard => ({
    slug: "qcs-calc-version-1",
    version_number: 1,
    document_code: "DOC-CALC",
    revision: "R1",
    name: "Umum AQL 4,0",
    is_default: true,
    default_level: "II",
    full_inspection_limit: 3,
    ranges: [range(2, 15, [3, 0]), range(16, 150, [20, 1]), range(151, null, [50, 5])],
    ...overrides,
});

/** A counted PCS lot of 100: range 16–150, n 20, Ac 1, no full inspection. */
const lot = (overrides: Partial<SamplingPlanLot> = {}): SamplingPlanLot => ({
    unit: "PCS",
    quantity: "100",
    is_counted: true,
    ...overrides,
});

const applicable = (plan: QCSamplingPlanLiveDTO): QCSamplingPlanApplicableDTO => {
    if (plan.state !== "APPLICABLE") throw new Error(`expected an applicable plan, got ${plan.reason}`);
    return plan;
};

/** The shown values of the plan of `lot()` under `standard()`, written by hand. */
const BASE_CONTENT: Omit<QCSamplingPlanApplicableDTO, "plan_key"> = {
    state: "APPLICABLE",
    standard: { slug: "qcs-calc-version-1", version_number: 1, document_code: "DOC-CALC", revision: "R1", name: "Umum AQL 4,0", is_default: true },
    level: "II",
    lot_min: 16,
    lot_max: 150,
    lot_qty: 100,
    is_provisional: false,
    cell_sample_size: 20,
    cell_ac: 1,
    sample_size: 20,
    ac: 1,
    re: 2,
    full_inspection: null,
};

const KEY_FORM = /^[0-9a-f]{64}$/;

describe("T10.1 plan key", () => {
    test("T10.1 the key of an applicable plan is 64 lower-case hexadecimal characters", () => {
        const plan = applicable(computeSamplingPlan(lot(), standard()));

        expect(plan.plan_key).toMatch(KEY_FORM);
        expect(QCSamplingPlanKeySchema.safeParse(plan.plan_key).success).toBe(true);
    });

    test("T10.1 the key of a not applicable plan is 64 lower-case hexadecimal characters", () => {
        const plan = computeSamplingPlan(lot({ unit: "ML" }), standard());

        expect(plan.state).toBe("NOT_APPLICABLE");
        expect(plan.plan_key).toMatch(KEY_FORM);
        expect(QCSamplingPlanKeySchema.safeParse(plan.plan_key).success).toBe(true);
    });

    test("T10.1 two equal plans have one key", () => {
        const first = computeSamplingPlan(lot(), standard());
        const second = computeSamplingPlan(lot(), standard());

        expect(second.plan_key).toBe(first.plan_key);
        expect(samplingPlanKey(structuredClone(BASE_CONTENT))).toBe(samplingPlanKey(BASE_CONTENT));
    });

    test("T10.1 the key of a computed plan is the key of its shown values", () => {
        const plan = applicable(computeSamplingPlan(lot(), standard()));
        const { plan_key: key, ...content } = plan;

        expect(content).toEqual(BASE_CONTENT);
        expect(key).toBe(samplingPlanKey(BASE_CONTENT));
    });

    const changed: Array<[string, SamplingPlanContent]> = [
        ["version (slug)", { ...BASE_CONTENT, standard: { ...BASE_CONTENT.standard, slug: "qcs-calc-version-2" } }],
        ["version (number)", { ...BASE_CONTENT, standard: { ...BASE_CONTENT.standard, version_number: 2 } }],
        ["version (name)", { ...BASE_CONTENT, standard: { ...BASE_CONTENT.standard, name: "Kritis AQL 1,0" } }],
        ["version (default mark, BR14)", { ...BASE_CONTENT, standard: { ...BASE_CONTENT.standard, is_default: false } }],
        ["level", { ...BASE_CONTENT, level: "III" }],
        ["range (lower bound)", { ...BASE_CONTENT, lot_min: 17 }],
        ["range (upper bound)", { ...BASE_CONTENT, lot_max: 151 }],
        ["range (open upper bound)", { ...BASE_CONTENT, lot_max: null }],
        ["lot quantity", { ...BASE_CONTENT, lot_qty: 101 }],
        ["provisional mark", { ...BASE_CONTENT, is_provisional: true }],
        ["cell value (n unit)", { ...BASE_CONTENT, cell_sample_size: 21 }],
        ["cell value (Ac)", { ...BASE_CONTENT, cell_ac: 2 }],
        ["result value (n unit)", { ...BASE_CONTENT, sample_size: 21 }],
        ["result value (Ac)", { ...BASE_CONTENT, ac: 2 }],
        ["result value (Re)", { ...BASE_CONTENT, re: 3 }],
        ["full_inspection (LIMIT)", { ...BASE_CONTENT, full_inspection: "LIMIT" }],
        ["full_inspection (LOT_NOT_ABOVE_SAMPLE)", { ...BASE_CONTENT, full_inspection: "LOT_NOT_ABOVE_SAMPLE" }],
    ];

    test.each(changed)("T10.1 the key differs when one shown value differs: %s", (_name, content) => {
        expect(samplingPlanKey(content)).not.toBe(samplingPlanKey(BASE_CONTENT));
    });
});

// Plan 2026-12-09-qc-sampling-standard-simplify T11 (api.md → Plan key): the version part of the key is
// [slug, version_number, name, is_default]. The document code and the revision no longer name a version.
describe("T11 plan key of a named version", () => {
    test.each([
        ["document code", { document_code: "DOC-CALC-2" }],
        ["revision", { revision: "R2" }],
        ["document code and revision", { document_code: "", revision: "" }],
    ] as const)("T11 a change of the %s keeps the key", (_name, label) => {
        const changed: SamplingPlanContent = { ...BASE_CONTENT, standard: { ...BASE_CONTENT.standard, ...label } };

        expect(samplingPlanKey(changed)).toBe(samplingPlanKey(BASE_CONTENT));
        expect(computeSamplingPlan(lot(), standard(label)).plan_key).toBe(computeSamplingPlan(lot(), standard()).plan_key);
    });

    test("T11 a computed plan carries the name and the default mark of its version, and keeps the document code and the revision for display (AC13)", () => {
        const plan = applicable(computeSamplingPlan(lot(), standard()));

        expect(plan.standard).toEqual({
            slug: "qcs-calc-version-1", version_number: 1, document_code: "DOC-CALC", revision: "R1", name: "Umum AQL 4,0", is_default: true,
        });
    });

    test("T11 the plan of a chosen version that is not the default carries is_default false and another key (AC14, BR14)", () => {
        const chosen = applicable(computeSamplingPlan(lot(), standard({ is_default: false })));
        const onDefault = computeSamplingPlan(lot(), standard());

        expect(chosen.standard.is_default).toBe(false);
        expect(chosen.plan_key).not.toBe(onDefault.plan_key);
    });

    test("T11 a rename of the version gives another key", () => {
        const renamed = computeSamplingPlan(lot(), standard({ name: "Umum AQL 4,0 (baru)" }));

        expect(renamed.plan_key).not.toBe(computeSamplingPlan(lot(), standard()).plan_key);
    });
});

describe("T10.2 plan key of the other state", () => {
    test("T10.2 ROLL against ML gives another key", () => {
        const roll = computeSamplingPlan(lot({ unit: "ROLL" }), standard());
        const ml = computeSamplingPlan(lot({ unit: "ML" }), standard());

        expect(roll).toMatchObject({ state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "ROLL" });
        expect(ml).toMatchObject({ state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "ML" });
        expect(roll.plan_key).not.toBe(ml.plan_key);
    });

    test("T10.2 an empty unit against ROLL gives another key (AC38)", () => {
        const empty = computeSamplingPlan(lot({ unit: "" }), standard());
        const roll = computeSamplingPlan(lot({ unit: "ROLL" }), standard());

        expect(empty).toMatchObject({ state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "" });
        expect(empty.plan_key).not.toBe(roll.plan_key);
    });

    test.each([
        ["an empty text", ""],
        ["no unit (null)", null],
    ] as const)("T10.2 an empty value against the text \"null\" gives another key (L267): %s", (_name, unit) => {
        const empty = computeSamplingPlan(lot({ unit }), standard());
        const text = computeSamplingPlan(lot({ unit: "null" }), standard());

        expect(text).toMatchObject({ state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "null" });
        expect(empty.plan_key).not.toBe(text.plan_key);
    });

    test("T10.2 each reason gives its own key", () => {
        const keys = [
            computeSamplingPlan(lot({ quantity: "100.50" }), standard()),
            computeSamplingPlan(lot({ quantity: "1000000000000" }), standard()),
            computeSamplingPlan(lot(), null),
        ].map((plan) => plan.plan_key);

        expect(new Set(keys).size).toBe(3);
    });
});

describe("T10.3 BR7 unit test", () => {
    test.each(["PCS", "Pcs", " pcs "])("T10.3 the unit %p gives a plan", (unit) => {
        expect(computeSamplingPlan(lot({ unit }), standard())).toMatchObject({ state: "APPLICABLE", sample_size: 20, ac: 1, re: 2 });
    });

    test.each([
        ["ML", "ML", "ML"],
        ["ROLL", "ROLL", "ROLL"],
        ["an empty unit", "", ""],
        ["no unit (null)", null, ""],
        ["spaces only", "   ", ""],
        ["ML with outer spaces", " ML ", "ML"],
    ] as const)("T10.3 %s gives no plan: UNIT_NOT_PCS with the unit text", (_name, unit, shown) => {
        const plan = computeSamplingPlan(lot({ unit }), standard());

        expect(plan).toEqual({ state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: shown, plan_key: plan.plan_key });
    });
});

describe("T10.4 order of the reasons (BR13, AC32)", () => {
    const rows: Array<[string, SamplingPlanLot, SamplingPlanStandard | null, QCSamplingPlanReasonDTO]> = [
        ["ROLL with a fraction", lot({ unit: "ROLL", quantity: "100.50" }), standard(), "UNIT_NOT_PCS"],
        ["ROLL with a quantity above the bound", lot({ unit: "ROLL", quantity: "1000000000000" }), standard(), "UNIT_NOT_PCS"],
        ["ROLL without an active version", lot({ unit: "ROLL" }), null, "UNIT_NOT_PCS"],
        ["ROLL with a fraction above the bound and without an active version", lot({ unit: "ROLL", quantity: "1000000000000.50" }), null, "UNIT_NOT_PCS"],
        ["a PCS fraction without an active version", lot({ quantity: "100.50" }), null, "QTY_NOT_WHOLE"],
        ["a PCS fraction above the bound without an active version", lot({ quantity: "1000000000000.50" }), null, "QTY_NOT_WHOLE"],
        ["a PCS lot of 1.000.000.000.000 without an active version", lot({ quantity: "1000000000000" }), null, "QTY_ABOVE_LIMIT"],
        ["a whole PCS lot without an active version", lot(), null, "NO_ACTIVE_STANDARD"],
    ];

    test.each(rows)("T10.4 %s gives one reason", (_name, input, version, reason) => {
        expect(computeSamplingPlan(input, version)).toMatchObject({ state: "NOT_APPLICABLE", reason });
    });

    test("T10.4 a PCS lot of 999.999.999.999 gives a plan with that lot_qty", () => {
        const plan = computeSamplingPlan(lot({ quantity: "999999999999" }), standard());

        expect(plan).toMatchObject({ state: "APPLICABLE", lot_qty: 999_999_999_999, lot_min: 151, lot_max: null, sample_size: 50, ac: 5, re: 6 });
    });

    test("T10.4 a whole quantity written with two zero decimals gives a plan", () => {
        expect(computeSamplingPlan(lot({ quantity: "150.00" }), standard())).toMatchObject({ state: "APPLICABLE", lot_qty: 150 });
    });
});

describe("T10 calculation input guards", () => {
    test.each(["1e3", "-5", "", "12.", ".5", " 100"])("T10 input: the quantity text %p throws", (quantity) => {
        expect(() => computeSamplingPlan(lot({ quantity }), standard())).toThrow(RangeError);
    });

    test("T10 input: a whole PCS lot of 0 with an active version throws (state table row 1 belongs to the service)", () => {
        expect(() => computeSamplingPlan(lot({ quantity: "0.00" }), standard())).toThrow(RangeError);
    });

    test("T10 input: a version without a range that holds the lot throws", () => {
        const gap = standard({ ranges: [range(2, 15, [3, 0]), range(20, null, [20, 1])] });

        expect(() => computeSamplingPlan(lot({ quantity: "17" }), gap)).toThrow(RangeError);
    });

    test("T10 input: a range without a cell of the default level throws", () => {
        const withoutIII: SamplingPlanRange = { lot_min: 2, lot_max: null, cells: [{ level: "II", sample_size: 3, ac: 0 }] };

        expect(() => computeSamplingPlan(lot(), standard({ default_level: "III", ranges: [withoutIII] }))).toThrow(RangeError);
    });

    test("T10 input: the ranges may come in any order (BR9)", () => {
        const reversed = standard({ ranges: [...standard().ranges].reverse() });

        expect(computeSamplingPlan(lot(), reversed)).toEqual(computeSamplingPlan(lot(), standard()));
    });
});

describe("T10 wire form", () => {
    test("T10 every computed plan parses with the shared live plan schema without a change", () => {
        const plans = [
            computeSamplingPlan(lot(), standard()),
            computeSamplingPlan(lot({ is_counted: false }), standard()),
            computeSamplingPlan(lot({ quantity: "2" }), standard()),
            computeSamplingPlan(lot({ quantity: "18" }), standard({ full_inspection_limit: 0 })),
            computeSamplingPlan(lot({ unit: "" }), standard()),
            computeSamplingPlan(lot({ quantity: "100.50" }), standard()),
            computeSamplingPlan(lot({ quantity: "1000000000000" }), standard()),
            computeSamplingPlan(lot(), null),
        ];

        for (const plan of plans) expect(QCSamplingPlanLiveSchema.parse(plan)).toEqual(plan);
    });
});
