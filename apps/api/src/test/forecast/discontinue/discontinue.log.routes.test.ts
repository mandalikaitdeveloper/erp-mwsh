import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Hono } from "hono";
import prisma from "../../../config/prisma.js";
import { errorHandler } from "../../../middleware/error.handler.js";
import { requireActive } from "../../../middleware/active.js";
import { authenticate } from "../../../middleware/auth.js";
import { encryptAccess } from "../../../lib/paseto.js";
import discontinueRoute from "../../../modules/application/forecast/discontinue/discontinue.route.js";
import { TEST_STAFF_ID } from "../../setup.js";
import { ACTOR, PERIOD, cleanupDiscontinue, createItemFg, createItemRm, setItemAnchor, setItemRecipe } from "./discontinue.fixtures.js";

// S26, L139: the anchor routes mounted with the real auth chain on a small app, so the test does not load the whole app.
const app = new Hono().use(authenticate).use(requireActive).route("/discontinue", discontinueRoute);
app.onError(errorHandler);

let adjustToken: string;
beforeAll(async () => {
  adjustToken = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms: ["forecast:rm:adjust"], is_system: false, email: ACTOR });
});
beforeEach(cleanupDiscontinue);
afterEach(cleanupDiscontinue);

const send = (method: string, path: string, body?: object) =>
  app.request(`/discontinue${path}`, {
    method,
    headers: { Authorization: `Bearer ${adjustToken}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

const CONTROL = /[\u0000-\u001f\u007f]/u;
const descriptions = async () =>
  (await prisma.loggingActivity.findMany({ where: { email: ACTOR, description: { contains: "Anchor Discontinue" } }, select: { description: true } })).map((log) => log.description);

describe("S26: the anchor activity logs keep no control character of a user value", () => {
  test("anchor save: the FG SKU and the anchor SKU lose their control characters in the log line", async () => {
    const fg = await createItemFg("CT\nFG");
    const anchor = await createItemRm("ct\tA");
    await setItemRecipe(fg.id, [{ componentId: anchor.id, quantity: "0.5" }]);

    const response = await send("PUT", "/anchors", { fg_item_id: fg.id, ...PERIOD, anchor_item_id: anchor.id, quantity: 10 });

    expect(response.status).toBe(200);
    const logs = await descriptions();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain("FDISC-CTFG");
    expect(logs[0]).toContain("FDISC-ctA");
    expect(logs[0]).not.toMatch(CONTROL);
  });

  test("anchor reset: the log line has no control character", async () => {
    const fg = await createItemFg("CT2");
    const anchor = await createItemRm("ct2-a");
    await setItemRecipe(fg.id, [{ componentId: anchor.id, quantity: "0.5" }]);
    await setItemAnchor(fg, anchor, 10);

    const response = await send("DELETE", `/anchors/${fg.id}?month=${PERIOD.month}&year=${PERIOD.year}`);

    expect(response.status).toBe(200);
    const logs = await descriptions();
    expect(logs).toHaveLength(1);
    expect(logs[0]).not.toMatch(CONTROL);
  });
});
