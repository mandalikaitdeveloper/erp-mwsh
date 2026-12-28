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
    QueryStockOpnamePicOptionSchema,
    QueryStockOpnameSchema,
    RequestAddStockOpnameItemSchema,
    RequestApproveStockOpnameSchema,
    RequestCancelStockOpnameSchema,
    RequestCreateStockOpnameSchema,
    RequestFinishStockOpnameSchema,
    RequestPostStockOpnameSchema,
    RequestReturnStockOpnameSchema,
    RequestSaveStockOpnameCountsSchema,
    RequestSaveStockOpnameItemCountsSchema,
    RequestSaveStockOpnameLegacyCountsSchema,
    RequestStockOpnameCorrectionsSchema,
    RequestStartStockOpnameSchema,
    RequestStockOpnameToleranceSchema,
    RequestUpdateStockOpnameSchema,
    QueryStockOpnameCorrectionSchema,
    QueryStockOpnameItemOptionSchema,
    STOCK_OPNAME_ITEM_SORT_KEYS,
    StockOpnameSummarySchema,
    ResponseAddStockOpnameItemSchema,
    ResponseStockOpnameCorrectionListSchema,
    ResponseStockOpnameCorrectionsSchema,
    ResponseStockOpnameCountsPreviewSchema,
    ResponseStockOpnameItemOptionSchema,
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
    pic_account_id: "8e3c9c88-6c51-4dbf-8d71-3a9a0f9cb0b4",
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

describe("RequestCreateStockOpnameSchema (BR2, AB1, S11, S7c2 rules 1 and 2)", () => {
    test("accepts a plan with a Warehouse, a date, a PJ, and a key", () => {
        expect(ok(RequestCreateStockOpnameSchema, create)).toBe(true);
        expect(ok(RequestCreateStockOpnameSchema, { ...create, scheduled_on: "2026-12-31" })).toBe(true);
    });

    test("refuses the old pj_account_id name: no alias stays (BR36)", () => {
        const { pic_account_id, ...rest } = create;
        expect(ok(RequestCreateStockOpnameSchema, { ...rest, pj_account_id: pic_account_id })).toBe(false);
        expect(ok(RequestCreateStockOpnameSchema, { ...create, pj_account_id: pic_account_id })).toBe(false);
        expect(ok(RequestUpdateStockOpnameSchema, { pj_account_id: pic_account_id })).toBe(false);
    });

    test("refuses stock_period and stock_domain: every new opname is an ITEM opname", () => {
        expect(ok(RequestCreateStockOpnameSchema, { ...create, stock_period: "2026-12" })).toBe(false);
        expect(ok(RequestCreateStockOpnameSchema, { ...create, stock_domain: "ITEM" })).toBe(false);
        expect(ok(RequestCreateStockOpnameSchema, { ...create, stock_domain: "LEGACY" })).toBe(false);
    });

    test("refuses a malformed date", () => {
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
        expect(ok(RequestUpdateStockOpnameSchema, { pic_account_id: create.pic_account_id })).toBe(true);
        expect(ok(RequestUpdateStockOpnameSchema, { warehouse_slug: "gfg-sby" })).toBe(false);
        expect(ok(RequestUpdateStockOpnameSchema, { tolerance_pct: 5 })).toBe(false);
    });

    test("refuses stock_period and stock_domain (S7c2 rules 1 and 2)", () => {
        expect(ok(RequestUpdateStockOpnameSchema, { scheduled_on: "2026-12-06", stock_period: "2027-01" })).toBe(false);
        expect(ok(RequestUpdateStockOpnameSchema, { stock_period: "2027-01" })).toBe(false);
        expect(ok(RequestUpdateStockOpnameSchema, { scheduled_on: "2026-12-06", stock_domain: "ITEM" })).toBe(false);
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

describe("QueryStockOpnamePicOptionSchema", () => {
    test("needs the Warehouse slug", () => {
        expect(ok(QueryStockOpnamePicOptionSchema, {})).toBe(false);
        expect(QueryStockOpnamePicOptionSchema.parse({ warehouse: "gfg-sby", search: " budi " })).toEqual({ warehouse: "gfg-sby", search: "budi" });
    });
});

describe("QueryStockOpnameItemSchema", () => {
    test("applies the defaults and parses booleans; sortBy has no default (the service picks it by domain, ARC decision 4)", () => {
        expect(QueryStockOpnameItemSchema.parse({})).toEqual({
            uncounted_only: false,
            outside_only: false,
            extreme_only: false,
            page: 1,
            take: 100,
            sortOrder: "asc",
        });
        expect(QueryStockOpnameItemSchema.parse({ uncounted_only: "true", outside_only: "false" })).toMatchObject({
            uncounted_only: true,
            outside_only: false,
        });
    });

    test("accepts the sort keys, group and sku included (S7c2), and refuses others", () => {
        for (const sortBy of ["code", "name", "difference_pct", "group", "sku"]) expect(ok(QueryStockOpnameItemSchema, { sortBy })).toBe(true);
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
    pic: { id: "8e3c9c88-6c51-4dbf-8d71-3a9a0f9cb0b4", name: "Budi" },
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
    role: "pic",
    pic_name: "Ani",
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

// ─── S7c2: item opname (stock-opname api.md → S7c2) ─────────────────────────────────────────────────
const LINE_A = "a1b2c3d4-0000-4000-8000-000000000001";
const LINE_B = "a1b2c3d4-0000-4000-8000-000000000002";

describe("S7c2 header: stock_domain and a null stock_period", () => {
    const detail = { ...header, summary: { item_count: 1, counted_count: 0, outside_count: null, accuracy_pct: null }, decisions: [] };

    test("stock_domain is optional and takes LEGACY or ITEM", () => {
        expect(ResponseStockOpnameSchema.parse(detail).stock_domain).toBeUndefined();
        expect(ResponseStockOpnameSchema.parse({ ...detail, stock_domain: "ITEM" }).stock_domain).toBe("ITEM");
        expect(ResponseStockOpnameListItemSchema.parse({ ...header, accuracy_pct: null, stock_domain: "LEGACY" }).stock_domain).toBe("LEGACY");
        expect(ok(ResponseStockOpnameSchema, { ...detail, stock_domain: "OTHER" })).toBe(false);
    });

    test("an ITEM opname has null stock_period and null count_month", () => {
        expect(ok(ResponseStockOpnameSchema, { ...detail, stock_domain: "ITEM", stock_period: null, count_month: null })).toBe(true);
        expect(ok(ResponseStockOpnameListItemSchema, { ...header, accuracy_pct: null, stock_domain: "ITEM", stock_period: null, count_month: null })).toBe(true);
        expect(ok(ResponseStockOpnameSchema, { ...detail, stock_period: "2026-1" })).toBe(false);
    });
});

describe("S7c2 ResponseStockOpnameItemSchema: ITEM identity and initial_counted_qty", () => {
    const itemLine = {
        id: LINE_A,
        item_id: ITEM_A,
        item_type: "FG",
        sku: "ALP-30",
        name: "Alpha 30 ml",
        counted_qty: 8,
        counted_at: "2026-12-05T01:00:00.000Z",
        system_qty: 10,
        difference: -2,
        difference_pct: -20,
        within_tolerance: false,
        initial_counted_qty: 8,
    };

    test("accepts an ITEM line with no legacy identity", () => {
        expect(ok(ResponseStockOpnameItemSchema, itemLine)).toBe(true);
        expect(ResponseStockOpnameItemSchema.parse(itemLine).entity_type).toBeUndefined();
        expect(ResponseStockOpnameItemSchema.parse(itemLine).code).toBeUndefined();
    });

    test("initial_counted_qty is optional and nullable: null while hidden or before the first finish", () => {
        const { initial_counted_qty: _initial, ...withoutInitial } = itemLine;
        expect(ok(ResponseStockOpnameItemSchema, withoutInitial)).toBe(true);
        expect(ok(ResponseStockOpnameItemSchema, { ...itemLine, initial_counted_qty: null })).toBe(true);
        expect(ok(ResponseStockOpnameItemSchema, { ...itemLine, initial_counted_qty: -1 })).toBe(false);
        expect(ok(ResponseStockOpnameItemSchema, { ...itemLine, initial_counted_qty: 1.005 })).toBe(false);
    });

    test("refuses an unknown item_type and keeps the blind-count null fields", () => {
        expect(ok(ResponseStockOpnameItemSchema, { ...itemLine, item_type: "XX" })).toBe(false);
        expect(ok(ResponseStockOpnameItemSchema, { ...itemLine, system_qty: null, difference: null, difference_pct: null, within_tolerance: null, initial_counted_qty: null })).toBe(true);
    });

    test("a LEGACY line parses as before", () => {
        expect(ok(ResponseStockOpnameItemSchema, { id: ITEM_A, entity_type: "RM", code: "RM-001", name: "Alkohol", counted_qty: null, counted_at: null, system_qty: 1, difference: null, difference_pct: null, within_tolerance: null })).toBe(true);
    });
});

describe("S7c2 RequestSaveStockOpnameCountsSchema: LEGACY and ITEM branches (ARC decisions 3 and 5)", () => {
    const legacyRow = { item_id: ITEM_A, entity_type: "FG", counted_qty: 3 };

    test("the LEGACY branch is unchanged and takes no reason and no key", () => {
        expect(ok(RequestSaveStockOpnameLegacyCountsSchema, { items: [legacyRow] })).toBe(true);
        expect(ok(RequestSaveStockOpnameLegacyCountsSchema, { items: [legacyRow], reason: "Salah hitung" })).toBe(false);
        expect(ok(RequestSaveStockOpnameLegacyCountsSchema, { items: [legacyRow], idempotency_key: KEY })).toBe(false);
        expect(ok(RequestSaveStockOpnameCountsSchema, { items: [legacyRow] })).toBe(true);
        expect(ok(RequestSaveStockOpnameCountsSchema, { items: [legacyRow], reason: "Salah hitung" })).toBe(false);
    });

    test("the ITEM branch names lines by line_id and takes an optional reason and key", () => {
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items: [{ line_id: LINE_A, counted_qty: 4 }] })).toBe(true);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items: [{ line_id: LINE_A, counted_qty: 4 }], reason: " Salah hitung ", idempotency_key: KEY })).toBe(true);
        expect(RequestSaveStockOpnameItemCountsSchema.parse({ items: [{ line_id: LINE_A, counted_qty: 4 }], reason: " Salah hitung " }).reason).toBe("Salah hitung");
        expect(ok(RequestSaveStockOpnameCountsSchema, { items: [{ line_id: LINE_A, counted_qty: 4 }], reason: "Salah hitung", idempotency_key: KEY })).toBe(true);
    });

    test("the ITEM branch refuses a blank or long reason, a bad key, and a legacy-shaped row", () => {
        const items = [{ line_id: LINE_A, counted_qty: 4 }];
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items, reason: "   " })).toBe(false);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items, reason: "x".repeat(501) })).toBe(false);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items, idempotency_key: "abc" })).toBe(false);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items: [{ ...legacyRow }] })).toBe(false);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items: [{ line_id: LINE_A, item_id: ITEM_A, counted_qty: 4 }] })).toBe(false);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items, status: "COUNTED" })).toBe(false);
    });

    test("the ITEM branch takes up to 1,000 unique lines and quantities with at most two decimals", () => {
        const many = (n: number) => Array.from({ length: n }, (_, i) => ({ line_id: `a1b2c3d4-0000-4000-8000-${String(i).padStart(12, "0")}`, counted_qty: 1 }));
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items: [] })).toBe(false);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items: many(1000) })).toBe(true);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items: many(1001) })).toBe(false);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items: [{ line_id: LINE_A, counted_qty: 1 }, { line_id: LINE_A, counted_qty: 2 }] })).toBe(false);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items: [{ line_id: LINE_A, counted_qty: 12.55 }] })).toBe(true);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items: [{ line_id: LINE_A, counted_qty: 12.555 }] })).toBe(false);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items: [{ line_id: LINE_A, counted_qty: -1 }] })).toBe(false);
        expect(ok(RequestSaveStockOpnameItemCountsSchema, { items: [{ line_id: LINE_A, counted_qty: "4" }] })).toBe(false);
    });
});

describe("S7c2 RequestAddStockOpnameItemSchema (S11)", () => {
    const add = { idempotency_key: KEY, item_id: ITEM_A, counted_qty: 20 };

    test("needs the key, the Item identity, and a count", () => {
        expect(ok(RequestAddStockOpnameItemSchema, add)).toBe(true);
        expect(ok(RequestAddStockOpnameItemSchema, { ...add, counted_qty: 0 })).toBe(true);
        for (const field of ["idempotency_key", "item_id", "counted_qty"]) {
            expect(ok(RequestAddStockOpnameItemSchema, { ...add, [field]: undefined })).toBe(false);
        }
    });

    test("refuses a bad key, a bad item, a negative or three-decimal count, and an extra field", () => {
        expect(ok(RequestAddStockOpnameItemSchema, { ...add, idempotency_key: "abc" })).toBe(false);
        expect(ok(RequestAddStockOpnameItemSchema, { ...add, item_id: "abc" })).toBe(false);
        expect(ok(RequestAddStockOpnameItemSchema, { ...add, counted_qty: -1 })).toBe(false);
        expect(ok(RequestAddStockOpnameItemSchema, { ...add, counted_qty: 1.555 })).toBe(false);
        expect(ok(RequestAddStockOpnameItemSchema, { ...add, counted_qty: null })).toBe(false);
        expect(ok(RequestAddStockOpnameItemSchema, { ...add, line_id: LINE_A })).toBe(false);
        expect(ok(RequestAddStockOpnameItemSchema, { ...add, system_qty: 0 })).toBe(false);
    });
});

describe("S7c2 RequestStockOpnameCorrectionsSchema (BR59, S11)", () => {
    const body = { idempotency_key: KEY, reason: "Salah hitung rak B", items: [{ line_id: LINE_A, counted_qty: 10 }] };

    test("accepts 1 to 500 unique lines with one reason and one key", () => {
        expect(ok(RequestStockOpnameCorrectionsSchema, body)).toBe(true);
        const many = (n: number) => Array.from({ length: n }, (_, i) => ({ line_id: `a1b2c3d4-0000-4000-8000-${String(i).padStart(12, "0")}`, counted_qty: 1 }));
        expect(ok(RequestStockOpnameCorrectionsSchema, { ...body, items: many(500) })).toBe(true);
        expect(ok(RequestStockOpnameCorrectionsSchema, { ...body, items: many(501) })).toBe(false);
        expect(ok(RequestStockOpnameCorrectionsSchema, { ...body, items: [] })).toBe(false);
    });

    test("refuses a repeated line_id and a legacy-shaped row", () => {
        expect(ok(RequestStockOpnameCorrectionsSchema, { ...body, items: [{ line_id: LINE_A, counted_qty: 1 }, { line_id: LINE_A, counted_qty: 2 }] })).toBe(false);
        expect(ok(RequestStockOpnameCorrectionsSchema, { ...body, items: [{ line_id: LINE_A, counted_qty: 1 }, { line_id: LINE_B, counted_qty: 2 }] })).toBe(true);
        expect(ok(RequestStockOpnameCorrectionsSchema, { ...body, items: [{ item_id: ITEM_A, entity_type: "FG", counted_qty: 1 }] })).toBe(false);
    });

    test("the reason is required, trimmed, not blank, and at most 500 characters", () => {
        const { reason: _reason, ...withoutReason } = body;
        expect(ok(RequestStockOpnameCorrectionsSchema, withoutReason)).toBe(false);
        expect(ok(RequestStockOpnameCorrectionsSchema, { ...body, reason: "   " })).toBe(false);
        expect(ok(RequestStockOpnameCorrectionsSchema, { ...body, reason: "x".repeat(501) })).toBe(false);
        expect(ok(RequestStockOpnameCorrectionsSchema, { ...body, reason: "x".repeat(500) })).toBe(true);
        expect(RequestStockOpnameCorrectionsSchema.parse({ ...body, reason: "  Salah hitung  " }).reason).toBe("Salah hitung");
    });

    test("the key is a required UUID and an unknown field is refused", () => {
        const { idempotency_key: _key, ...withoutKey } = body;
        expect(ok(RequestStockOpnameCorrectionsSchema, withoutKey)).toBe(false);
        expect(ok(RequestStockOpnameCorrectionsSchema, { ...body, idempotency_key: "abc" })).toBe(false);
        expect(ok(RequestStockOpnameCorrectionsSchema, { ...body, status: "COUNTED" })).toBe(false);
    });
});

describe("S7c2 item options and corrections queries", () => {
    test("item options: search at most 100 characters, take 1 to 100, default 25", () => {
        expect(QueryStockOpnameItemOptionSchema.parse({})).toEqual({ take: 25 });
        expect(QueryStockOpnameItemOptionSchema.parse({ search: " alp ", take: "50" })).toEqual({ search: "alp", take: 50 });
        expect(ok(QueryStockOpnameItemOptionSchema, { take: "0" })).toBe(false);
        expect(ok(QueryStockOpnameItemOptionSchema, { take: "101" })).toBe(false);
        expect(ok(QueryStockOpnameItemOptionSchema, { search: "x".repeat(101) })).toBe(false);
    });

    test("corrections: page from 1, take by zListTake (default 25, at most 500), list window applies", () => {
        expect(QueryStockOpnameCorrectionSchema.parse({})).toEqual({ page: 1, take: 25 });
        expect(QueryStockOpnameCorrectionSchema.parse({ page: "2", take: "100" })).toEqual({ page: 2, take: 100 });
        expect(ok(QueryStockOpnameCorrectionSchema, { page: "0" })).toBe(false);
        expect(ok(QueryStockOpnameCorrectionSchema, { take: "501" })).toBe(false);
        expect(ok(QueryStockOpnameCorrectionSchema, { page: "10000", take: "500" })).toBe(false);
    });
});

describe("S7c2 responses: item option, add item, corrections", () => {
    const line = {
        id: LINE_A,
        item_id: ITEM_A,
        item_type: "RM",
        sku: "SAK-50",
        name: "Alkohol 50",
        counted_qty: 20,
        counted_at: "2026-12-05T01:00:00.000Z",
        system_qty: 0,
        difference: 20,
        difference_pct: null,
        within_tolerance: false,
        initial_counted_qty: null,
    };
    const correction = {
        id: LINE_B,
        line_id: LINE_A,
        sku: "SAK-50",
        name: "Alkohol 50",
        before_qty: 8,
        corrected_qty: 10,
        reason: "Salah hitung",
        actor: { id: "9f4dad99-7d62-4ec0-9e82-4bab1a0dc1c5", name: "Andi" },
        created_at: "2026-12-05T03:00:00.000Z",
    };

    test("an item option has cutoff_good_qty that is null while the result is hidden", () => {
        const option = { id: ITEM_A, sku: "SAK-50", name: "Alkohol 50", item_type: "RM", cutoff_good_qty: 12.5 };
        expect(ok(ResponseStockOpnameItemOptionSchema, option)).toBe(true);
        expect(ok(ResponseStockOpnameItemOptionSchema, { ...option, cutoff_good_qty: null })).toBe(true);
        const { cutoff_good_qty: _qty, ...withoutQty } = option;
        expect(ok(ResponseStockOpnameItemOptionSchema, withoutQty)).toBe(false);
        expect(ok(ResponseStockOpnameItemOptionSchema, { ...option, item_type: "XX" })).toBe(false);
    });

    test("add item answers the line, the status, and the replay flag", () => {
        expect(ok(ResponseAddStockOpnameItemSchema, { item: line, status: "WAITING_APPROVAL", replayed: false })).toBe(true);
        expect(ok(ResponseAddStockOpnameItemSchema, { item: line, status: "WAITING_APPROVAL" })).toBe(false);
        expect(ok(ResponseAddStockOpnameItemSchema, { item: line, status: "DONE", replayed: true })).toBe(false);
    });

    test("corrections answer the rows of the request; the rows are empty while hidden", () => {
        expect(ok(ResponseStockOpnameCorrectionsSchema, { status: "COUNTED", corrections: [correction], replayed: false })).toBe(true);
        expect(ok(ResponseStockOpnameCorrectionsSchema, { status: "COUNTED", corrections: [], replayed: true })).toBe(true);
        expect(ok(ResponseStockOpnameCorrectionsSchema, { status: "COUNTED", corrections: [{ ...correction, reason: undefined }], replayed: false })).toBe(false);
        expect(ok(ResponseStockOpnameCorrectionsSchema, { status: "COUNTED", corrections: [{ ...correction, before_qty: -1 }], replayed: false })).toBe(false);
    });

    test("the correction history is a paged list with the query echo", () => {
        const list = { items: [correction], total: 1, page: 1, take: 25, query: QueryStockOpnameCorrectionSchema.parse({}) };
        expect(ok(ResponseStockOpnameCorrectionListSchema, list)).toBe(true);
        expect(ok(ResponseStockOpnameCorrectionListSchema, { ...list, items: [] , total: 0 })).toBe(true);
        const { total: _total, ...withoutTotal } = list;
        expect(ok(ResponseStockOpnameCorrectionListSchema, withoutTotal)).toBe(false);
    });
});

describe("S7c2 ResponseStockOpnameCountsPreviewSchema: ITEM branch", () => {
    test("an ITEM valid row has line_id and sku; an ITEM rejected row has sku", () => {
        expect(
            ok(ResponseStockOpnameCountsPreviewSchema, {
                valid: [{ line_id: LINE_A, sku: "ALP-30", counted_qty: 3 }],
                valid_count: 1,
                rejected: [{ line: 4, sku: "ZZ-1", reason: "SKU tidak ada di opname ini" }],
            }),
        ).toBe(true);
    });

    test("a LEGACY preview and a row of neither shape", () => {
        expect(
            ok(ResponseStockOpnameCountsPreviewSchema, {
                valid: [{ item_id: ITEM_A, entity_type: "FG", code: "FG-001", counted_qty: 3 }],
                valid_count: 1,
                rejected: [{ line: 3, code: "ZZ", reason: "Kode tidak ada" }],
            }),
        ).toBe(true);
        expect(ok(ResponseStockOpnameCountsPreviewSchema, { valid: [{ counted_qty: 3 }], valid_count: 1, rejected: [] })).toBe(false);
        expect(ok(ResponseStockOpnameCountsPreviewSchema, { valid: [], valid_count: 0, rejected: [{ line: 1, reason: "x" }] })).toBe(false);
    });
});

describe("Revision 2026-12-28 contract lock: upload review and extreme differences (BR28, BR31, BR32)", () => {
    const summary = { item_count: 10, counted_count: 10, outside_count: 2, accuracy_pct: 80 };
    const blindItem = {
        id: ITEM_A,
        item_id: ITEM_B,
        item_type: "FG",
        sku: "ALP-30",
        name: "Alpha 30",
        counted_qty: 3,
        counted_at: "2026-12-05T01:00:00.000Z",
        system_qty: null,
        difference: null,
        difference_pct: null,
        within_tolerance: null,
    };

    test("summary accepts extreme_count as a non-negative integer or null, and still accepts an old payload", () => {
        expect(ok(StockOpnameSummarySchema, summary)).toBe(true);
        expect(StockOpnameSummarySchema.parse({ ...summary, extreme_count: 3 }).extreme_count).toBe(3);
        expect(StockOpnameSummarySchema.parse({ ...summary, extreme_count: 0 }).extreme_count).toBe(0);
        expect(StockOpnameSummarySchema.parse({ ...summary, extreme_count: null }).extreme_count).toBeNull();
        expect(ok(StockOpnameSummarySchema, { ...summary, extreme_count: -1 })).toBe(false);
        expect(ok(StockOpnameSummarySchema, { ...summary, extreme_count: 1.5 })).toBe(false);
        expect(ok(StockOpnameSummarySchema, { ...summary, extreme_count: "3" })).toBe(false);
    });

    test("item row accepts is_extreme as boolean or null, and still accepts an old payload", () => {
        expect(ok(ResponseStockOpnameItemSchema, blindItem)).toBe(true);
        expect(ResponseStockOpnameItemSchema.parse({ ...blindItem, is_extreme: true }).is_extreme).toBe(true);
        expect(ResponseStockOpnameItemSchema.parse({ ...blindItem, is_extreme: false }).is_extreme).toBe(false);
        expect(ResponseStockOpnameItemSchema.parse({ ...blindItem, is_extreme: null }).is_extreme).toBeNull();
        expect(ok(ResponseStockOpnameItemSchema, { ...blindItem, is_extreme: "yes" })).toBe(false);
        expect(ok(ResponseStockOpnameItemSchema, { ...blindItem, is_extreme: 1 })).toBe(false);
    });

    test("item query accepts extreme_only (default false) and the sort key abs_difference", () => {
        expect(QueryStockOpnameItemSchema.parse({}).extreme_only).toBe(false);
        expect(QueryStockOpnameItemSchema.parse({ extreme_only: "true" }).extreme_only).toBe(true);
        expect(QueryStockOpnameItemSchema.parse({ extreme_only: "false" }).extreme_only).toBe(false);
        expect(ok(QueryStockOpnameItemSchema, { extreme_only: "maybe" })).toBe(false);
        expect(STOCK_OPNAME_ITEM_SORT_KEYS).toContain("abs_difference");
        expect(ok(QueryStockOpnameItemSchema, { sortBy: "abs_difference", sortOrder: "desc" })).toBe(true);
    });

    test("an ITEM preview valid row keeps line, name, system_qty, difference, and is_extreme", () => {
        const row = { line_id: LINE_A, sku: "ALP-30", counted_qty: 3 };
        const visible = { ...row, line: 4, name: "Alpha 30", system_qty: 1, difference: 2, is_extreme: true };
        const parsed = ResponseStockOpnameCountsPreviewSchema.parse({ valid: [visible], valid_count: 1, rejected: [] });
        expect(parsed.valid[0]).toEqual(visible);
        // A negative difference is valid; the hidden shape (round 1) carries only line and name.
        const negative = { ...row, line: 5, name: "Alpha 30", system_qty: 5, difference: -2, is_extreme: false };
        expect(ok(ResponseStockOpnameCountsPreviewSchema, { valid: [negative], valid_count: 1, rejected: [] })).toBe(true);
        const hidden = { ...row, line: 4, name: "Alpha 30" };
        expect(ResponseStockOpnameCountsPreviewSchema.parse({ valid: [hidden], valid_count: 1, rejected: [] }).valid[0]).toEqual(hidden);
        expect(ok(ResponseStockOpnameCountsPreviewSchema, { valid: [row], valid_count: 1, rejected: [] })).toBe(true);
    });

    test("a LEGACY preview valid row keeps the same optional fields", () => {
        const row = { item_id: ITEM_A, entity_type: "FG" as const, code: "FG-001", counted_qty: 3 };
        const visible = { ...row, line: 2, name: "Alpha", system_qty: 4, difference: -1, is_extreme: false };
        expect(ResponseStockOpnameCountsPreviewSchema.parse({ valid: [visible], valid_count: 1, rejected: [] }).valid[0]).toEqual(visible);
        expect(ok(ResponseStockOpnameCountsPreviewSchema, { valid: [row], valid_count: 1, rejected: [] })).toBe(true);
    });

    test("a preview valid row refuses wrong types of the new fields", () => {
        const row = { line_id: LINE_A, sku: "ALP-30", counted_qty: 3 };
        const preview = (extra: Record<string, unknown>) => ({ valid: [{ ...row, ...extra }], valid_count: 1, rejected: [] });
        expect(ok(ResponseStockOpnameCountsPreviewSchema, preview({ line: 0 }))).toBe(false);
        expect(ok(ResponseStockOpnameCountsPreviewSchema, preview({ line: 1.5 }))).toBe(false);
        expect(ok(ResponseStockOpnameCountsPreviewSchema, preview({ name: 5 }))).toBe(false);
        expect(ok(ResponseStockOpnameCountsPreviewSchema, preview({ system_qty: "1" }))).toBe(false);
        expect(ok(ResponseStockOpnameCountsPreviewSchema, preview({ difference: "1" }))).toBe(false);
        expect(ok(ResponseStockOpnameCountsPreviewSchema, preview({ is_extreme: "true" }))).toBe(false);
    });

    test("approve accepts extreme_confirmed_count as a non-negative integer and stays a strict object", () => {
        expect(ok(RequestApproveStockOpnameSchema, { idempotency_key: KEY })).toBe(true);
        expect(RequestApproveStockOpnameSchema.parse({ idempotency_key: KEY, extreme_confirmed_count: 0 }).extreme_confirmed_count).toBe(0);
        expect(RequestApproveStockOpnameSchema.parse({ idempotency_key: KEY, extreme_confirmed_count: 4 }).extreme_confirmed_count).toBe(4);
        expect(ok(RequestApproveStockOpnameSchema, { idempotency_key: KEY, extreme_confirmed_count: -1 })).toBe(false);
        expect(ok(RequestApproveStockOpnameSchema, { idempotency_key: KEY, extreme_confirmed_count: 1.5 })).toBe(false);
        expect(ok(RequestApproveStockOpnameSchema, { idempotency_key: KEY, extreme_confirmed_count: "2" })).toBe(false);
        expect(ok(RequestApproveStockOpnameSchema, { idempotency_key: KEY, extreme_confirmed_count: null })).toBe(false);
        expect(ok(RequestApproveStockOpnameSchema, { idempotency_key: KEY, extreme_confirmed_count: 1, tolerance_pct: 100 })).toBe(false);
        expect(ok(RequestApproveStockOpnameSchema, { extreme_confirmed_count: 1 })).toBe(false);
    });

    test("post stays a strict object without the new field", () => {
        expect(ok(RequestPostStockOpnameSchema, { idempotency_key: KEY, extreme_confirmed_count: 1 })).toBe(false);
    });
});
