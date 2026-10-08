import { expect, test } from "bun:test";
import {
    OUTLET_UPLOAD_MAX_FILE_BYTES,
    OUTLET_UPLOAD_MAX_ROWS,
    OUTLET_UPLOAD_PREVIEW_TTL_SECONDS,
    OutletUploadRowSchema,
    QueryOutletUploadSchema,
    RequestOutletUploadSchema,
    ResponseOutletUploadDetailSchema,
    ResponseOutletUploadPreviewSchema,
    ResponseOutletUploadSchema,
} from "./upload.schema.ts";

const row = { outlet_code: "PMS", product_code: "15GL-GOR", date: "2026-04-07", quantity: 1 };

test("strict quantity and calendar date", () => {
    expect(OutletUploadRowSchema.safeParse(row).success).toBe(true);
    for (const quantity of [-1, "1", null, true, Infinity])
        expect(OutletUploadRowSchema.safeParse({ ...row, quantity }).success).toBe(false);
    expect(OutletUploadRowSchema.safeParse({ ...row, date: "2026-02-30" }).success).toBe(false);
});

test("legacy extras are discarded", () => {
    expect(OutletUploadRowSchema.parse({ ...row, product_id: 42, outlet_id: null, errors: [] })).toEqual(row);
    expect(RequestOutletUploadSchema.safeParse({ upload_id: "../sales/2026-04.json" }).success).toBe(false);
});

test("quantity zero is valid and codes are trimmed and bounded", () => {
    expect(OutletUploadRowSchema.parse({ ...row, quantity: 0 }).quantity).toBe(0);
    expect(OutletUploadRowSchema.parse({ ...row, outlet_code: "  PMS  " }).outlet_code).toBe("PMS");
    expect(OutletUploadRowSchema.safeParse({ ...row, outlet_code: "" }).success).toBe(false);
    expect(OutletUploadRowSchema.safeParse({ ...row, outlet_code: "X".repeat(51) }).success).toBe(false);
    expect(OutletUploadRowSchema.safeParse({ ...row, product_code: "X".repeat(100) }).success).toBe(true);
    expect(OutletUploadRowSchema.safeParse({ ...row, product_code: "X".repeat(101) }).success).toBe(false);
});

test("date year is bounded to 2000-2100 and format is strict", () => {
    expect(OutletUploadRowSchema.safeParse({ ...row, date: "2000-01-01" }).success).toBe(true);
    expect(OutletUploadRowSchema.safeParse({ ...row, date: "2100-12-31" }).success).toBe(true);
    expect(OutletUploadRowSchema.safeParse({ ...row, date: "1999-12-31" }).success).toBe(false);
    expect(OutletUploadRowSchema.safeParse({ ...row, date: "2101-01-01" }).success).toBe(false);
    expect(OutletUploadRowSchema.safeParse({ ...row, date: "2026-4-7" }).success).toBe(false);
});

const preview = {
    upload_id: "b6c7e081-22e1-4dc0-98a6-6b8c312ba5cc",
    kind: "SALES",
    month: 4,
    year: 2026,
    expires_at: "2026-10-08T06:30:00.000Z",
    original_filename: "sales.json",
    replaces_existing: false,
    current_revision: null,
    summary: {
        total_rows: 1,
        valid_rows: 1,
        invalid_rows: 0,
        stored_rows: 1,
        outlet_count: 1,
        product_count: 1,
        total_quantity: 1,
    },
} as const;

test("preview round-trips through the JSON wire boundary", () => {
    const parsed = ResponseOutletUploadPreviewSchema.parse(JSON.parse(JSON.stringify(preview)));
    expect(parsed.upload_id).toBe(preview.upload_id);
    expect(parsed.expires_at).toBeInstanceOf(Date);
    expect(parsed.current_revision).toBeNull();
    expect(parsed.kind).toBe("SALES");
});

test("preview rejects inconsistent counts and bad revision", () => {
    expect(ResponseOutletUploadPreviewSchema.safeParse({
        ...preview,
        summary: { ...preview.summary, invalid_rows: 3 },
    }).success).toBe(false);
    expect(ResponseOutletUploadPreviewSchema.safeParse({ ...preview, current_revision: "abc" }).success).toBe(false);
    expect(ResponseOutletUploadPreviewSchema.safeParse({ ...preview, current_revision: "a".repeat(64) }).success).toBe(true);
    expect(ResponseOutletUploadPreviewSchema.safeParse({ ...preview, month: 13 }).success).toBe(false);
    expect(ResponseOutletUploadPreviewSchema.safeParse({ ...preview, year: 1999 }).success).toBe(false);
});

test("detail reuses the canonical pagination shape", () => {
    const parsed = ResponseOutletUploadDetailSchema.parse({
        preview: {
            ...preview,
            summary: {
                total_rows: 1, valid_rows: 0, invalid_rows: 1,
                stored_rows: 0, outlet_count: 0, product_count: 0, total_quantity: 0,
            },
        },
        invalid: {
            items: [{ row_number: 2, outlet_code: "PMS", reasons: ["Quantity tidak valid"] }],
            total: 1,
            page: 1,
            take: 25,
            query: { page: 1, take: 25 },
        },
    });
    expect(parsed.invalid.items[0]?.row_number).toBe(2);
    expect(parsed.invalid.query.take).toBe(25);
});

test("detail rejects invalid pagination total that disagrees with preview", () => {
    expect(ResponseOutletUploadDetailSchema.safeParse({
        preview,
        invalid: { items: [], total: 5, page: 1, take: 25, query: { page: 1, take: 25 } },
    }).success).toBe(false);
});

test("execute result revision is sha-256 hex", () => {
    const result = {
        upload_id: preview.upload_id,
        kind: "BARDAT",
        month: 12,
        year: 2026,
        stored_rows: 3,
        invalid_rows: 0,
        replaced: true,
        revision: "a".repeat(64),
        saved_at: "2026-10-08T06:05:00.000Z",
    };
    expect(ResponseOutletUploadSchema.parse(result).revision).toHaveLength(64);
    expect(ResponseOutletUploadSchema.safeParse({ ...result, revision: "a".repeat(63) }).success).toBe(false);
    expect(ResponseOutletUploadSchema.safeParse({ ...result, kind: "OTHER" }).success).toBe(false);
});

test("query defaults and caps invalid pagination", () => {
    expect(QueryOutletUploadSchema.parse({})).toEqual({ page: 1, take: 25 });
    expect(QueryOutletUploadSchema.parse({ page: "2", take: "100" })).toEqual({ page: 2, take: 100 });
    expect(QueryOutletUploadSchema.safeParse({ take: 101 }).success).toBe(false);
    expect(QueryOutletUploadSchema.safeParse({ page: "abc" }).success).toBe(false);
});

test("shared upload limits are exported", () => {
    expect(OUTLET_UPLOAD_MAX_FILE_BYTES).toBe(10 * 1024 * 1024);
    expect(OUTLET_UPLOAD_MAX_ROWS).toBe(50_000);
    expect(OUTLET_UPLOAD_PREVIEW_TTL_SECONDS).toBe(1800);
});
