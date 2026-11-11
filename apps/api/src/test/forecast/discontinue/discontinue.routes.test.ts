import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { TEST_STAFF_ID } from "../../setup.js";
import {
  ResponseDiscontinueAnchorResetSchema,
  ResponseDiscontinueFgSchema,
  ResponseDiscontinueLossSchema,
} from "@erp/shared/forecast/discontinue/discontinue.schema";
import { ACTOR, PERIOD, cleanupDiscontinue, createFg, createRm, setAnchor, setRecipe } from "./discontinue.fixtures.js";

const BASE = "/api/app/forecast/discontinue";
const PERIOD_QUERY = `month=${PERIOD.month}&year=${PERIOD.year}`;

let noPermToken: string;
let readToken: string;
let adjustToken: string;

beforeAll(async () => {
  const token = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: ACTOR });
  noPermToken = await token([]);
  readToken = await token(["forecast:rm:read"]);
  adjustToken = await token(["forecast:rm:adjust"]);
});
beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const call = (method: string, path: string, token?: string, body?: object) =>
  app.request(`${BASE}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

async function seedFg() {
  const fg = await createFg("RT");
  const anchor = await createRm("rt-a");
  const other = await createRm("rt-b");
  await setRecipe(fg.id, [{ rm_id: anchor.id, quantity: "0.5" }, { rm_id: other.id, quantity: "1" }]);
  return { fg, anchor, other };
}

const saveBody = (fgSlug: string, rmSlug: string) => ({ fg_slug: fgSlug, ...PERIOD, anchor_rm_slug: rmSlug, quantity: 10 });
const logCount = (text: string) => prisma.loggingActivity.count({ where: { email: ACTOR, description: { contains: text } } });

describe("401 without a token", () => {
  test("every route returns 401", async () => {
    const { fg, anchor } = await seedFg();

    const responses = await Promise.all([
      call("GET", `/fg?${PERIOD_QUERY}`),
      call("GET", `/fg/${fg.slug}/loss?${PERIOD_QUERY}`),
      call("PUT", "/anchors", undefined, saveBody(fg.slug, anchor.slug)),
      call("DELETE", `/anchors/${fg.slug}?${PERIOD_QUERY}`),
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401]);
  });
});

describe("403 without the permission", () => {
  test("FG list and loss need forecast:rm:read", async () => {
    const { fg } = await seedFg();

    expect((await call("GET", `/fg?${PERIOD_QUERY}`, noPermToken)).status).toBe(403);
    expect((await call("GET", `/fg/${fg.slug}/loss?${PERIOD_QUERY}`, adjustToken)).status).toBe(403);
  });

  test("anchor save and reset need forecast:rm:adjust; nothing changes", async () => {
    const { fg, anchor } = await seedFg();
    await setAnchor(fg.id, anchor.id, 5);

    expect((await call("PUT", "/anchors", readToken, saveBody(fg.slug, anchor.slug))).status).toBe(403);
    expect((await call("DELETE", `/anchors/${fg.slug}?${PERIOD_QUERY}`, readToken)).status).toBe(403);
    expect(Number((await prisma.discontinueAnchor.findFirstOrThrow({ where: { fg_id: fg.id } })).quantity)).toBe(5);
  });
});

describe("400 invalid input", () => {
  test("an invalid anchor body, a missing period, and take over 500 are 400", async () => {
    const { fg, anchor } = await seedFg();

    const badBody = await call("PUT", "/anchors", adjustToken, { ...saveBody(fg.slug, anchor.slug), quantity: 0 });
    const extraKey = await call("PUT", "/anchors", adjustToken, { ...saveBody(fg.slug, anchor.slug), created_by: "x" });
    const noPeriod = await call("GET", "/fg", readToken);
    const bigTake = await call("GET", `/fg?${PERIOD_QUERY}&take=501`, readToken);
    const badMonth = await call("DELETE", `/anchors/${fg.slug}?month=13&year=${PERIOD.year}`, adjustToken);

    expect([badBody.status, extraKey.status, noPeriod.status, bigTake.status, badMonth.status]).toEqual([400, 400, 400, 400, 400]);
    expect(await prisma.discontinueAnchor.count({ where: { fg_id: fg.id } })).toBe(0);
  });
});

describe("success with the exact permission", () => {
  test("the FG list takes 500 rows per page", async () => {
    await seedFg();

    const response = await call("GET", `/fg?${PERIOD_QUERY}&take=500`, readToken);

    expect(response.status).toBe(200);
    expect(((await response.json()) as { data: { take: number } }).data.take).toBe(500);
  });

  test("FG list and loss return their shared shapes", async () => {
    const { fg, anchor } = await seedFg();
    await setAnchor(fg.id, anchor.id, 10);

    const list = await call("GET", `/fg?${PERIOD_QUERY}&search=FDISC-RT`, readToken);
    const loss = await call("GET", `/fg/${fg.slug}/loss?${PERIOD_QUERY}`, readToken);

    expect(list.status).toBe(200);
    const listBody = (await list.json()) as { data: { items: unknown[]; total: number } };
    expect(listBody.data.total).toBe(1);
    expect(ResponseDiscontinueFgSchema.parse(listBody.data.items[0]).anchor).toMatchObject({ equivalent_fg: 20, valid: true });
    expect(loss.status).toBe(200);
    expect(ResponseDiscontinueLossSchema.parse(((await loss.json()) as { data: unknown }).data).rows).toHaveLength(2);
  });

  test("anchor save writes the activity log and returns the FG row", async () => {
    const { fg, anchor } = await seedFg();

    const response = await call("PUT", "/anchors", adjustToken, saveBody(fg.slug, anchor.slug));

    expect(response.status).toBe(200);
    expect(ResponseDiscontinueFgSchema.parse(((await response.json()) as { data: unknown }).data).anchor).toMatchObject({ quantity: 10, equivalent_fg: 20 });
    expect(await logCount(fg.code)).toBe(1);
  });

  test("anchor reset writes the activity log; a second reset is 404 and writes none", async () => {
    const { fg, anchor } = await seedFg();
    await setAnchor(fg.id, anchor.id, 10);

    const first = await call("DELETE", `/anchors/${fg.slug}?${PERIOD_QUERY}`, adjustToken);
    const second = await call("DELETE", `/anchors/${fg.slug}?${PERIOD_QUERY}`, adjustToken);

    expect(first.status).toBe(200);
    expect(ResponseDiscontinueAnchorResetSchema.parse(((await first.json()) as { data: unknown }).data)).toEqual({ reset: true });
    expect(second.status).toBe(404);
    expect(await logCount(fg.slug)).toBe(1);
  });

  test("a non-recipe anchor RM is 400 and an unknown FG loss is 404", async () => {
    const { fg } = await seedFg();
    const stranger = await createRm("rt-x");

    expect((await call("PUT", "/anchors", adjustToken, saveBody(fg.slug, stranger.slug))).status).toBe(400);
    expect((await call("GET", `/fg/fdisc-fg-missing/loss?${PERIOD_QUERY}`, readToken)).status).toBe(404);
  });
});
