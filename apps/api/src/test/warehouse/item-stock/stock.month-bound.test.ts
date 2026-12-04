import { randomUUID } from "node:crypto";
import { describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { get, post, query, tokenWith } from "./stock.fixture.js";

// Security review T11, F1 (S06, H03): a month before 2000-01 answers 422 at validate(), so no service statement runs.
// Postgres refuses a year such as 0000 with 22008 (date/time field value out of range). The contract holds the lower
// bound (ITEM_STOCK_MIN_PERIOD_MONTH). The service has no guard of its own: validate() answers first.
// How each test shows that no statement ran: the answer is 422 with the contract message, where a statement would
// answer 500 (the 22008 error) for the Ringkasan and 404 STOCK_ITEM_NOT_FOUND for the Kartu Stok of an unknown item;
// and a report writes no activity row, because its log call comes after the read.

const FG_READ = "warehouse:item-stock:fg:read";
const BASE = "/api/app/warehouse/item-stock";
const STAFF_EMAIL = "staff@test.local";
const MIN_MESSAGE = "Bulan tidak boleh sebelum 2000-01";
const BAD = { period_month: "0000-01", period_month_to: "0000-02" };

const reportCount = () =>
    prisma.loggingActivity.count({ where: { email: STAFF_EMAIL, description: { startsWith: "Laporan stok item" } } });

describe("a month before 2000-01 answers 422 and runs no statement (F1)", () => {
    test("the Ringkasan answers 422 for 0000-01 to 0000-02", async () => {
        const token = await tokenWith([FG_READ]);

        const res = await get(`${BASE}/fg/summary?${query(BAD)}`, token);

        expect(res.status).toBe(422);
        expect(JSON.stringify(await res.json())).toContain(MIN_MESSAGE);
    });

    test("the Ringkasan answers 422 for 0000-01 alone, because the other month defaults to this month", async () => {
        const token = await tokenWith([FG_READ]);

        const res = await get(`${BASE}/fg/summary?${query({ period_month: "0000-01" })}`, token);

        expect(res.status).toBe(422);
    });

    test("the Kartu Stok answers 422 for 0000-01 to 0000-02, not 404, for an item that does not exist", async () => {
        const token = await tokenWith([FG_READ]);

        const res = await get(`${BASE}/fg/${randomUUID()}/card?${query(BAD)}`, token);

        expect(res.status).toBe(422);
        expect(JSON.stringify(await res.json())).toContain(MIN_MESSAGE);
    });

    test("the Ringkasan CSV and print answer 422 for 0000-01 to 0000-02 and write no activity row", async () => {
        const token = await tokenWith([FG_READ]);
        const before = await reportCount();

        for (const path of [`${BASE}/fg/summary/report/csv`, `${BASE}/fg/summary/report/print`]) {
            const res = await post(path, { query: BAD }, token);

            expect(res.status).toBe(422);
            expect(JSON.stringify(await res.json())).toContain(MIN_MESSAGE);
        }
        expect(await reportCount()).toBe(before);
    });

    test("the month 2000-01 itself passes the lower bound", async () => {
        const token = await tokenWith([FG_READ]);

        const res = await get(`${BASE}/fg/summary?${query({ search: "no-such-sku-zz", period_month: "2000-01", period_month_to: "2000-12" })}`, token);

        expect(res.status).toBe(200);
    });
});
