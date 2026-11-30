import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { env } from "../../config/env.js";
import { redisClient } from "../../config/redis.js";
import { BadRequestError, ConflictError } from "../../lib/errors.js";
import { assertReportSize, assertSelectedMembership, escapeCell, serializeTableReportCsv } from "../../lib/table-report.js";
import { rateLimitRequestKey } from "../../middleware/rate.limit.js";
import { limitTableReports } from "../../middleware/report-rate-limit.js";

describe("limitTableReports: one shared factory for the report budget (S15)", () => {
    test("the per-IP bucket keeps the namespace `<namespace>-ip` of each report", async () => {
        const previous = env.NODE_ENV;
        const namespace = `table-report-factory-${Date.now()}`;
        const key = rateLimitRequestKey(`${namespace}-ip`, "ip:127.0.0.1");
        env.NODE_ENV = "production";
        try {
            const probe = new Hono();
            probe.post("/", limitTableReports(namespace), (c) => c.text("ok"));

            expect((await probe.request("/", { method: "POST" })).status).toBe(200);
            expect(await redisClient.exists(key)).toBe(1);
        } finally {
            env.NODE_ENV = previous;
            await redisClient.del(key);
        }
    });
});

describe("escapeCell: formula-safe CSV cells (S18, AB2)", () => {
    test("writes null as an empty cell and booleans as TRUE or FALSE", () => {
        expect(escapeCell(null)).toBe("");
        expect(escapeCell(true)).toBe("TRUE");
        expect(escapeCell(false)).toBe("FALSE");
    });
    test("writes a number as text and never escapes it, even a negative one", () => {
        expect(escapeCell(0.9)).toBe("0.9");
        expect(escapeCell(-1)).toBe("-1");
    });
    test("gives the apostrophe prefix to text that starts with a formula character", () => {
        for (const lead of ["=", "+", "-", "@", "\t", "\r", "\n", "＝", "＋", "－", "＠"]) {
            expect(escapeCell(`${lead}SUM(A1)`)).toContain(`'${lead}`);
        }
        expect(escapeCell("=SUM(A1)")).toBe("'=SUM(A1)");
    });
    test("keeps plain text as it is", () => {
        expect(escapeCell("PRD-FO-AAA uji")).toBe("PRD-FO-AAA uji");
    });
    test("quotes a text with a comma and doubles its quotes", () => {
        expect(escapeCell('say "hi", now')).toBe('"say ""hi"", now"');
    });
    test("quotes a text with a line break, so the CRLF stays inside one cell", () => {
        expect(escapeCell("a\r\nb")).toBe('"a\r\nb"');
    });
    test("protects a text that starts with a line feed, inside quotes", () => {
        expect(escapeCell("\nBotol kaca")).toBe(`"'\nBotol kaca"`);
    });
});

describe("serializeTableReportCsv: UTF-8 BOM, CRLF, escaped cells (S18)", () => {
    test("writes the BOM, the header, one line per row, and CRLF line ends", () => {
        const bytes = serializeTableReportCsv({
            columns: [{ key: "a", label: "FG SKU" }, { key: "b", label: "QUANTITY" }],
            rows: [{ a: "=X", b: 0.9 }, { a: "PRD-1", b: null }],
        });
        const text = bytes.toString("utf8");

        expect(bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true);
        expect(text.slice(1)).toBe("FG SKU,QUANTITY\r\n'=X,0.9\r\nPRD-1,\r\n");
    });
});

describe("table report guards", () => {
    test("accepts integer counts through the cap", () => {
        for (const count of [0, 1, 50_000]) expect(() => assertReportSize(count)).not.toThrow();
    });
    test("rejects invalid counts before materialization", () => {
        for (const count of [-1, 0.5, 50_001, NaN, Infinity]) {
            let loaded = false;
            expect(() => { assertReportSize(count); loaded = true; }).toThrow(BadRequestError);
            expect(loaded).toBe(false);
        }
        try { assertReportSize(50_001); } catch (error) {
            expect(error).toBeInstanceOf(BadRequestError);
            if (error instanceof BadRequestError) {
                expect(error.statusCode).toBe(400);
                expect(error.message).toContain("Persempit filter");
            }
        }
    });
    test("matches string and numeric IDs without coercion or click order", () => {
        expect(() => assertSelectedMembership([2, 1], [1, 2])).not.toThrow();
        expect(() => assertSelectedMembership(["b", "a"], ["a", "b"])).not.toThrow();
        expect(() => assertSelectedMembership<string | number>([1], ["1"])).toThrow(ConflictError);
    });
    test("uses a generic conflict without exposing missing identifiers", () => {
        try { assertSelectedMembership(["private-record"], []); } catch (error) {
            expect(error).toBeInstanceOf(ConflictError);
            if (error instanceof ConflictError) {
                expect(error.statusCode).toBe(409);
                expect(error.message).toBe("Pilihan data berubah. Refresh dan pilih ulang.");
                expect(error.message).not.toContain("private-record");
            }
        }
    });
});
