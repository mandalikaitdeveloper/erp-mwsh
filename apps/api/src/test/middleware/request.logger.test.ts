import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { Hono } from "hono";
import { z } from "zod";
import { logger } from "../../lib/logger.js";
import { validate } from "../../lib/validator.js";
import { requestLogger } from "../../middleware/request.logger.js";

const app = new Hono();
app.use("*", requestLogger);
app.post("/refused", (c) => c.json({ status: "error" }, 422));
app.post("/too-large", (c) => c.json({ status: "error" }, 413));
app.post("/valid", validate("json", z.object({ name: z.string() })), (c) => c.json({ status: "success" }, 200));

const warn = spyOn(logger, "warn");
const http = spyOn(logger, "http");
afterEach(() => {
    warn.mockClear();
    http.mockClear();
});

const post = (path: string, body: string) => app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": String(Buffer.byteLength(body)) },
    body,
});

const metaOf = (spy: typeof warn) => (spy.mock.calls as unknown[][])[0]?.[1] as Record<string, unknown> | undefined;

describe("requestLogger — request body (N6)", () => {
    test("logs the raw body of a small refused request", async () => {
        await post("/refused", JSON.stringify({ name: "a" }));

        expect(metaOf(warn)?.body).toEqual({ name: "a" });
    });

    test("does not read the raw body above 64 KB", async () => {
        await post("/refused", JSON.stringify({ name: "x".repeat(65 * 1024) }));

        expect(metaOf(warn)).toBeDefined();
        expect(metaOf(warn)).not.toHaveProperty("body");
    });

    test("does not read the raw body of a 413", async () => {
        await post("/too-large", JSON.stringify({ name: "a" }));

        expect(metaOf(warn)).not.toHaveProperty("body");
    });

    test("logs the validated body of an accepted request", async () => {
        await post("/valid", JSON.stringify({ name: "a", extra: 1 }));

        expect(metaOf(http)?.body).toEqual({ name: "a" });
    });
});
