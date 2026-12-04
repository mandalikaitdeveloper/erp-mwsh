import { describe, expect, test } from "bun:test";
import {
    STOCK_OPNAME_DECISION_TYPE,
    STOCK_OPNAME_STATUS,
    StockOpnameDecisionTypeEnumSchema,
    StockOpnameStatusEnumSchema,
} from "../../enums.js";
import {
    ParamStockOpnameSchema,
    QueryStockOpnameItemSchema,
    QueryStockOpnamePjOptionSchema,
    QueryStockOpnameSchema,
    RequestApproveStockOpnameSchema,
    RequestCancelStockOpnameSchema,
    RequestCreateStockOpnameSchema,
    RequestFinishStockOpnameSchema,
    RequestPostStockOpnameSchema,
    RequestReturnStockOpnameSchema,
    RequestSaveStockOpnameCountsSchema,
    RequestStartStockOpnameSchema,
    RequestStockOpnameToleranceSchema,
    RequestUpdateStockOpnameSchema,
    ResponseStockOpnameCountsPreviewSchema,
    ResponseStockOpnameItemSchema,
    ResponseStockOpnameListItemSchema,
    ResponseStockOpnameListSchema,
    ResponseStockOpnameSchema,
    STOCK_OPNAME_LIST_VIEWS,
    StockOpnameListViewEnumSchema,
} from "./stock-opname.schema.js";
import type { WarehouseNextStepDTO } from "../next-step.schema.js";

const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
    schema.safeParse(value).success;

const KEY = "5b0f6f55-3f2e-4a8c-9a4e-0d6d7c6f8e11";
const ITEM_A = "6c1a7a66-4a3f-4b9d-8b5f-1e7e8d7a9f22";
const ITEM_B = "7d2b8b77-5b40-4cae-9c60-2f8f9e8bafa3";

const create = {
    warehouse_slug: "gfg-sby",
    scheduled_on: "2026-12-05",
    stock_period: "2026-12",
    pj_account_id: "8e3c9c88-6c51-4dbf-8d71-3a9a0f9cb0b4",
    idempotency_key: KEY,
};

describe("stock opname enums", () => {
    test("values equal the Prisma enums", () => {
        expect([...STOCK_OPNAME_STATUS]).toEqual(["PLANNED", "COUNTING", "COUNTED", "WAITING_APPROVAL", "POSTED", "CANCELLED"]);
        expect([...STOCK_OPNAME_DECISION_TYPE]).toEqual(["APPROVE", "RETURN"]);
        expect(ok(StockOpnameStatusEnumSchema, "WAITING_APPROVAL")).toBe(true);
        expect(ok(StockOpnameStatusEnumSchema, "DONE")).toBe(false);
        expect(ok(StockOpnameDecisionTypeEnumSchema, "RETURN")).toBe(true);
        expect(ok(StockOpnameDecisionTypeEnumSchema, "REJECT")).toBe(false);
    });
});

describe("RequestCreateStockOpnameSchema (BR2, BR3, AB1, S11)", () => {
    test("accepts a plan whose period is the scheduled month or the next one", () => {
        expect(ok(RequestCreateStockOpnameSchema, create)).toBe(true);
        expect(ok(RequestCreateStockOpnameSchema, { ...create, stock_period: "2027-01" })).toBe(true);
        expect(ok(RequestCreateStockOpnameSchema, { ...create, scheduled_on: "2026-12-31", stock_period: "2027-01" })).toBe(true);
    });

    test("refuses a period outside the scheduled month and the next one (AC4)", () => {
        expect(ok(RequestCreateStockOpnameSchema, { ...create, stock_period: "2026-11" })).toBe(false);
        expect(ok(RequestCreateStockOpnameSchema, { ...create, stock_period: "2027-02" })).toBe(false);
        expect(ok(RequestCreateStockOpnameSchema, { ...create, stock_period: "2025-12" })).toBe(false);
    });

    test("refuses a malformed period or date", () => {
        expect(ok(RequestCreateStockOpnameSchema, { ...create, stock_period: "2026-13" })).toBe(false);
        expect(ok(RequestCreateStockOpnameSchema, { ...create, stock_period: "2026-12-01" })).toBe(false);
        expect(ok(RequestCreateStockOpnameSchema, { ...create, scheduled_on: "2026-02-30" })).toBe(false);
    });

    test("requires idempotency_key as a UUID", () => {
        const { idempotency_key: _key, ...withoutKey } = create;
        expect(ok(RequestCreateStockOpnameSchema, withoutKey)).toBe(false);
        expect(ok(RequestCreateStockOpnameSchema, { ...create, idempotency_key: "abc" })).toBe(false);
    });

    test("refuses a field the server computes (AB1, AB9)", () => {
        for (const field of ["status", "tolerance_pct", "system_qty", "document_number", "count_month"]) {
            expect(ok(RequestCreateStockOpnameSchema, { ...create, [field]: 1 })).toBe(false);
        }
    });
});

describe("RequestUpdateStockOpnameSchema (BR5)", () => {
    test("needs at least one field and refuses unknown fields", () => {
        expect(ok(RequestUpdateStockOpnameSchema, {})).toBe(false);
        expect(ok(RequestUpdateStockOpnameSchema, { scheduled_on: "2026-12-06" })).toBe(true);
        expect(ok(RequestUpdateStockOpnameSchema, { pj_account_id: create.pj_account_id })).toBe(true);
        expect(ok(RequestUpdateStockOpnameSchema, { warehouse_slug: "gfg-sby" })).toBe(false);
        expect(ok(RequestUpdateStockOpnameSchema, { tolerance_pct: 5 })).toBe(false);
    });

    test("checks the period against the date when both are sent", () => {
        expect(ok(RequestUpdateStockOpnameSchema, { scheduled_on: "2026-12-06", stock_period: "2027-01" })).toBe(true);
        expect(ok(RequestUpdateStockOpnameSchema, { scheduled_on: "2026-12-06", stock_period: "2027-03" })).toBe(false);
    });
});

describe("QueryStockOpnameSchema (D05, D10)", () => {
    test("applies the defaults", () => {
        expect(QueryStockOpnameSchema.parse({})).toEqual({ page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" });
    });

    test("parses string numbers and filters", () => {
        const parsed = QueryStockOpnameSchema.parse({
            search: " SO-2026 ",
            warehouse: "gfg-sby",
            status: "COUNTING",
            stock_period: "2026-12",
            page: "2",
            take: "100",
            sortBy: "scheduled_on",
            sortOrder: "asc",
        });
        expect(parsed).toMatchObject({ search: "SO-2026", warehouse: "gfg-sby", status: "COUNTING", stock_period: "2026-12", page: 2, take: 100 });
    });

    test("refuses a sort key outside the whitelist, a long search, and a take above 500", () => {
        expect(ok(QueryStockOpnameSchema, { sortBy: "tolerance_pct" })).toBe(false);
        expect(ok(QueryStockOpnameSchema, { search: "x".repeat(51) })).toBe(false);
        expect(ok(QueryStockOpnameSchema, { take: "501" })).toBe(false);
        expect(ok(QueryStockOpnameSchema, { page: "0" })).toBe(false);
        expect(ok(QueryStockOpnameSchema, { status: "DONE" })).toBe(false);
        expect(ok(QueryStockOpnameSchema, { stock_period: "2026-1" })).toBe(false);
    });

    test("view takes my_tasks and active, and has no default (slice 2, BR20, C6)", () => {
        expect([...STOCK_OPNAME_LIST_VIEWS]).toEqual(["my_tasks", "active"]);
        expect(StockOpnameListViewEnumSchema.parse("active")).toBe("active");
        expect(QueryStockOpnameSchema.parse({ view: "my_tasks" }).view).toBe("my_tasks");
        expect(QueryStockOpnameSchema.parse({ view: "active" }).view).toBe("active");
        expect(QueryStockOpnameSchema.parse({}).view).toBeUndefined();
        expect("view" in QueryStockOpnameSchema.parse({})).toBe(false);
        expect(ok(QueryStockOpnameSchema, { view: "all" })).toBe(false);
        expect(ok(QueryStockOpnameSchema, { view: "COUNTING" })).toBe(false);
    });

    test("view and status can be sent together; the service decides the order of the filters", () => {
        expect(QueryStockOpnameSchema.parse({ view: "active", status: "COUNTING" })).toMatchObject({ view: "active", status: "COUNTING" });
    });
});

describe("QueryStockOpnamePjOptionSchema", () => {
    test("needs the Warehouse slug", () => {
        expect(ok(QueryStockOpnamePjOptionSchema, {})).toBe(false);
        expect(QueryStockOpnamePjOptionSchema.parse({ warehouse: "gfg-sby", search: " budi " })).toEqual({ warehouse: "gfg-sby", search: "budi" });
    });
});

describe("QueryStockOpnameItemSchema", () => {
    test("applies the defaults and parses booleans", () => {
        expect(QueryStockOpnameItemSchema.parse({})).toEqual({
            uncounted_only: false,
            outside_only: false,
            page: 1,
            take: 100,
            sortBy: "code",
            sortOrder: "asc",
        });
        expect(QueryStockOpnameItemSchema.parse({ uncounted_only: "true", outside_only: "false" })).toMatchObject({
            uncounted_only: true,
            outside_only: false,
        });
    });

    test("accepts the three sort keys and refuses others", () => {
        for (const sortBy of ["code", "name", "difference_pct"]) expect(ok(QueryStockOpnameItemSchema, { sortBy })).toBe(true);
        expect(ok(QueryStockOpnameItemSchema, { sortBy: "system_qty" })).toBe(false);
        expect(ok(QueryStockOpnameItemSchema, { take: "101" })).toBe(false);
        expect(ok(QueryStockOpnameItemSchema, { search: "x".repeat(101) })).toBe(false);
    });
});

describe("ParamStockOpnameSchema", () => {
    test("needs a slug", () => {
        expect(ok(ParamStockOpnameSchema, { slug: "so-202612-00001" })).toBe(true);
        expect(ok(ParamStockOpnameSchema, { slug: " " })).toBe(false);
    });
});

describe("RequestSaveStockOpnameCountsSchema (BR11, BR12)", () => {
    const row = (entity_type: "FG" | "RM", counted_qty: number, item_id = ITEM_A) => ({ item_id, entity_type, counted_qty });
    const save = (rows: unknown[]) => ({ items: rows });

    test("accepts FG whole numbers from 0 to 1,000,000,000", () => {
        expect(ok(RequestSaveStockOpnameCountsSchema, save([row("FG", 0)]))).toBe(true);
        expect(ok(RequestSaveStockOpnameCountsSchema, save([row("FG", 1_000_000_000)]))).toBe(true);
    });

    test("refuses an FG decimal, a negative, and a value above the limit (AC17)", () => {
        expect(ok(RequestSaveStockOpnameCountsSchema, save([row("FG", 12.5)]))).toBe(false);
        expect(ok(RequestSaveStockOpnameCountsSchema, save([row("FG", -1)]))).toBe(false);
        expect(ok(RequestSaveStockOpnameCountsSchema, save([row("FG", 1_000_000_001)]))).toBe(false);
    });

    test("accepts RM up to two decimals and refuses a third (AC17)", () => {
        expect(ok(RequestSaveStockOpnameCountsSchema, save([row("RM", 12.55)]))).toBe(true);
        expect(ok(RequestSaveStockOpnameCountsSchema, save([row("RM", 0)]))).toBe(true);
        expect(ok(RequestSaveStockOpnameCountsSchema, save([row("RM", 12.555)]))).toBe(false);
        expect(ok(RequestSaveStockOpnameCountsSchema, save([row("RM", -0.01)]))).toBe(false);
        expect(ok(RequestSaveStockOpnameCountsSchema, save([row("RM", 1_000_000_000.01)]))).toBe(false);
    });

    test("refuses a string quantity and a null quantity", () => {
        expect(ok(RequestSaveStockOpnameCountsSchema, save([{ item_id: ITEM_A, entity_type: "RM", counted_qty: "12" }]))).toBe(false);
        expect(ok(RequestSaveStockOpnameCountsSchema, save([{ item_id: ITEM_A, entity_type: "RM", counted_qty: null }]))).toBe(false);
    });

    test("takes 1 to 1,000 rows and refuses a repeated item", () => {
        expect(ok(RequestSaveStockOpnameCountsSchema, save([]))).toBe(false);
        const many = (n: number) =>
            Array.from({ length: n }, (_, i) => row("FG", 1, `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`));
        expect(ok(RequestSaveStockOpnameCountsSchema, save(many(1000)))).toBe(true);
        expect(ok(RequestSaveStockOpnameCountsSchema, save(many(1001)))).toBe(false);
        expect(ok(RequestSaveStockOpnameCountsSchema, save([row("FG", 1, ITEM_A), row("FG", 2, ITEM_A)]))).toBe(false);
        expect(ok(RequestSaveStockOpnameCountsSchema, save([row("FG", 1, ITEM_A), row("RM", 2, ITEM_B)]))).toBe(true);
    });

    test("refuses a field the server computes (AB1)", () => {
        expect(ok(RequestSaveStockOpnameCountsSchema, save([{ ...row("FG", 1), system_qty: 5 }]))).toBe(false);
        expect(ok(RequestSaveStockOpnameCountsSchema, { ...save([row("FG", 1)]), status: "COUNTED" })).toBe(false);
    });
});

describe("state change bodies (AB1, AB9, S11)", () => {
    test("start and finish take an empty strict body", () => {
        expect(ok(RequestStartStockOpnameSchema, {})).toBe(true);
        expect(ok(RequestStartStockOpnameSchema, { status: "COUNTING" })).toBe(false);
        expect(ok(RequestFinishStockOpnameSchema, {})).toBe(true);
        expect(ok(RequestFinishStockOpnameSchema, { within_tolerance: true })).toBe(false);
    });

    test("post and approve require idempotency_key and nothing else", () => {
        for (const schema of [RequestPostStockOpnameSchema, RequestApproveStockOpnameSchema]) {
            expect(ok(schema, { idempotency_key: KEY })).toBe(true);
            expect(ok(schema, {})).toBe(false);
            expect(ok(schema, { idempotency_key: "abc" })).toBe(false);
            expect(ok(schema, { idempotency_key: KEY, tolerance_pct: 100 })).toBe(false);
        }
    });

    test("return needs a note that is not blank", () => {
        expect(ok(RequestReturnStockOpnameSchema, { note: "Hitung ulang rak B" })).toBe(true);
        expect(ok(RequestReturnStockOpnameSchema, { note: "   " })).toBe(false);
        expect(ok(RequestReturnStockOpnameSchema, {})).toBe(false);
        expect(ok(RequestReturnStockOpnameSchema, { note: "x".repeat(501) })).toBe(false);
        expect(ok(RequestReturnStockOpnameSchema, { note: "ok", round: 2 })).toBe(false);
    });

    test("cancel needs a reason that is not blank", () => {
        expect(ok(RequestCancelStockOpnameSchema, { reason: "Jadwal diganti" })).toBe(true);
        expect(ok(RequestCancelStockOpnameSchema, { reason: "" })).toBe(false);
        expect(ok(RequestCancelStockOpnameSchema, { reason: "x".repeat(501) })).toBe(false);
        expect(ok(RequestCancelStockOpnameSchema, { reason: "ok", status: "CANCELLED" })).toBe(false);
    });
});

describe("RequestStockOpnameToleranceSchema (BR24, AB9)", () => {
    test("accepts 0 to 100 with at most two decimals", () => {
        for (const value of [0, 2, 2.5, 99.99, 100]) expect(ok(RequestStockOpnameToleranceSchema, { opname_tolerance_pct: value })).toBe(true);
    });

    test("refuses a value outside 0 to 100, a third decimal, a string, and an extra field", () => {
        for (const value of [-0.01, 100.01, 2.555, "5", null]) {
            expect(ok(RequestStockOpnameToleranceSchema, { opname_tolerance_pct: value })).toBe(false);
        }
        expect(ok(RequestStockOpnameToleranceSchema, {})).toBe(false);
        expect(ok(RequestStockOpnameToleranceSchema, { opname_tolerance_pct: 5, tolerance_pct: 5 })).toBe(false);
    });
});

const header = {
    slug: "so-202612-00001",
    document_number: "SO-202612-00001",
    status: "COUNTING",
    warehouse: { slug: "gfg-sby", name: "Gudang FG Surabaya", type: ["FINISH_GOODS"] },
    scheduled_on: "2026-12-05",
    stock_period: "2026-12",
    count_month: "2026-12",
    count_round: 1,
    tolerance_pct: 2,
    pj: { id: "8e3c9c88-6c51-4dbf-8d71-3a9a0f9cb0b4", name: "Budi" },
    created_by: "Sari",
    started_at: "2026-12-05T01:00:00.000Z",
    finished_at: null,
    posted_at: null,
    cancelled_at: null,
    cancel_reason: null,
    updated_at: "2026-12-05T01:00:00.000Z",
};

describe("ResponseStockOpnameListItemSchema (BR16, AC40)", () => {
    test("accepts a null accuracy while the result is hidden and a number once it shows", () => {
        expect(ok(ResponseStockOpnameListItemSchema, { ...header, accuracy_pct: null })).toBe(true);
        expect(ok(ResponseStockOpnameListItemSchema, { ...header, accuracy_pct: 66.67 })).toBe(true);
    });

    test("refuses a missing accuracy and a value outside 0 to 100", () => {
        expect(ok(ResponseStockOpnameListItemSchema, header)).toBe(false);
        expect(ok(ResponseStockOpnameListItemSchema, { ...header, accuracy_pct: 100.01 })).toBe(false);
        expect(ok(ResponseStockOpnameListItemSchema, { ...header, accuracy_pct: -1 })).toBe(false);
    });
});

const nextStep: WarehouseNextStepDTO = {
    code: "START",
    label: "Mulai hitung",
    peran: "PJ",
    pj_name: "Ani",
    warehouse: { slug: "gfg-sby", name: "Pusat SBY" },
    can_act: false,
    reason: "NOT_YET",
};

describe("next_steps on the opname rows and detail (slice 2, BR20, BR21, C6, C7)", () => {
    test("is optional on the list row and the detail", () => {
        expect(ResponseStockOpnameListItemSchema.parse({ ...header, accuracy_pct: null }).next_steps).toBeUndefined();
        expect(ResponseStockOpnameListItemSchema.parse({ ...header, accuracy_pct: null, next_steps: [nextStep] }).next_steps).toEqual([nextStep]);
        const detail = { ...header, summary: { item_count: 1, counted_count: 0, outside_count: null, accuracy_pct: null }, decisions: [] };
        expect(ResponseStockOpnameSchema.parse(detail).next_steps).toBeUndefined();
        expect(ResponseStockOpnameSchema.parse({ ...detail, next_steps: [nextStep] }).next_steps).toEqual([nextStep]);
    });

    test("refuses a step with an unknown code and a value that is not an array", () => {
        expect(ok(ResponseStockOpnameListItemSchema, { ...header, accuracy_pct: null, next_steps: [{ ...nextStep, code: "FINISH" }] })).toBe(false);
        expect(ok(ResponseStockOpnameListItemSchema, { ...header, accuracy_pct: null, next_steps: nextStep })).toBe(false);
    });
});

describe("ResponseStockOpnameListSchema (slice 2, C6)", () => {
    const list = {
        items: [{ ...header, accuracy_pct: null }],
        total: 1,
        page: 1,
        take: 25,
        query: QueryStockOpnameSchema.parse({ view: "my_tasks" }),
    };

    test("an envelope without view_counts parses: the field is additive", () => {
        expect(ok(ResponseStockOpnameListSchema, list)).toBe(true);
    });

    test("view_counts.my_tasks is optional and a count of 0 or more", () => {
        expect(ResponseStockOpnameListSchema.parse({ ...list, view_counts: { my_tasks: 3 } }).view_counts?.my_tasks).toBe(3);
        expect(ok(ResponseStockOpnameListSchema, { ...list, view_counts: {} })).toBe(true);
        expect(ok(ResponseStockOpnameListSchema, { ...list, view_counts: { my_tasks: -1 } })).toBe(false);
        expect(ok(ResponseStockOpnameListSchema, { ...list, view_counts: { my_tasks: 0.5 } })).toBe(false);
    });

    test("refuses a row without accuracy_pct and a missing paging field", () => {
        const { accuracy_pct: _accuracy, ...row } = list.items[0] as Record<string, unknown>;
        expect(ok(ResponseStockOpnameListSchema, { ...list, items: [row] })).toBe(false);
        const { total: _total, ...withoutTotal } = list;
        expect(ok(ResponseStockOpnameListSchema, withoutTotal)).toBe(false);
    });
});

describe("ResponseStockOpnameSchema (BR10)", () => {
    const detail = {
        ...header,
        summary: { item_count: 10, counted_count: 4, outside_count: null, accuracy_pct: null },
        decisions: [],
    };

    test("accepts a blind detail with null result fields", () => {
        expect(ok(ResponseStockOpnameSchema, detail)).toBe(true);
    });

    test("accepts a visible result, a null count month, and a decision", () => {
        const decision = {
            type: "RETURN",
            note: "Hitung ulang",
            round: 1,
            decided_by: { id: "9f4dad99-7d62-4ec0-9e82-4bab1a0dc1c5", name: "Andi" },
            decided_at: "2026-12-06T02:00:00.000Z",
        };
        expect(
            ok(ResponseStockOpnameSchema, {
                ...detail,
                count_month: null,
                status: "WAITING_APPROVAL",
                summary: { item_count: 10, counted_count: 10, outside_count: 2, accuracy_pct: 80 },
                decisions: [decision],
            }),
        ).toBe(true);
    });

    test("refuses an unknown status and a missing summary", () => {
        expect(ok(ResponseStockOpnameSchema, { ...detail, status: "DONE" })).toBe(false);
        const { summary: _summary, ...withoutSummary } = detail;
        expect(ok(ResponseStockOpnameSchema, withoutSummary)).toBe(false);
    });
});

describe("ResponseStockOpnameItemSchema (BR10, BR14, BR15)", () => {
    const blind = {
        id: ITEM_A,
        entity_type: "RM",
        code: "RM-001",
        name: "Alkohol",
        counted_qty: 12.5,
        counted_at: "2026-12-05T01:00:00.000Z",
        system_qty: null,
        difference: null,
        difference_pct: null,
        within_tolerance: null,
    };

    test("accepts blind fields as null and a visible result", () => {
        expect(ok(ResponseStockOpnameItemSchema, blind)).toBe(true);
        expect(ok(ResponseStockOpnameItemSchema, { ...blind, counted_qty: null, counted_at: null })).toBe(true);
        expect(
            ok(ResponseStockOpnameItemSchema, { ...blind, system_qty: 10, difference: 2.5, difference_pct: 25, within_tolerance: false }),
        ).toBe(true);
    });

    test("refuses an unknown entity type", () => {
        expect(ok(ResponseStockOpnameItemSchema, { ...blind, entity_type: "XX" })).toBe(false);
    });
});

describe("ResponseStockOpnameCountsPreviewSchema (AC16)", () => {
    test("lists valid and rejected rows", () => {
        expect(
            ok(ResponseStockOpnameCountsPreviewSchema, {
                valid: [{ item_id: ITEM_A, entity_type: "FG", code: "FG-001", counted_qty: 3 }],
                valid_count: 1,
                rejected: [{ line: 3, code: "ZZ", reason: "Kode tidak ada" }],
            }),
        ).toBe(true);
        expect(ok(ResponseStockOpnameCountsPreviewSchema, { valid: [], valid_count: 0, rejected: [] })).toBe(true);
        expect(ok(ResponseStockOpnameCountsPreviewSchema, { valid: [], rejected: [] })).toBe(false);
    });
});

describe("RequestStockOpnameToleranceSchema decimal message (BR10, AC16)", () => {
  test("refuses one decimal too many with the same message and accepts two decimals", () => {
    const tooLong = RequestStockOpnameToleranceSchema.safeParse({ opname_tolerance_pct: 2.555 });
    expect(tooLong.error?.issues.map((issue) => issue.message)).toContain("Maksimal 2 angka desimal");
    expect(RequestStockOpnameToleranceSchema.safeParse({ opname_tolerance_pct: 2.55 }).success).toBe(true);
  });
});
