import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ResponseRecommendationApprovePreviewSchema } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import { env } from "../../../../config/env.js";
import { redisClient } from "../../../../config/redis.js";
import type { SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { loadUnitContent } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { markLegacyUnits } from "../../../fixtures/recommendation-units.js";
import { cleanupRecommendationFlow, discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { cleanupActivity, codeOf, dataOf, postJson, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { createItemRm, createSigner, type SignerFixture } from "../../../forecast/sign-off/sign-off.fixtures.js";

// T35: the route of the preview through the public URL, the route guard (N9), the limits (api.md → Limits), and the shared
// rate limiter. Units are Discontinue units of 2043 (2044 and 2045 for the bound), far from the periods of the other files.
const URL = "/api/app/purchase/po/recommendation-approval/preview";
const YEAR = 2043;
const ROUTE_DIR = join(import.meta.dir, "../../../../modules/application/purchase/po/recommendation-approval");

const refOf = (unit: SignOffUnit) => ({ kind: "DISCONTINUE" as const, key: "DISCONTINUE", month: unit.month, year: unit.year });
const emptyEntry = async (unit: SignOffUnit) => ({
    mode: "EMPTY" as const, unit: refOf(unit), fingerprint: (await loadUnitContent(prisma, unit)).fingerprint, lifecycle_id: null,
});
const signedEntry = (month: number, year: number) => ({
    mode: "SIGNED" as const, unit: { kind: "DISCONTINUE" as const, key: "DISCONTINUE", month, year }, fingerprint: "a".repeat(64), maker_sign_off_id: crypto.randomUUID(),
});

let approver: SignerFixture;
let submitter: SignerFixture;
let approveToken: string;
let submitToken: string;

// The cleanup removes every "@wosg.test" account, so the two signers are made again after it for each test.
beforeEach(async () => {
    await cleanupRecommendationFlow();
    approver = await createSigner("ra-approver");
    submitter = await createSigner("ra-submitter");
    approveToken = await tokenFor(approver, ["forecast:rm:approve"]);
    submitToken = await tokenFor(submitter, ["forecast:rm:submit"]);
});
afterAll(async () => {
    await cleanupRecommendationFlow();
    await cleanupActivity();
});

describe("without the release (N9, A20)", () => {
    test("Given approval_released_at is null, then a valid request answers 503 RECOMMENDATION_NOT_RELEASED", async () => {
        const res = await postJson(URL, { units: [await emptyEntry(discontinueUnit(1, YEAR))] }, await approveToken);

        expect(res.status).toBe(503);
        expect(await codeOf(res)).toBe("RECOMMENDATION_NOT_RELEASED");
    });
});

describe("after the release", () => {
    useApprovalRelease();

    test("Given no token, then 401", async () => {
        const res = await postJson(URL, { units: [await emptyEntry(discontinueUnit(1, YEAR))] });

        expect(res.status).toBe(401);
    });

    test("PN3 (P3-R11-F2): Given a valid body and a token that holds only forecast:rm:submit, then 403; with forecast:rm:approve the same body answers 200", async () => {
        const body = { units: [await emptyEntry(discontinueUnit(1, YEAR))] };

        const forbidden = await postJson(URL, body, await submitToken);
        const allowed = await postJson(URL, body, await approveToken);

        expect(forbidden.status).toBe(403);
        expect(allowed.status).toBe(200);
        expect(ResponseRecommendationApprovePreviewSchema.parse(await dataOf(allowed))).toMatchObject({ unit_count: 1, empty_unit_count: 1 });
    });

    test("PF3: Given a legacy unit, then the preview answers 200 and lists it in skipped[] with cause LEGACY, never 409", async () => {
        const unit = discontinueUnit(2, YEAR);
        await markLegacyUnits([unit]);

        const res = await postJson(URL, { units: [{ mode: "SIGNED", unit: refOf(unit), fingerprint: "b".repeat(64), maker_sign_off_id: crypto.randomUUID() }] }, await approveToken);

        expect(res.status).toBe(200);
        const data = ResponseRecommendationApprovePreviewSchema.parse(await dataOf(res));
        expect(data.skipped).toMatchObject([{ cause: "LEGACY", unit: refOf(unit) }]);
        expect(data.unit_count).toBe(0);
    });

    test("Given the public URL, then the route registers before /:slug (no PO detail answer such as 404 or 405)", async () => {
        const res = await app.request("/api/app/purchase/po/recommendation-approval/preview", { method: "GET", headers: { Authorization: `Bearer ${await approveToken}` } });

        // Only POST exists: a GET falls through to nothing or to the "/:slug" detail of a PO named "recommendation-approval".
        expect([404, 405]).toContain(res.status);
    });

    describe("request limits (api.md → Limits)", () => {
        test("AC38: Given a schema failure, a duplicate unit, an unknown field, or 201 units, then 400", async () => {
            const token = await approveToken;
            const entry = signedEntry(1, YEAR);
            const manyUnits = Array.from({ length: 201 }, (_unused, index) => signedEntry((index % 12) + 1, 2100 - Math.floor(index / 12) - 1 + 0));

            const cases = [
                { units: [] },
                { units: [entry, entry] },
                { units: [{ ...entry, extra: true }] },
                { units: [entry], idempotency_key: crypto.randomUUID() },
                { units: manyUnits },
                { units: [{ ...entry, fingerprint: "not-a-hash" }] },
            ];
            for (const body of cases) expect((await postJson(URL, body, token)).status).toBe(400);
        });

        test("AC44: Given EMPTY entries of two months, then 400", async () => {
            const entries = [await emptyEntry(discontinueUnit(1, YEAR)), await emptyEntry(discontinueUnit(2, YEAR))];

            expect((await postJson(URL, { units: entries }, await approveToken)).status).toBe(400);
        });

        test("Given a body over 64 KiB, then 413 PAYLOAD_TOO_LARGE before the validation runs", async () => {
            const res = await postJson(URL, { units: [signedEntry(1, YEAR)], padding: "x".repeat(70 * 1024) }, await approveToken);

            expect(res.status).toBe(413);
            expect(await codeOf(res)).toBe("PAYLOAD_TOO_LARGE");
        });
    });

    describe("the 2000 WO bound (S15, AC54, AC54b)", () => {
        let unitA: SignOffUnit;
        let unitB: SignOffUnit;

        beforeEach(async () => {
            unitA = discontinueUnit(3, YEAR + 1);
            unitB = discontinueUnit(4, YEAR + 1);
            const sample = await createItemRm("BOUND0", "NONE");
            const base = await prisma.item.findUniqueOrThrow({ where: { id: sample.id }, select: { category_id: true, unit_id: true, updated_by: true } });
            await prisma.item.createMany({
                data: Array.from({ length: 2500 }, (_unused, index) => ({
                    sku: `WOSG-BOUND-${String(index).padStart(4, "0")}`, type: "RM" as const, name: `WOSG bound ${index}`,
                    category_id: base.category_id, unit_id: base.unit_id, updated_by: base.updated_by,
                })),
            });
            const items = await prisma.item.findMany({ where: { sku: { startsWith: "WOSG-BOUND-" } }, select: { id: true }, orderBy: { sku: "asc" } });
            await prisma.rMWorkOrder.createMany({
                data: [
                    ...items.map((item) => ({ item_id: item.id, item_type: "RM" as const, source: "DISCONTINUE" as const, month: unitA.month, year: unitA.year, quantity: 1, created_by: "wosg.writer@wosg.test", updated_by: "wosg.writer@wosg.test" })),
                    ...items.slice(0, 5).map((item) => ({ item_id: item.id, item_type: "RM" as const, source: "DISCONTINUE" as const, month: unitB.month, year: unitB.year, quantity: 1, created_by: "wosg.writer@wosg.test", updated_by: "wosg.writer@wosg.test" })),
                ],
            });
        }, 120_000);

        const entryOf = async (unit: SignOffUnit) => ({
            mode: "SIGNED" as const, unit: refOf(unit), fingerprint: (await loadUnitContent(prisma, unit)).fingerprint, maker_sign_off_id: crypto.randomUUID(),
        });

        test("AC54: Given one unit with 2500 WOs, then the request passes the bound (the unit is skipped for its stage, not refused)", async () => {
            const res = await postJson(URL, { units: [await entryOf(unitA)] }, await approveToken);

            expect(res.status).toBe(200);
            expect(ResponseRecommendationApprovePreviewSchema.parse(await dataOf(res)).skipped).toMatchObject([{ cause: "WRONG_STAGE" }]);
        }, 60_000);

        test("AC54b: Given several units that hold 2505 WOs in total, then 422 RECOMMENDATION_BATCH_TOO_LARGE", async () => {
            const res = await postJson(URL, { units: [await entryOf(unitA), await entryOf(unitB)] }, await approveToken);

            expect(res.status).toBe(422);
            expect(await codeOf(res)).toBe("RECOMMENDATION_BATCH_TOO_LARGE");
        }, 60_000);

        test("Given several units under the bound, then the request passes", async () => {
            const res = await postJson(URL, { units: [await entryOf(unitB), await entryOf(discontinueUnit(5, YEAR + 1))] }, await approveToken);

            expect(res.status).toBe(200);
        }, 60_000);
    });

    describe("rate limit (PN3, P3-R11-F1)", () => {
        const namespacePattern = "ratelimit:*:recommendation-approval:*";
        const clearLimiter = async () => {
            const keys = await redisClient.keys(namespacePattern);
            if (keys.length > 0) await redisClient.del(...keys);
        };
        afterEach(clearLimiter);

        test("Given ten requests of one actor in a minute, then the eleventh answers 429 RATE_LIMIT_EXCEEDED, and no RATE_LIMIT_BLOCKED follows", async () => {
            await clearLimiter();
            const token = await approveToken;
            const body = { units: [await emptyEntry(discontinueUnit(6, YEAR + 1))] };
            const previous = env.NODE_ENV;
            env.NODE_ENV = "production";
            try {
                for (let index = 0; index < 10; index += 1) expect((await postJson(URL, body, token)).status).toBe(200);
                const limited = await postJson(URL, body, token);
                const again = await postJson(URL, body, token);

                expect(limited.status).toBe(429);
                expect(await codeOf(limited)).toBe("RATE_LIMIT_EXCEEDED");
                expect(await codeOf(again)).toBe("RATE_LIMIT_EXCEEDED");
            } finally {
                env.NODE_ENV = previous;
            }
        }, 60_000);
    });
});

// N9: every route file of the folder mounts the 503 guard itself. The check reads the files from the directory, so a new
// route file without the guard fails here (T27 does the same for the recommendation folder).
const GUARD = "requireApprovalReleased";
const REGISTRATION = /\.(?:get|post|put|patch|delete)\(/g;

/** The source text of the arguments of every route registration `x.post(...)` of a file, without comments (A2-R1-F7). */
const registrationsOf = (source: string): string[] => {
    const text = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    const found: string[] = [];
    for (const match of text.matchAll(REGISTRATION)) {
        let depth = 1;
        let index = (match.index ?? 0) + match[0].length;
        const start = index;
        while (index < text.length && depth > 0) {
            if (text[index] === "(") depth += 1;
            else if (text[index] === ")") depth -= 1;
            index += 1;
        }
        found.push(text.slice(start, index - 1));
    }
    return found;
};

/** The outermost arguments of a registration, split at the commas of depth 0, after string and template literals are emptied (A2-R2-F2, R3-F1). */
const topLevelArguments = (args: string): string[] => {
    const text = args.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
    const pieces: string[] = [];
    let depth = 0;
    let start = 0;
    for (let index = 0; index < text.length; index += 1) {
        const char = text[index];
        if (char === "(" || char === "[" || char === "{") depth += 1;
        else if (char === ")" || char === "]" || char === "}") depth -= 1;
        else if (char === "," && depth === 0) {
            pieces.push(text.slice(start, index).trim());
            start = index + 1;
        }
    }
    pieces.push(text.slice(start).trim());
    return pieces;
};

// A file passes when it registers at least one route and every registration has the guard as one of its outermost arguments (an identifier).
// A mention in an import, a comment, a path, a handler body, a nested call, or another registration of the same file does not count.
const routeFilesWithoutGuard = (files: ReadonlyArray<{ name: string; text: string }>): string[] =>
    files.filter((file) => {
        const registrations = registrationsOf(file.text);
        return registrations.length === 0 || registrations.some((args) => !topLevelArguments(args).some((argument) => argument === GUARD));
    }).map((file) => file.name);

describe("route guard test (N9)", () => {
    test("Given every route file of purchase/po/recommendation-approval/, then each one uses requireApprovalReleased", () => {
        const names = readdirSync(ROUTE_DIR).filter((name) => name.endsWith(".route.ts"));

        expect(names.length).toBeGreaterThan(0);
        expect(routeFilesWithoutGuard(names.map((name) => ({ name, text: readFileSync(join(ROUTE_DIR, name), "utf8") })))).toEqual([]);
    });

    test("Given a route file without the guard, then the check names it", () => {
        expect(routeFilesWithoutGuard([
            { name: "a.route.ts", text: "route.post('/x', requireApprovalReleased, handler)" },
            { name: "b.route.ts", text: "route.post('/y', handler)" },
        ])).toEqual(["b.route.ts"]);
    });

    test("A2-R1-F7, A2-R2-F2: Given the guard only in an import or a comment, or on one of two registrations, or no registration at all, then the check names the file", () => {
        expect(routeFilesWithoutGuard([
            { name: "import.route.ts", text: "import { requireApprovalReleased } from './guard.js';\nroute.post('/y', handler);" },
            { name: "comment.route.ts", text: "// requireApprovalReleased\nroute.post('/y', handler);" },
            { name: "partial.route.ts", text: "route.post('/x', requireApprovalReleased, validate(schema), handler);\nroute.post('/y', handler);" },
            { name: "none.route.ts", text: "import { requireApprovalReleased } from './guard.js';" },
            { name: "path.route.ts", text: "route.post('/requireApprovalReleased', handler);" },
            { name: "template.route.ts", text: "route.post(`/requireApprovalReleased`, handler);" },
            // R3-F1: the name inside a handler body or a nested call is not a middleware argument of the registration.
            { name: "inline.route.ts", text: "route.post('/y', (c) => c.json({ requireApprovalReleased: false }));" },
            { name: "nested.route.ts", text: "route.post('/y', wrap(requireApprovalReleased), handler);" },
            { name: "full.route.ts", text: "route.post('/x', requireApprovalReleased, validate(schema), handler);\nroute.post('/y', requireApprovalReleased, handler);" },
        ])).toEqual(["import.route.ts", "comment.route.ts", "partial.route.ts", "none.route.ts", "path.route.ts", "template.route.ts", "inline.route.ts", "nested.route.ts"]);
    });
});
