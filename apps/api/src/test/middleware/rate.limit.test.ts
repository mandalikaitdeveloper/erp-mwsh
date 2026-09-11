import { describe, expect, test } from "bun:test";
import { rateLimitBlockKey, rateLimitRequestKey } from "../../middleware/rate.limit.js";

describe("rate-limit key namespaces", () => {
    test("separates request windows by namespace", () => {
        expect(rateLimitRequestKey("global", "203.0.113.10")).toBe(
            "ratelimit:req:global:203.0.113.10",
        );
        expect(rateLimitRequestKey("auth-refresh", "203.0.113.10")).not.toBe(
            rateLimitRequestKey("global", "203.0.113.10"),
        );
    });

    test("separates temporary blocks by namespace", () => {
        expect(rateLimitBlockKey("global", "203.0.113.10")).toBe(
            "ratelimit:block:global:203.0.113.10",
        );
        expect(rateLimitBlockKey("auth-refresh", "203.0.113.10")).not.toBe(
            rateLimitBlockKey("global", "203.0.113.10"),
        );
    });
});
