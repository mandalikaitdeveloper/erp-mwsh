import { describe, expect, it } from "vitest";
import {
    RequestFGSchema,
    RequestFGSchemaForm,
    ResponseFGSchema,
    QueryFGSchema,
    FG_EXPORT_COLUMN_KEYS,
    FG_EXPORT_COLUMN_LABELS,
} from "@/features/inventory/fg/fg.schema";

// An `/inventory/fg` row of the item master: slug identifier, `sku` identity (IM1b), item status,
// flat category/size/unit, the planning fields nested under forecast_param, and the active roles.
const sampleResponse = {
    sku: "FG_PARFUM_01",
    slug: "fg-parfum-01",
    name: "Eau de Parfum",
    gender: "WOMEN",
    status: "NEW_LAUNCHING",
    category: "PARFUM",
    size: 60,
    unit: "ML",
    description: null,
    is_others: false,
    updated_by: "user@test.com",
    created_at: "2026-06-20T03:00:00.000Z",
    updated_at: "2026-06-21T03:00:00.000Z",
    deleted_at: null,
    forecast_group: null,
    forecast_param: {
        z_value: 1.65,
        lead_time: 14,
        distribution_percentage: 0,
        safety_percentage: 0,
    },
    roles: ["FG", "RM"],
};

describe("ResponseFGSchema", () => {
    it("parses an FG row with sku, item status, roles, flat category/size/unit and nested forecast", () => {
        const parsed = ResponseFGSchema.parse(sampleResponse);
        expect(parsed.sku).toBe("FG_PARFUM_01");
        expect(parsed.size).toBe(60);
        expect(parsed.category).toBe("PARFUM");
        expect(parsed.unit).toBe("ML");
        expect(parsed.status).toBe("NEW_LAUNCHING");
        expect(parsed.roles).toEqual(["FG", "RM"]);
        expect(parsed.forecast_param?.z_value).toBe(1.65);
        expect(parsed.forecast_param?.lead_time).toBe(14);
        expect(parsed.slug).toBe("fg-parfum-01");
        expect(parsed.created_at).toBeInstanceOf(Date);
        expect(parsed.deleted_at).toBeNull();
    });

    it("accepts null category/size/unit and a null forecast_param (gated off)", () => {
        const parsed = ResponseFGSchema.parse({
            ...sampleResponse,
            category: null,
            size: null,
            unit: null,
            forecast_param: null,
        });
        expect(parsed.category).toBeNull();
        expect(parsed.size).toBeNull();
        expect(parsed.unit).toBeNull();
        expect(parsed.forecast_param).toBeNull();
    });

    it("refuses the removed statuses and a row that still carries `code`", () => {
        expect(ResponseFGSchema.safeParse({ ...sampleResponse, status: "FAVOURITE" }).success).toBe(false);
        expect(ResponseFGSchema.safeParse({ ...sampleResponse, status: "PENDING" }).success).toBe(false);
        const { sku: _sku, ...withoutSku } = sampleResponse;
        expect(ResponseFGSchema.safeParse({ ...withoutSku, code: "FG_PARFUM_01" }).success).toBe(false);
    });
});

describe("RequestFGSchema", () => {
    it("accepts numeric size, defaults gender/status, and leaves planning fields unset", () => {
        const parsed = RequestFGSchema.parse({
            sku: "FG_NEW_01",
            name: "New Product",
            size: 30,
        });
        expect(parsed.size).toBe(30);
        expect(parsed.gender).toBe("UNISEX");
        expect(parsed.status).toBe("ACTIVE");
        expect(parsed.z_value).toBeUndefined();
        expect(parsed.lead_time).toBeUndefined();
    });

    it("requires sku and refuses the old code field as identity", () => {
        expect(RequestFGSchema.safeParse({ name: "New Product", size: 30 }).success).toBe(false);
        expect(RequestFGSchema.safeParse({ code: "FG_NEW_01", name: "New Product", size: 30 }).success).toBe(false);
    });

    it("rejects string size at the Request JSON boundary", () => {
        expect(RequestFGSchema.safeParse({ sku: "FG_NEW_01", name: "New Product", size: "30" }).success).toBe(false);
    });

    it("accepts explicit null on planning fields (means: fall back to BE/DB default)", () => {
        const parsed = RequestFGSchema.parse({
            sku: "FG_NEW_02",
            name: "New Product",
            size: 30,
            z_value: null,
            lead_time: null,
            distribution_percentage: null,
            safety_percentage: null,
        });
        expect(parsed.z_value).toBeNull();
        expect(parsed.lead_time).toBeNull();
        expect(parsed.distribution_percentage).toBeNull();
        expect(parsed.safety_percentage).toBeNull();
    });

    it("accepts a sku with whitespace (wire contract lenient; FE form adds regex)", () => {
        const res = RequestFGSchema.safeParse({
            sku: "FG NEW 01",
            name: "New Product",
            size: 30,
        });
        expect(res.success).toBe(true);
    });

    it("accepts a short name (wire contract min 1; FE form adds min 5)", () => {
        const res = RequestFGSchema.safeParse({
            sku: "FG_NEW_01",
            name: "abc",
            size: 30,
        });
        expect(res.success).toBe(true);
    });

    // Regression: the BE request mirror is `description: z.string().optional()`
    // (non-nullable). The FE previously declared `.nullable()`, so the edit form
    // sent `description: null` for FGs with an empty description → BE 422. The
    // request schema must NOT accept null; an empty string / omission is fine.
    it("rejects a null description (BE 422s on null)", () => {
        const res = RequestFGSchema.safeParse({
            sku: "FG_NEW_01",
            name: "New Product",
            size: 30,
            description: null,
        });
        expect(res.success).toBe(false);
    });

    it("accepts an empty-string or omitted description", () => {
        expect(
            RequestFGSchema.safeParse({
                sku: "FG_NEW_01",
                name: "New Product",
                size: 30,
                description: "",
            }).success,
        ).toBe(true);
        expect(
            RequestFGSchema.safeParse({
                sku: "FG_NEW_01",
                name: "New Product",
                size: 30,
            }).success,
        ).toBe(true);
    });

    it("drops the removed pair fields instead of passing them to the wire", () => {
        const parsed = RequestFGSchema.parse({ sku: "FG_NEW_01", name: "X", size: 30, paired_rm: { mode: "NEW" }, count_fg_stock_in_rm_planning: true });

        expect(Object.keys(parsed)).not.toContain("paired_rm");
        expect(Object.keys(parsed)).not.toContain("count_fg_stock_in_rm_planning");
    });
});

describe("RequestFGSchemaForm", () => {
    const base = { sku: "FG_NEW_01", name: "New Product", size: 30 };

    it("preserves the shared SKU rules in the form schema", () => {
        expect(RequestFGSchemaForm.safeParse({ ...base, sku: "" }).success).toBe(false);
        expect(RequestFGSchemaForm.safeParse({ ...base, sku: "=FORMULA" }).success).toBe(false);
        expect(RequestFGSchemaForm.safeParse({ ...base, sku: "FG NEW 01" }).success).toBe(false);
    });

    it("shows the Indonesian messages on the sku field", () => {
        const empty = RequestFGSchemaForm.safeParse({ ...base, sku: "" });
        const spaced = RequestFGSchemaForm.safeParse({ ...base, sku: "FG NEW 01" });

        expect(!empty.success && empty.error.issues[0]?.message).toBe("SKU wajib diisi");
        expect(!spaced.success && spaced.error.issues[0]?.message).toBe("Gunakan '_' (underscore) untuk spasi");
    });

    it("keeps the name limits of the form", () => {
        expect(RequestFGSchemaForm.safeParse({ ...base, name: "" }).success).toBe(false);
        expect(RequestFGSchemaForm.safeParse({ ...base, name: "x".repeat(101) }).success).toBe(false);
    });
});

describe("QueryFGSchema", () => {
    it("parses the string boolean for trash", () => {
        const parsed = QueryFGSchema.parse({ trash: "true" });
        expect(parsed.trash).toBe(true);
    });

    it("accepts an item status filter and refuses a removed one", () => {
        expect(QueryFGSchema.parse({ status: "NEW_LAUNCHING" }).status).toBe("NEW_LAUNCHING");
        expect(QueryFGSchema.safeParse({ status: "PENDING" }).success).toBe(false);
    });

    it("sorts by sku, not by code", () => {
        expect(QueryFGSchema.parse({ sortBy: "sku" }).sortBy).toBe("sku");
        expect(QueryFGSchema.safeParse({ sortBy: "code" }).success).toBe(false);
    });

    it("rejects take above the max of 500", () => {
        const res = QueryFGSchema.safeParse({ take: 501 });
        expect(res.success).toBe(false);
    });

    it("applies sort defaults", () => {
        const parsed = QueryFGSchema.parse({});
        expect(parsed.sortBy).toBe("updated_at");
        expect(parsed.sortOrder).toBe("desc");
    });
});

describe("FG export columns (IM1b)", () => {
    it("names the identity column sku with the label SKU", () => {
        expect(FG_EXPORT_COLUMN_KEYS).toContain("sku");
        expect(FG_EXPORT_COLUMN_KEYS).not.toContain("code");
        expect(FG_EXPORT_COLUMN_LABELS.sku).toBe("SKU");
    });
});
