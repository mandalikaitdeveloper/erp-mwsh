import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
    RM_MODEL_HISTORY_MAX_ITEMS,
    ResponseRmModelHistorySchema,
} from "@erp/shared/forecast/rm/rm-model-history.schema";
import type { Prisma } from "@prisma/client";

// GET /forecast/rm/:rm_slug/model-history (BR10, D-3; AC16, AC23 data; AB3, AB4).

const RM_PREFIX = "FC-RM-MH-";
const ACTOR_EMAIL = "forecast-rm-model-history@test.local";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const historyPath = (rmSlug: string) => `/api/app/forecast/rm/${rmSlug}/model-history`;

const HistoryEnvelopeSchema = z.object({
    status: z.literal("success"),
    data: ResponseRmModelHistorySchema,
});

let noPermToken: string;
let runToken: string;
let readToken: string;

beforeAll(async () => {
    noPermToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: [], is_system: false, email: ACTOR_EMAIL });
    runToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:run"], is_system: false, email: ACTOR_EMAIL });
    readToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:read"], is_system: false, email: ACTOR_EMAIL });
});

// Deleting the fixture RM cascades its decisions (data.md → Delete strategy).
async function cleanupFixtures() {
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: RM_PREFIX } } });
}

beforeEach(cleanupFixtures);
afterEach(cleanupFixtures);

async function seedRm(suffix: string, deletedAt: Date | null = null) {
    return prisma.rawMaterial.create({
        data: {
            barcode: `${RM_PREFIX}${suffix}`,
            slug: `fc-rm-mh-${suffix.toLowerCase()}`,
            name: `RM Riwayat ${suffix}`,
            deleted_at: deletedAt,
        },
    });
}

type DecisionSeed = Omit<Prisma.RmForecastModelDecisionCreateManyInput, "rm_id">;

// AC16: Auto in November, THETA 18.50 previous, ETS 16.00 best, chosen ETS by the margin.
const AC16_NOVEMBER: DecisionSeed = {
    year: 2026, month: 11,
    previous_model: "THETA", previous_mape: "18.50",
    best_model: "ETS", best_mape: "16.00",
    chosen_model: "ETS", chosen_mape: "16.00",
    reason: "MARGIN", margin_used: "2.00", threshold_used: null,
};

async function seedDecisions(rmId: string, decisions: DecisionSeed[]) {
    await prisma.rmForecastModelDecision.createMany({
        data: decisions.map((decision) => ({ ...decision, rm_id: rmId })),
    });
}

describe("GET /api/app/forecast/rm/:rm_slug/model-history", () => {
    test("rejects a request without a token with 401", async () => {
        const rm = await seedRm("AUTH");

        const res = await app.request(historyPath(rm.slug));

        expect(res.status).toBe(401);
    });

    test("rejects a user without forecast:rm:read with 403 (AB3)", async () => {
        const rm = await seedRm("PERM");
        await seedDecisions(rm.id, [AC16_NOVEMBER]);

        const responses = await Promise.all([noPermToken, runToken].map((token) =>
            app.request(historyPath(rm.slug), { headers: auth(token) })));

        for (const res of responses) {
            expect(res.status).toBe(403);
            expect(await res.json()).toMatchObject({ code: "FORBIDDEN" });
        }
    });

    test("returns 404 NOT_FOUND for an unknown RM slug (AB4)", async () => {
        const res = await app.request(historyPath("fc-rm-mh-unknown"), { headers: auth(readToken) });

        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ error: "NotFoundError", code: "NOT_FOUND", message: "RM tidak ditemukan" });
    });

    test("returns 404 NOT_FOUND for a soft-deleted RM that still has decisions (AB4, D11)", async () => {
        const rm = await seedRm("DELETED", new Date("2026-11-20T00:00:00.000Z"));
        await seedDecisions(rm.id, [AC16_NOVEMBER]);

        const res = await app.request(historyPath(rm.slug), { headers: auth(readToken) });

        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ error: "NotFoundError", code: "NOT_FOUND", message: "RM tidak ditemukan" });
    });

    test("rejects an empty or too long RM slug with 422 VALIDATION_ERROR", async () => {
        const paths = [historyPath("%20"), historyPath("x".repeat(151))];

        const responses = await Promise.all(paths.map((path) => app.request(path, { headers: auth(readToken) })));

        for (const res of responses) {
            expect(res.status).toBe(422);
            expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
        }
    });

    test("returns the decisions of the RM newest period first, with 2-decimal MAPE as numbers (AC16)", async () => {
        const rm = await seedRm("X");
        const otherRm = await seedRm("OTHER");
        await seedDecisions(rm.id, [
            {
                year: 2025, month: 12,
                previous_model: "THETA", previous_mape: "14.20",
                best_model: "SIMPLE_MOVING_AVERAGE", best_mape: "13.10",
                chosen_model: "THETA", chosen_mape: "14.20",
                reason: "KEPT", margin_used: "2.00", threshold_used: "15.00",
            },
            AC16_NOVEMBER,
            {
                year: 2026, month: 10,
                previous_model: null, previous_mape: null,
                best_model: "THETA", best_mape: "17.05",
                chosen_model: "THETA", chosen_mape: "17.05",
                reason: "NEW", margin_used: "2.00", threshold_used: null,
            },
        ]);
        await seedDecisions(otherRm.id, [{ ...AC16_NOVEMBER, year: 2027, month: 1 }]);

        const res = await app.request(historyPath(rm.slug), { headers: auth(readToken) });

        expect(res.status).toBe(200);
        const body = HistoryEnvelopeSchema.parse(await res.json());
        expect(body.data).toMatchObject({ rm_slug: rm.slug, rm_code: `${RM_PREFIX}X`, rm_name: "RM Riwayat X" });
        expect(body.data.items.map((item) => [item.year, item.month])).toEqual([[2026, 11], [2026, 10], [2025, 12]]);
        expect(body.data.items[0]).toMatchObject({
            year: 2026, month: 11,
            previous_model: "THETA", previous_mape: 18.5,
            best_model: "ETS", best_mape: 16,
            chosen_model: "ETS", chosen_mape: 16,
            reason: "MARGIN", margin_used: 2, threshold_used: null,
        });
        expect(body.data.items[2]).toMatchObject({ reason: "KEPT", threshold_used: 15, previous_mape: 14.2 });
    });

    test("returns a manual decision with its chosen MAPE and no best model (AC23 data)", async () => {
        const rm = await seedRm("MANUAL");
        await seedDecisions(rm.id, [{
            year: 2026, month: 11,
            previous_model: "ETS", previous_mape: null,
            best_model: null, best_mape: null,
            chosen_model: "THETA", chosen_mape: "17.25",
            reason: "MANUAL", margin_used: "2.00", threshold_used: null,
        }]);

        const res = await app.request(historyPath(rm.slug), { headers: auth(readToken) });

        expect(res.status).toBe(200);
        const body = HistoryEnvelopeSchema.parse(await res.json());
        expect(body.data.items).toHaveLength(1);
        expect(body.data.items[0]).toMatchObject({
            year: 2026, month: 11,
            previous_model: "ETS", previous_mape: null,
            best_model: null, best_mape: null,
            chosen_model: "THETA", chosen_mape: 17.25,
            reason: "MANUAL",
        });
    });

    test("returns an empty list for an RM without decisions", async () => {
        const rm = await seedRm("EMPTY");

        const res = await app.request(historyPath(rm.slug), { headers: auth(readToken) });

        expect(res.status).toBe(200);
        const body = HistoryEnvelopeSchema.parse(await res.json());
        expect(body.data.items).toEqual([]);
    });

    test("returns at most 36 decisions, the newest periods (D-3)", async () => {
        const rm = await seedRm("CAP");
        // 40 months: September 2023 to December 2026.
        const periods = Array.from({ length: 40 }, (_, index) => {
            const offset = 2023 * 12 + 8 + index;
            return { year: Math.floor(offset / 12), month: (offset % 12) + 1 };
        });
        await seedDecisions(rm.id, periods.map((period) => ({ ...AC16_NOVEMBER, ...period })));

        const res = await app.request(historyPath(rm.slug), { headers: auth(readToken) });

        expect(res.status).toBe(200);
        const body = HistoryEnvelopeSchema.parse(await res.json());
        expect(body.data.items).toHaveLength(RM_MODEL_HISTORY_MAX_ITEMS);
        expect(body.data.items[0]).toMatchObject({ year: 2026, month: 12 });
        expect(body.data.items[RM_MODEL_HISTORY_MAX_ITEMS - 1]).toMatchObject({ year: 2024, month: 1 });
    });
});
