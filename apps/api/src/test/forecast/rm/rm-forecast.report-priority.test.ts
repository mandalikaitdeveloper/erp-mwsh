import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { ResponseForecastRmPrintReportSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { itemPlanningFixture } from "./fixtures/item-planning.fixture.js";

// ARC item (C2-R1-F7, R3-R1-F10): the RM report CSV and print take the `priority` filter of the screen list and the
// `work_order_priority` column (BR2, AC3; DESIGN.md DS-B02: an output holds every row that passes the screen filter).
// The cell of a row with no WO in the read month stays empty.
const PREFIX = "RMRPP-";
const fixture = itemPlanningFixture(PREFIX);
const ACTOR = "rm-report-priority@test.local";
const BASE = "/api/app/forecast/rm";
const PERIOD_QUERY = { start_month: 1, start_year: 2027, horizon: 1, search: PREFIX };

let readToken: string;
let noPermToken: string;
beforeAll(async () => {
    const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
    readToken = await token(["forecast:rm:read"]);
    noPermToken = await token([]);
});
beforeEach(async () => {
    await fixture.cleanup();
    await fixture.pinSetting();
});
afterEach(async () => {
    await fixture.cleanup();
    await fixture.restoreSetting();
});

/** An RM item with a need in January 2027, and optionally its General WO of that month with a Priority. */
async function seedRm(suffix: string, priority?: "PRIORITY" | "NON_PRIORITY") {
    const rm = await fixture.createRm({ sku: `${PREFIX}${suffix}` });
    const fg = await fixture.createFg({ sku: `${PREFIX}F${suffix}` });
    await fixture.setRecipe(fg.id, [{ componentId: rm.id, quantity: 1 }]);
    await fixture.setForecast(fg.id, 1, 2027, { base: 100 });
    if (priority) {
        await prisma.rMWorkOrder.create({
            data: { item_id: rm.id, item_type: "RM", month: 1, year: 2027, quantity: new Prisma.Decimal(10), priority, created_by: ACTOR },
        });
    }
    return rm;
}

const headers = (token: string) => ({ Authorization: `Bearer ${token}`, "content-type": "application/json" });
const post = (path: string, body: object, token = readToken) => app.request(`${BASE}${path}`, { method: "POST", headers: headers(token), body: JSON.stringify(body) });
const csvLines = async (response: Response) => (await response.text()).replace("\uFEFF", "").split("\r\n").filter(Boolean);

describe("POST /report/csv with the Priority filter and column", () => {
    test("priority filters the rows like the screen list: PRIORITY, NON_PRIORITY, and none; a row with no WO is in neither result", async () => {
        await seedRm("A", "NON_PRIORITY");
        await seedRm("B", "PRIORITY");
        await seedRm("C");
        const csv = (priority?: string) => post("/report/csv", { scope: "ALL", query: { ...PERIOD_QUERY, ...(priority ? { priority } : {}) }, columns: ["sku"] });

        const priorityRows = await csv("PRIORITY");
        const nonPriorityRows = await csv("NON_PRIORITY");
        const allRows = await csv();

        expect(priorityRows.status).toBe(200);
        expect(await csvLines(priorityRows)).toEqual(["SKU", `${PREFIX}B`]);
        expect(await csvLines(nonPriorityRows)).toEqual(["SKU", `${PREFIX}A`]);
        expect(await csvLines(allRows)).toEqual(["SKU", `${PREFIX}A`, `${PREFIX}B`, `${PREFIX}C`]);
    });

    test("the Priority column holds the WO Priority of the read month; the cell of a row with no WO is empty", async () => {
        await seedRm("A", "NON_PRIORITY");
        await seedRm("B", "PRIORITY");
        await seedRm("C");

        const response = await post("/report/csv", { scope: "ALL", query: PERIOD_QUERY, columns: ["sku", "work_order_priority"] });

        expect(response.status).toBe(200);
        expect(await csvLines(response)).toEqual(["SKU,Priority", `${PREFIX}A,NON_PRIORITY`, `${PREFIX}B,PRIORITY`, `${PREFIX}C,`]);
    });

    test("a WO of another month does not fill the cell and does not match the filter", async () => {
        const rm = await seedRm("A");
        await prisma.rMWorkOrder.create({
            data: { item_id: rm.id, item_type: "RM", month: 2, year: 2027, quantity: new Prisma.Decimal(5), priority: "PRIORITY", created_by: ACTOR },
        });

        const column = await post("/report/csv", { scope: "ALL", query: PERIOD_QUERY, columns: ["sku", "work_order_priority"] });
        const filtered = await post("/report/csv", { scope: "ALL", query: { ...PERIOD_QUERY, priority: "PRIORITY" }, columns: ["sku"] });

        expect(await csvLines(column)).toEqual(["SKU,Priority", `${PREFIX}A,`]);
        expect(await csvLines(filtered)).toEqual(["SKU"]);
    });

    test("a Priority value outside the enum is refused, and the route keeps its 401 and 403", async () => {
        await seedRm("A", "PRIORITY");
        const body = { scope: "ALL", query: { ...PERIOD_QUERY, priority: "HIGH" }, columns: ["sku"] };

        const bad = await post("/report/csv", body);
        const forbidden = await post("/report/csv", { scope: "ALL", query: PERIOD_QUERY, columns: ["sku"] }, noPermToken);
        const anonymous = await app.request(`${BASE}/report/csv`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

        expect([400, 422]).toContain(bad.status);
        expect(bad.status).not.toBe(200);
        expect(forbidden.status).toBe(403);
        expect(anonymous.status).toBe(401);
    });
});

describe("POST /report/print with the Priority filter and column", () => {
    test("priority filters the print rows and the Priority column is part of the print contract", async () => {
        await seedRm("A", "NON_PRIORITY");
        await seedRm("B", "PRIORITY");
        await seedRm("C");

        const response = await post("/report/print", { scope: "ALL", query: { ...PERIOD_QUERY, priority: "PRIORITY" }, columns: ["sku", "work_order_priority"] });

        expect(response.status).toBe(200);
        const printed = ResponseForecastRmPrintReportSchema.parse((await response.json()).data);
        expect(printed.columns).toEqual([{ key: "sku", label: "SKU" }, { key: "work_order_priority", label: "Priority" }]);
        expect(printed.rows.map((row) => [row.sku, row.work_order_priority])).toEqual([[`${PREFIX}B`, "PRIORITY"]]);
    });

    test("the cell of a row with no WO is empty in the print rows", async () => {
        await seedRm("A");

        const response = await post("/report/print", { scope: "ALL", query: PERIOD_QUERY, columns: ["sku", "work_order_priority"] });

        const printed = ResponseForecastRmPrintReportSchema.parse((await response.json()).data);
        expect(printed.rows.map((row) => [row.sku, row.work_order_priority])).toEqual([[`${PREFIX}A`, ""]]);
    });
});
