import { describe, expect, it } from "vitest";
import {
    RequestFGSchema,
    RequestFGSchemaForm,
    ResponseFGSchema,
    QueryFGSchema,
} from "@/features/inventory/fg/fg.schema";

// A flamboyan `/inventory/fg` row (origin/staging d94278e), exactly as the BE
// serialises it: slug identifier, status enum, flat category/size/unit, and the
// planning fields nested under forecast_param.
const sampleResponse = {
    code: "FG_PARFUM_01",
    slug: "fg-parfum-01",
    name: "Eau de Parfum",
    gender: "WOMEN",
    status: "FAVOURITE",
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
    paired_rm: null,
};

describe("ResponseFGSchema", () => {
    it("parses a flamboyan FG row with status + flat category/size/unit + nested forecast", () => {
        const parsed = ResponseFGSchema.parse(sampleResponse);
        expect(parsed.size).toBe(60);
        expect(parsed.category).toBe("PARFUM");
        expect(parsed.unit).toBe("ML");
        expect(parsed.status).toBe("FAVOURITE");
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
});

describe("RequestFGSchema", () => {
    it("accepts numeric size, defaults gender/status, and leaves planning fields unset", () => {
        const parsed = RequestFGSchema.parse({
            code: "FG_NEW_01",
            name: "New Product",
            size: 30,
        });
        expect(parsed.size).toBe(30);
        expect(parsed.gender).toBe("UNISEX");
        expect(parsed.status).toBe("ACTIVE");
        expect(parsed.z_value).toBeUndefined();
        expect(parsed.lead_time).toBeUndefined();
    });

    it("rejects string size at the Request JSON boundary", () => {
        expect(RequestFGSchema.safeParse({ code: "FG_NEW_01", name: "New Product", size: "30" }).success).toBe(false);
    });

    it("accepts explicit null on planning fields (means: fall back to BE/DB default)", () => {
        const parsed = RequestFGSchema.parse({
            code: "FG_NEW_02",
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

    it("accepts code with whitespace (wire contract lenient; FE form adds regex)", () => {
        const res = RequestFGSchema.safeParse({
            code: "FG NEW 01",
            name: "New Product",
            size: 30,
        });
        expect(res.success).toBe(true);
    });

    it("accepts a short name (wire contract min 1; FE form adds min 5)", () => {
        const res = RequestFGSchema.safeParse({
            code: "FG_NEW_01",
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
            code: "FG_NEW_01",
            name: "New Product",
            size: 30,
            description: null,
        });
        expect(res.success).toBe(false);
    });

    it("accepts an empty-string or omitted description", () => {
        expect(
            RequestFGSchema.safeParse({
                code: "FG_NEW_01",
                name: "New Product",
                size: 30,
                description: "",
            }).success,
        ).toBe(true);
        expect(
            RequestFGSchema.safeParse({
                code: "FG_NEW_01",
                name: "New Product",
                size: 30,
            }).success,
        ).toBe(true);
    });
});

describe("RequestFGSchemaForm", () => {
    const base = { code: "FG_NEW_01", name: "New Product", size: 30 };

    it("preserves shared CODE rules in the form schema", () => {
        expect(RequestFGSchemaForm.safeParse({ ...base, code: "" }).success).toBe(false);
        expect(RequestFGSchemaForm.safeParse({ ...base, code: "=FORMULA" }).success).toBe(false);
        expect(RequestFGSchemaForm.safeParse({ ...base, code: "FG NEW 01" }).success).toBe(false);
    });
});

describe("QueryFGSchema", () => {
    it("parses the string boolean for trash", () => {
        const parsed = QueryFGSchema.parse({ trash: "true" });
        expect(parsed.trash).toBe(true);
    });

    it("accepts a status filter", () => {
        const parsed = QueryFGSchema.parse({ status: "PENDING" });
        expect(parsed.status).toBe("PENDING");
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
