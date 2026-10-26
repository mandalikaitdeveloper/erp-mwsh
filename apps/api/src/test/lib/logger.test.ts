import { describe, expect, test } from "bun:test";
import { serializeLogValue } from "../../lib/logger.js";

describe("logger metadata serialization", () => {
    test("serializes Date values as ISO strings while preserving redaction", () => {
        expect(serializeLogValue({
            po_date: new Date("2026-09-25T00:00:00.000Z"),
            nested: {
                expected_delivery_date: new Date("2026-10-02T00:00:00.000Z"),
                authorization: "Bearer private-token",
            },
        })).toEqual({
            po_date: "2026-09-25T00:00:00.000Z",
            nested: {
                expected_delivery_date: "2026-10-02T00:00:00.000Z",
                authorization: "[REDACTED]",
            },
        });
    });

    test("redacts integration api keys even when nested under a non-sensitive name", () => {
        expect(serializeLogValue({
            api_key: "erp_abcdefgh_secret",
            data: { api_key: "erp_abcdefgh_secret", label: "prod" },
        })).toEqual({
            api_key: "[REDACTED]",
            data: { api_key: "[REDACTED]", label: "prod" },
        });
    });

    test("redacts the customer reference of a stock document, a personal identifier (S03, review F9)", () => {
        expect(serializeLogValue({
            document_id: "0b6f5c1e-8a0e-4d6c-9a39-6d1f2f0a7c01",
            customer_ref: "CUST-0812345678",
            location: { type: "outlet", code: "MKG" },
        })).toEqual({
            document_id: "0b6f5c1e-8a0e-4d6c-9a39-6d1f2f0a7c01",
            customer_ref: "[REDACTED]",
            location: { type: "outlet", code: "MKG" },
        });
    });
});
