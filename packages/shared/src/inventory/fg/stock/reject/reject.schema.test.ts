import { describe, expect, test } from "bun:test";
import { PERMISSIONS, getAllPermissionKeys, isValidPermissionKey } from "../../../../rbac/permissions.js";
import {
    ParamRejectFGSchema,
    QueryRejectFGSchema,
    RequestRejectFGSchema,
    ResponseRejectFGSchema,
} from "./reject.schema.js";

const KEY = "11111111-1111-4111-8111-111111111111";
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
    schema.safeParse(value).success;

const request = {
    fg_slug: "fg-1",
    location_type: "OUTLET",
    location_slug: "toko-a",
    occurred_on: "2026-10-16",
    qty: 3,
    reason: "Kemasan rusak",
    idempotency_key: KEY,
} as const;

describe("RequestRejectFGSchema", () => {
    test("accepts a reject from a warehouse or an outlet and trims text", () => {
        expect(RequestRejectFGSchema.parse({ ...request, reason: "  Kemasan rusak ", notes: " Retur ke supplier " }))
            .toEqual({ ...request, notes: "Retur ke supplier" });
        expect(ok(RequestRejectFGSchema, { ...request, location_type: "WAREHOUSE", location_slug: "gudang-fg" })).toBe(true);
    });

    test("rejects fractional, zero, or negative FG quantities", () => {
        for (const qty of [1.5, 0, -1, "3", 1_000_000_001]) expect(ok(RequestRejectFGSchema, { ...request, qty })).toBe(false);
    });

    test("rejects a free stock_condition, a client actor, or a client status", () => {
        expect(ok(RequestRejectFGSchema, { ...request, stock_condition: "HOLD" })).toBe(false);
        expect(ok(RequestRejectFGSchema, { ...request, to_condition: "GOOD" })).toBe(false);
        expect(ok(RequestRejectFGSchema, { ...request, created_by: "attacker@test.local" })).toBe(false);
        expect(ok(RequestRejectFGSchema, { ...request, status: "REVERSED" })).toBe(false);
    });

    test("requires a UUID idempotency key and a known location", () => {
        const { idempotency_key: _key, ...withoutKey } = request;
        expect(ok(RequestRejectFGSchema, withoutKey)).toBe(false);
        expect(ok(RequestRejectFGSchema, { ...request, idempotency_key: "retry-1" })).toBe(false);
        expect(ok(RequestRejectFGSchema, { ...request, location_type: "GLOBAL" })).toBe(false);
        expect(ok(RequestRejectFGSchema, { ...request, location_slug: "  " })).toBe(false);
        expect(ok(RequestRejectFGSchema, { ...request, fg_slug: "x".repeat(256) })).toBe(false);
    });

    test("validates the business date, the reason, the notes, and the expected version", () => {
        expect(ok(RequestRejectFGSchema, { ...request, occurred_on: "2026-02-30" })).toBe(false);
        expect(ok(RequestRejectFGSchema, { ...request, reason: "  " })).toBe(false);
        expect(ok(RequestRejectFGSchema, { ...request, reason: "x".repeat(501) })).toBe(false);
        expect(ok(RequestRejectFGSchema, { ...request, notes: "x".repeat(2001) })).toBe(false);
        expect(ok(RequestRejectFGSchema, { ...request, expected_version: 0 })).toBe(false);
        expect(ok(RequestRejectFGSchema, { ...request, expected_version: "1" })).toBe(false);
    });

    test("a consumer can pick the reverse fields from the base schema", () => {
        const Reverse = RequestRejectFGSchema.pick({ expected_version: true, idempotency_key: true, reason: true }).required();
        expect(Reverse.parse({ expected_version: 1, idempotency_key: KEY, reason: "Salah input" }))
            .toEqual({ expected_version: 1, idempotency_key: KEY, reason: "Salah input" });
        expect(ok(Reverse, { idempotency_key: KEY, reason: "Salah input" })).toBe(false);
    });
});

const response = {
    slug: "rej-2026-10-0001",
    document_number: "RJF-202610-0001",
    version: 1,
    status: "POSTED",
    operation: "RECLASSIFY",
    fg: { slug: "fg-1", code: "FG-1", name: "FG 1" },
    location: { type: "WAREHOUSE", slug: "gudang-fg", name: "Gudang FG" },
    occurred_on: "2026-10-16",
    qty: 3,
    reason: "Kemasan rusak",
    notes: null,
    balances: { good: { before: 50, after: 47 }, reject: { before: 0, after: 3 } },
    posting_group_id: "22222222-2222-4222-8222-222222222222",
    created_by: "staff@test.local",
    created_at: "2026-10-16T04:00:00.000Z",
    reversal_of: null,
    reversed_by: null,
    attachments: [],
};

describe("ResponseRejectFGSchema", () => {
    test("parses GOOD 50 to GOOD 47 and REJECT 3", () => {
        const parsed = ResponseRejectFGSchema.parse(response);
        expect(parsed.balances.good).toEqual({ before: 50, after: 47 });
        expect(parsed.balances.reject).toEqual({ before: 0, after: 3 });
        expect(parsed.created_at).toBeInstanceOf(Date);
    });

    test("parses a reversal document with its reference", () => {
        const reversal = {
            ...response,
            slug: "rej-2026-10-0002",
            document_number: "RJF-202610-0002",
            operation: "REVERSAL",
            balances: { good: { before: 47, after: 50 }, reject: { before: 3, after: 0 } },
            reversal_of: { slug: "rej-2026-10-0001", document_number: "RJF-202610-0001" },
        };
        expect(ResponseRejectFGSchema.parse(reversal).reversal_of?.slug).toBe("rej-2026-10-0001");
    });

    test("balances above the command cap parse; the document qty keeps the cap", () => {
        const balances = { good: { before: 1_200_000_003, after: 1_200_000_000 }, reject: { before: 0, after: 3 } };
        expect(ResponseRejectFGSchema.parse({ ...response, balances }).balances.good.after).toBe(1_200_000_000);
        expect(ok(ResponseRejectFGSchema, { ...response, balances, qty: 1_000_000_001 })).toBe(false);
    });

    test("rejects missing balances, fractional quantities, and a negative balance", () => {
        const { balances: _balances, ...withoutBalances } = response;
        expect(ok(ResponseRejectFGSchema, withoutBalances)).toBe(false);
        expect(ok(ResponseRejectFGSchema, { ...response, qty: 2.5 })).toBe(false);
        expect(ok(ResponseRejectFGSchema, { ...response, balances: { ...response.balances, good: { before: 2, after: -1 } } })).toBe(false);
        expect(ok(ResponseRejectFGSchema, { ...response, status: "DRAFT" })).toBe(false);
    });
});

describe("QueryRejectFGSchema and ParamRejectFGSchema", () => {
    test("query applies list defaults and filters", () => {
        expect(QueryRejectFGSchema.parse({})).toEqual({ page: 1, take: 25, sortBy: "created_at", sortOrder: "desc" });
        expect(QueryRejectFGSchema.parse({ fg_slug: "fg-1", location_type: "OUTLET", location_slug: "toko-a", status: "POSTED", take: "100" }))
            .toMatchObject({ fg_slug: "fg-1", location_type: "OUTLET", status: "POSTED", take: 100 });
        for (const bad of [{ take: "101" }, { page: "0" }, { sortBy: "qty" }, { status: "DRAFT" }, { date_to: "2026-13-01" }]) {
            expect(ok(QueryRejectFGSchema, bad)).toBe(false);
        }
    });

    test("param requires a slug", () => {
        expect(ParamRejectFGSchema.parse({ slug: " rej-1 " }).slug).toBe("rej-1");
        expect(ok(ParamRejectFGSchema, { slug: "" })).toBe(false);
    });
});

describe("stock permission registry", () => {
    test("registers the three stock condition keys once each", () => {
        expect(PERMISSIONS.inventory.stockConditionRead).toBe("inventory:stock-condition:read");
        expect(PERMISSIONS.inventory.fgStockReject).toBe("inventory:fg-stock:reject");
        expect(PERMISSIONS.inventory.fgStockReverseReject).toBe("inventory:fg-stock:reverse-reject");
        const keys = getAllPermissionKeys();
        expect(new Set(keys).size).toBe(keys.length);
        for (const key of ["inventory:stock-condition:read", "inventory:fg-stock:reject", "inventory:fg-stock:reverse-reject"]) {
            expect(isValidPermissionKey(key)).toBe(true);
            expect(keys.filter((candidate) => candidate === key)).toHaveLength(1);
        }
    });

    test("outlet item stock read and FG stock read/write do not grant reject", () => {
        const reject = [PERMISSIONS.inventory.fgStockReject, PERMISSIONS.inventory.fgStockReverseReject];
        for (const other of [PERMISSIONS.outlet.itemStockRead, PERMISSIONS.inventory.fgStockRead, PERMISSIONS.inventory.fgStockWrite]) {
            expect(reject).not.toContain(other);
        }
        expect(PERMISSIONS.inventory.fgStockReject).not.toBe(PERMISSIONS.inventory.fgStockReverseReject);
    });
});
