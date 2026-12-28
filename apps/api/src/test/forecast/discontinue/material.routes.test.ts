import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { ResponseDiscontinueMaterialSchema, ResponseDiscontinueWorkOrderSaveSchema } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { ACTOR, PERIOD, cleanupDiscontinue, createItemDiscontinueOrder, createItemFg, createItemRm, setItemAnchor, setItemRecipe } from "./discontinue.fixtures.js";

const BASE = "/api/app/forecast/discontinue/materials";
const PERIOD_QUERY = `month=${PERIOD.month}&year=${PERIOD.year}`;

let noPermToken: string;
let readToken: string;
let writeToken: string;

beforeAll(async () => {
  const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
  noPermToken = await token([]);
  readToken = await token(["forecast:rm:read"]);
  writeToken = await token(["forecast:rm:workorder-write"]);
});
beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const call = (method: string, path: string, token?: string, body?: object | string) =>
  app.request(`${BASE}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
  });

async function seed() {
  const fg = await createItemFg("RM1");
  const a = await createItemRm("rma");
  await setItemRecipe(fg.id, [{ componentId: a.id, quantity: 1 }]);
  await setItemAnchor(fg, a, 7);
  return { a };
}

const saveBody = () => ({ ...PERIOD, idempotency_key: randomUUID() });
const csvBody = { scope: "ALL", query: { ...PERIOD } };
const logCount = (text: string) => prisma.loggingActivity.count({ where: { email: ACTOR, description: { contains: text } } });
const discontinueOrderCount = () => prisma.rMWorkOrder.count({ where: { source: "DISCONTINUE", item: { sku: { startsWith: "FDISC-" } } } });

describe("AC17: 401 and 403", () => {
  test("every route returns 401 without a token", async () => {
    const responses = await Promise.all([
      call("GET", `?${PERIOD_QUERY}`),
      call("POST", "/work-orders", undefined, saveBody()),
      call("POST", "/report/csv", undefined, csvBody),
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401]);
  });

  test("list and CSV need forecast:rm:read; save needs forecast:rm:workorder-write", async () => {
    await seed();

    expect((await call("GET", `?${PERIOD_QUERY}`, writeToken)).status).toBe(403);
    expect((await call("GET", `?${PERIOD_QUERY}`, noPermToken)).status).toBe(403);
    expect((await call("POST", "/report/csv", noPermToken, csvBody)).status).toBe(403);
    expect((await call("POST", "/report/csv", writeToken, csvBody)).status).toBe(403);
    expect((await call("POST", "/work-orders", readToken, saveBody())).status).toBe(403);
    expect((await call("POST", "/work-orders", noPermToken, saveBody())).status).toBe(403);
    expect(await discontinueOrderCount()).toBe(0);
  });
});

describe("list and save", () => {
  test("the list returns the shared row shape on item ids", async () => {
    const { a } = await seed();

    const response = await call("GET", `?${PERIOD_QUERY}`, readToken);

    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { items: unknown[]; total: number } };
    expect(ResponseDiscontinueMaterialSchema.parse(body.data.items[0])).toMatchObject({ item_id: a.id, sku: a.sku, recommendation: 7 });
  });

  test("the list takes 500 rows per page; 501 is 400", async () => {
    await seed();

    const page500 = await call("GET", `?${PERIOD_QUERY}&take=500`, readToken);
    const page501 = await call("GET", `?${PERIOD_QUERY}&take=501`, readToken);

    expect([page500.status, page501.status]).toEqual([200, 400]);
    expect(((await page500.json()) as { data: { take: number } }).data.take).toBe(500);
  });

  test("save writes one activity log; a replay returns replayed: true and writes none", async () => {
    await seed();
    const body = saveBody();

    const first = await call("POST", "/work-orders", writeToken, body);
    const replay = await call("POST", "/work-orders", writeToken, body);

    expect(first.status).toBe(200);
    expect(ResponseDiscontinueWorkOrderSaveSchema.parse(((await first.json()) as { data: unknown }).data)).toMatchObject({ created: 1, replayed: false });
    expect(replay.status).toBe(200);
    expect(ResponseDiscontinueWorkOrderSaveSchema.parse(((await replay.json()) as { data: unknown }).data).replayed).toBe(true);
    expect(await logCount("Work Order Discontinue")).toBe(1);
    expect(await discontinueOrderCount()).toBe(1);
  });

  test("a save body without an idempotency key, or with an extra key, is 400", async () => {
    expect((await call("POST", "/work-orders", writeToken, { ...PERIOD })).status).toBe(400);
    expect((await call("POST", "/work-orders", writeToken, { ...saveBody(), created_by: "x" })).status).toBe(400);
  });
});

describe("CSV report (BR14, S18)", () => {
  test("returns text/csv with a BOM and writes the activity log", async () => {
    await seed();

    const response = await call("POST", "/report/csv", readToken, csvBody);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(new Uint8Array(await response.arrayBuffer()).slice(0, 3)).toEqual(new Uint8Array([0xef, 0xbb, 0xbf]));
    expect(await logCount("Report Discontinue material")).toBe(1);
  });

  test("a stale SELECTED id is 409; a slug id and paging fields in the query are 400", async () => {
    await seed();
    const stranger = await createItemRm("rm-stranger");

    expect((await call("POST", "/report/csv", readToken, { scope: "SELECTED", selected_ids: [stranger.id], query: { ...PERIOD } })).status).toBe(409);
    expect((await call("POST", "/report/csv", readToken, { scope: "SELECTED", selected_ids: ["fdisc-rm-slug"], query: { ...PERIOD } })).status).toBe(400);
    expect((await call("POST", "/report/csv", readToken, { scope: "ALL", query: { ...PERIOD, page: 1 } })).status).toBe(400);
  });

  test("R3-R1-F10: the query takes the priority filter; a value outside the enum is 400", async () => {
    const { a } = await seed();
    const order = await createItemDiscontinueOrder(a, 7);
    await prisma.rMWorkOrder.update({ where: { id: order.id }, data: { priority: "PRIORITY" } });

    const filtered = await call("POST", "/report/csv", readToken, { scope: "ALL", query: { ...PERIOD, priority: "NON_PRIORITY" }, columns: ["sku"] });
    const matching = await call("POST", "/report/csv", readToken, { scope: "ALL", query: { ...PERIOD, priority: "PRIORITY" }, columns: ["sku"] });
    const bad = await call("POST", "/report/csv", readToken, { scope: "ALL", query: { ...PERIOD, priority: "HIGH" }, columns: ["sku"] });

    expect(filtered.status).toBe(200);
    // `Response.text()` already strips the BOM.
    expect((await filtered.text()).split("\r\n")).toEqual(["SKU", ""]);
    expect((await matching.text()).split("\r\n")).toEqual(["SKU", a.sku, ""]);
    expect(bad.status).toBe(400);
  });

  test("a body over 16 MiB is 413", async () => {
    const huge = JSON.stringify({ scope: "ALL", query: { ...PERIOD }, pad: "x".repeat(16 * 1024 * 1024 + 1) });

    expect((await call("POST", "/report/csv", readToken, huge)).status).toBe(413);
  });
});
