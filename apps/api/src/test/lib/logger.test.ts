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
});
