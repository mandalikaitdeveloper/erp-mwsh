import { afterEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { updateForecastHorizon } from "../../../modules/application/forecast/settings/settings.service.js";

const ACTOR = "horizon-race@test.local";

type Upsert = (args: unknown) => Promise<unknown>;

const uniqueError = () =>
    new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
    });

/**
 * The Prisma delegate is rebuilt on each property read, so a spy on it never fires. Shadow the
 * `forecastSetting` property with a delegate whose `upsert` is the given function.
 */
function stubUpsert(impl: Upsert): () => void {
    const delegate = prisma.forecastSetting;
    Object.defineProperty(prisma, "forecastSetting", {
        configurable: true,
        value: { upsert: impl },
    });
    return () => {
        Object.defineProperty(prisma, "forecastSetting", { configurable: true, value: delegate });
    };
}

afterEach(async () => {
    await prisma.forecastSetting
        .update({ where: { id: 1 }, data: { fg_horizon_months: 4, updated_by: null } })
        .catch(() => undefined);
});

describe("updateForecastHorizon first-write race", () => {
    test("P2002 from a concurrent first write is retried once and the value is stored", async () => {
        await prisma.forecastSetting.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
        const realUpsert = prisma.forecastSetting.upsert.bind(prisma.forecastSetting) as Upsert;
        let calls = 0;
        const restore = stubUpsert((args) => {
            calls += 1;
            return calls === 1 ? Promise.reject(uniqueError()) : realUpsert(args);
        });
        try {
            const saved = await updateForecastHorizon({ fg_horizon_months: 7 }, ACTOR);
            expect(calls).toBe(2);
            expect(saved).toMatchObject({ fg_horizon_months: 7, updated_by: ACTOR });
        } finally {
            restore();
        }
        const row = await prisma.forecastSetting.findUnique({ where: { id: 1 } });
        expect(row?.fg_horizon_months).toBe(7);
    });

    test("a second P2002 propagates after two attempts", async () => {
        let calls = 0;
        const restore = stubUpsert(() => {
            calls += 1;
            return Promise.reject(uniqueError());
        });
        try {
            await expect(updateForecastHorizon({ fg_horizon_months: 7 }, ACTOR)).rejects.toBeInstanceOf(
                Prisma.PrismaClientKnownRequestError,
            );
        } finally {
            restore();
        }
        expect(calls).toBe(2);
    });

    test("any other error propagates after one attempt", async () => {
        const boom = new Error("db down");
        let calls = 0;
        const restore = stubUpsert(() => {
            calls += 1;
            return Promise.reject(boom);
        });
        try {
            await expect(updateForecastHorizon({ fg_horizon_months: 7 }, ACTOR)).rejects.toBe(boom);
        } finally {
            restore();
        }
        expect(calls).toBe(1);
    });
});
