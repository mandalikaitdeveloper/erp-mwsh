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
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";
import { cleanupLegacyRows, createLegacyRm } from "../../production/legacy-rows.fixture.js";

// GET /forecast/rm/:item_id/model-history on items (S3b-1 T11, BR3, BR19; model-switch-margin BR10, D-3; AC16, AC23 data; AB3, AB4).

const RM_PREFIX = "FC-RM-MH-";
const fixture = itemPlanningFixture(RM_PREFIX);
const NOT_FOUND_MESSAGE = "Item tidak ditemukan / tidak eligible forecast";
const ACTOR_EMAIL = "forecast-rm-model-history@test.local";
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const historyPath = (itemId: string) => `/api/app/forecast/rm/${itemId}/model-history`;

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

// The fixture removes the model decisions (Restrict FK) before its items.
async function cleanupFixtures() {
    await fixture.cleanup();
}

beforeEach(cleanupFixtures);
afterEach(cleanupFixtures);

async function seedRm(suffix: string, deletedAt: Date | null = null) {
    const item = await fixture.createRm({ sku: `${RM_PREFIX}${suffix}` });
    if (deletedAt) await prisma.item.update({ where: { id: item.id }, data: { deleted_at: deletedAt } });
    return item;
}

type DecisionSeed = Omit<Prisma.RmForecastModelDecisionCreateManyInput, "item_id" | "item_type" | "rm_id">;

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
        data: decisions.map((decision) => ({ ...decision, item_id: rmId, item_type: "RM" as const })),
    });
}

describe("GET /api/app/forecast/rm/:item_id/model-history", () => {
    test("rejects a request without a token with 401", async () => {
        const rm = await seedRm("AUTH");

        const res = await app.request(historyPath(rm.id));

        expect(res.status).toBe(401);
    });

    test("rejects a user without forecast:rm:read with 403 (AB3)", async () => {
        const rm = await seedRm("PERM");
        await seedDecisions(rm.id, [AC16_NOVEMBER]);

        const responses = await Promise.all([noPermToken, runToken].map((token) =>
            app.request(historyPath(rm.id), { headers: auth(token) })));

        for (const res of responses) {
            expect(res.status).toBe(403);
            expect(await res.json()).toMatchObject({ code: "FORBIDDEN" });
        }
    });

    test("returns 404 NOT_FOUND for an unknown item id (AB4)", async () => {
        const res = await app.request(historyPath("00000000-0000-4000-8000-000000000000"), { headers: auth(readToken) });

        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ error: "NotFoundError", code: "NOT_FOUND", message: NOT_FOUND_MESSAGE });
    });

    test("returns 404 NOT_FOUND for an item in Trash that still has decisions (AB4, D11)", async () => {
        const rm = await seedRm("DELETED", new Date("2026-11-20T00:00:00.000Z"));
        await seedDecisions(rm.id, [AC16_NOVEMBER]);

        const res = await app.request(historyPath(rm.id), { headers: auth(readToken) });

        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ error: "NotFoundError", code: "NOT_FOUND", message: NOT_FOUND_MESSAGE });
    });

    test("rejects an empty or malformed item id with 422 VALIDATION_ERROR", async () => {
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

        const res = await app.request(historyPath(rm.id), { headers: auth(readToken) });

        expect(res.status).toBe(200);
        const body = HistoryEnvelopeSchema.parse(await res.json());
        expect(body.data).toMatchObject({ item_id: rm.id, sku: `${RM_PREFIX}X`, item_type: "RM" });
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

        const res = await app.request(historyPath(rm.id), { headers: auth(readToken) });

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

    test("BR3: an old RM decision of the same period never shows", async () => {
        const item = await seedRm("OLD");
        // Guards the old-row filter (`item_id IS NOT NULL`, kept until S12d).
        const old = await createLegacyRm("mh-old-rm");
        await prisma.rmForecastModelDecision.create({ data: { ...AC16_NOVEMBER, rm_id: old.id } });
        try {
            await seedDecisions(item.id, [{ ...AC16_NOVEMBER, year: 2026, month: 10 }]);

            const res = await app.request(historyPath(item.id), { headers: auth(readToken) });

            const body = HistoryEnvelopeSchema.parse(await res.json());
            expect(body.data.items.map((entry) => [entry.year, entry.month])).toEqual([[2026, 10]]);
        } finally {
            await prisma.rmForecastModelDecision.deleteMany({ where: { rm_id: old.id } });
            await cleanupLegacyRows();
        }
    });

    test("returns an empty list for an item without decisions", async () => {
        const rm = await seedRm("EMPTY");

        const res = await app.request(historyPath(rm.id), { headers: auth(readToken) });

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

        const res = await app.request(historyPath(rm.id), { headers: auth(readToken) });

        expect(res.status).toBe(200);
        const body = HistoryEnvelopeSchema.parse(await res.json());
        expect(body.data.items).toHaveLength(RM_MODEL_HISTORY_MAX_ITEMS);
        expect(body.data.items[0]).toMatchObject({ year: 2026, month: 12 });
        expect(body.data.items[RM_MODEL_HISTORY_MAX_ITEMS - 1]).toMatchObject({ year: 2024, month: 1 });
    });
});
