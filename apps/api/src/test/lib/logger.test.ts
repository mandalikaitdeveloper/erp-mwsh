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
});
