import { describe, expect, test } from "bun:test";
import { ResponseWarehouseActiveOpnameSchema, ResponseWarehouseSchema } from "./warehouse.schema.js";

// S7c2 (item-stock api.md → Changed responses): the Warehouse detail may carry `active_opname`, the opname that
// freezes the Warehouse, or null. The field is optional (H06): a response without it still parses.
const ok = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): boolean =>
    schema.safeParse(value).success;

const response: Record<string, unknown> = {
    slug: "gfg-sby",
    name: "Pusat SBY",
    type: ["FINISH_GOODS"],
    stock_role: "STANDARD",
    opname_tolerance_pct: 0,
    address: null,
    latitude: null,
    longitude: null,
    updated_by: null,
    created_at: "2026-12-04T04:00:00.000Z",
    updated_at: "2026-12-04T04:00:00.000Z",
    deleted_at: null,
    main_kind: null,
};

const active = { slug: "so-202612-00001", document_number: "SO-202612-00001", status: "COUNTING", stock_domain: "ITEM" } as const;

describe("ResponseWarehouseSchema active_opname", () => {
    test("stays optional: a response without it parses", () => {
        expect(ResponseWarehouseSchema.parse(response).active_opname).toBeUndefined();
    });

    test("is null when no active opname holds the Warehouse", () => {
        expect(ResponseWarehouseSchema.parse({ ...response, active_opname: null }).active_opname).toBeNull();
    });

    test("holds the slug, number, status, and domain of the opname, for both domains", () => {
        expect(ResponseWarehouseSchema.parse({ ...response, active_opname: active }).active_opname).toEqual(active);
        expect(ok(ResponseWarehouseSchema, { ...response, active_opname: { ...active, stock_domain: "LEGACY", status: "WAITING_APPROVAL" } })).toBe(true);
        expect(ok(ResponseWarehouseSchema, { ...response, active_opname: { ...active, status: "COUNTED" } })).toBe(true);
    });

    test("refuses a missing field, an unknown status, and an unknown domain", () => {
        for (const field of ["slug", "document_number", "status", "stock_domain"]) {
            expect(ok(ResponseWarehouseActiveOpnameSchema, { ...active, [field]: undefined })).toBe(false);
        }
        expect(ok(ResponseWarehouseActiveOpnameSchema, { ...active, status: "DONE" })).toBe(false);
        expect(ok(ResponseWarehouseActiveOpnameSchema, { ...active, stock_domain: "OTHER" })).toBe(false);
        expect(ok(ResponseWarehouseSchema, { ...response, active_opname: [active] })).toBe(false);
    });
});
