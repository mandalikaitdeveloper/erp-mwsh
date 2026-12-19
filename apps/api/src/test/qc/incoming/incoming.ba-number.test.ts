import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { nextBaNumber } from "../../../modules/application/qc/internal/qc.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { connectTestClient } from "../sampling-standard/sampling-standard.fixture.js";
import { defectItem } from "./incoming.decision-body.fixture.js";
import { decide, decisionsOf, requestOf, seedSampledLot, type Entry } from "./incoming.decision-lot.fixture.js";
import { seedHold } from "./incoming.decision-place.fixture.js";
import { jakartaDate } from "./incoming.fixture.js";
import { cleanupPlanIncoming, countedLot, pcsItem, seedPlanIncoming } from "./incoming.sampling-plan.fixture.js";

// The BA number of the QC form FRM-QC-11 (final-decision BR48, BR49, AC60–AC64, AC74, AB25). The dates of the generator cases are
// far in the future, so no Hold of another suite has their head.

const observer = await connectTestClient();
const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
afterAll(async () => {
    put.mockRestore();
    del.mockRestore();
    await observer.end();
});
beforeEach(cleanupPlanIncoming);
afterEach(async () => {
    setSystemTime();
    await cleanupPlanIncoming();
});

const HOLD_9: Entry = { result: "HOLD", defects: [defectItem(9, "Tutup bocor")] };
const next = (kind: "BAH" | "BAK", businessDate: string) => prisma.$transaction((tx) => nextBaNumber(tx, kind, businessDate));
/** Stored quality Holds with the given BA numbers, one per lot of one Incoming (L580: one seedSampledLot per test). */
const storedHolds = async (...baNumbers: string[]) => {
    const lot = await seedSampledLot(observer, { lots: baNumbers.length });
    await Promise.all(baNumbers.map(async (baNumber, index) => {
        const hold = await seedHold(lot.lot_ids[index]!);
        await prisma.qCDecision.update({ where: { id: hold.id }, data: { ba_number: baNumber } });
    }));
};

describe("the number generator", () => {
    test("AC60: the first quality BA of a day is 001, the next one 002", async () => {
        expect(await next("BAH", "2031-03-04")).toBe("BA-QC-KUA-31-03-04-001");

        await storedHolds("BA-QC-KUA-31-03-04-001");

        expect(await next("BAH", "2031-03-04")).toBe("BA-QC-KUA-31-03-04-002");
    });

    test("AC61: the quantity BA counts on its own", async () => {
        await storedHolds("BA-QC-KUA-31-03-04-001");

        expect(await next("BAK", "2031-03-04")).toBe("BA-QC-KTS-31-03-04-001");
    });

    test("AC62: a new WIB day starts at 001 again", async () => {
        await storedHolds("BA-QC-KUA-31-03-04-002");

        expect(await next("BAH", "2031-03-05")).toBe("BA-QC-KUA-31-03-05-001");
    });

    test("AC63: 1000 follows 999", async () => {
        await storedHolds("BA-QC-KUA-31-03-04-999");

        expect(await next("BAH", "2031-03-04")).toBe("BA-QC-KUA-31-03-04-1000");
    });

    test("AC63: with 999 and 1000 stored, 1001 follows (the longer number is the higher one)", async () => {
        await storedHolds("BA-QC-KUA-31-03-04-999", "BA-QC-KUA-31-03-04-1000");

        expect(await next("BAH", "2031-03-04")).toBe("BA-QC-KUA-31-03-04-1001");
    });

    test("AC74: the number takes the business date that the caller passes, not the clock", async () => {
        setSystemTime(new Date("2031-03-04T17:00:30.000Z")); // 5 March 2031, 00:00:30 WIB

        expect(await next("BAH", "2031-03-04")).toBe("BA-QC-KUA-31-03-04-001");
    });

    test("AC64: an older number of the month format stays and does not move the daily sequence", async () => {
        await storedHolds("BAH-203103-00001");

        expect(await next("BAH", "2031-03-04")).toBe("BA-QC-KUA-31-03-04-001");
        expect(await prisma.qCDecision.count({ where: { ba_number: "BAH-203103-00001" } })).toBe(1);
    });
});

describe("a saved Hold", () => {
    test("AC60, AC74: a quality Hold gets the daily number of its own check date", async () => {
        const lot = await seedSampledLot(observer);

        await decide(lot, await requestOf(lot, HOLD_9));

        const hold = (await decisionsOf(lot.lot_ids[0]!)).at(-1)!;
        const date = hold.occurred_on.toISOString().slice(2, 10);
        expect(hold.ba_number).toMatch(new RegExp(`^BA-QC-KUA-${date}-\\d{3,}$`));
    });

    test("AC74: a quality Hold that waits on the lot lock past midnight (WIB) takes the date of its save for both the date and the number", async () => {
        const lot = await seedSampledLot(observer);
        const today = jakartaDate();
        const request = await requestOf(lot, HOLD_9);
        const lock = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_lots WHERE id = ${lot.lot_ids[0]!}::uuid FOR UPDATE`; });
        setSystemTime(new Date(`${today}T16:59:50.000Z`)); // 23:59:50 WIB

        const saved = decide(lot, request);
        await waitForLockWaiters(1);
        setSystemTime(new Date(`${today}T17:00:30.000Z`)); // 00:00:30 WIB of the next day
        await lock.release();
        await saved;

        const hold = (await decisionsOf(lot.lot_ids[0]!)).at(-1)!;
        const date = hold.occurred_on.toISOString().slice(0, 10);
        expect(date).not.toBe(today);
        expect(hold.ba_number).toStartWith(`BA-QC-KUA-${date.slice(2)}-`);
    });

    test("AB25: two quality Holds of independent lots at the same time get two consecutive numbers", async () => {
        // Noon WIB, so both saves have one business date: a save after midnight would start at 001 again (AC62).
        setSystemTime(new Date(`${jakartaDate()}T05:00:00.000Z`));
        const first = await seedSampledLot(observer);
        // A second Incoming of its own PO under the same sampling standard.
        const second = await seedPlanIncoming([pcsItem(countedLot("1000"))], { coverage_rule: "COUNT", hold_balance: true });
        const requests = [await requestOf(first, HOLD_9), await requestOf(second, HOLD_9)];

        await Promise.all([decide(first, requests[0]!), decide(second, requests[1]!)]);

        const numbers = await Promise.all([first, second].map(async (lot) => (await decisionsOf(lot.lot_ids[0]!)).at(-1)!.ba_number!));
        const sequence = numbers.map((number) => Number(number.slice(number.lastIndexOf("-") + 1))).sort((a, b) => a - b);
        expect(new Set(numbers).size).toBe(2);
        expect(new Set(numbers.map((number) => number.slice(0, number.lastIndexOf("-")))).size).toBe(1);
        expect(sequence[1]! - sequence[0]!).toBe(1);
    });
});
