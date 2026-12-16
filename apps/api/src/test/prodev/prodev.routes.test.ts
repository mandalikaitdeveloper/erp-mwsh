import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ResponseProdevFinishSchema } from "@erp/shared/prodev/finish.schema";
import { ResponseProdevForecastSchema, ResponseProdevRunSchema } from "@erp/shared/prodev/forecast.schema";
import {
  ResponseProdevAdoptableGroupListSchema,
  ResponseProdevComponentOptionListSchema,
  ResponseProdevFgOptionListSchema,
  ResponseProdevReferenceGroupListSchema,
  ResponseProdevReferenceMemberListSchema,
  ResponseProdevReferenceRecipeSchema,
} from "@erp/shared/prodev/options.schema";
import {
  ResponseProdevProjectionListSchema,
  ResponseProdevBomSchema,
  ResponseProdevProjectionDeleteSchema,
  ResponseProdevProjectionSchema,
  ResponseProdevSalesSchema,
} from "@erp/shared/prodev/projection.schema";
import {
  ResponseProdevRecommendationListSchema,
  ResponseProdevCorrectionsSchema,
} from "@erp/shared/prodev/recommendation.schema";
import {
  ResponseProdevWorkOrderDiscardSchema,
  ResponseProdevWorkOrderUpsertSchema,
} from "@erp/shared/prodev/work-order.schema";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { TEST_STAFF_ID } from "../setup.js";
import { ACTOR, PRDV, cleanupProdev, createFgItem, createGroup, createRmItem, itemSku, pinSalesHistoryMonths, setItemRecipe } from "./prodev.fixtures.js";
import { LAUNCH, UNKNOWN_ID, createProdevWorkOrder, seedProjection, setForecast } from "./prodev.seed.js";

const BASE = "/api/app/prodev";
const EMAILS = { read: "prodev.read@test.local", manage: "prodev.manage@test.local", finish: "prodev.finish@test.local", none: "prodev.none@test.local" };

type Key = keyof typeof EMAILS;
const tokens = {} as Record<Key, string>;
const token = (perms: string[], email: string) =>
  encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email });

let restoreSetting: () => Promise<void>;
beforeAll(async () => {
  restoreSetting = await pinSalesHistoryMonths(3);
  tokens.read = await token(["prodev:read"], EMAILS.read);
  tokens.manage = await token(["prodev:manage"], EMAILS.manage);
  tokens.finish = await token(["prodev:finish"], EMAILS.finish);
  tokens.none = await token([], EMAILS.none);
});
async function cleanup() {
  await cleanupProdev();
  await prisma.loggingActivity.deleteMany({ where: { email: { in: Object.values(EMAILS) } } });
}
afterAll(async () => {
  await cleanup();
  await restoreSetting();
});
beforeEach(cleanup);
afterEach(cleanup);

type Init = { token?: string; body?: unknown; raw?: string };
async function call(method: string, path: string, init: Init = {}) {
  const headers: Record<string, string> = {};
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  let body: string | undefined;
  if (init.raw !== undefined) {
    body = init.raw;
    headers["content-type"] = "application/json";
  } else if (init.body !== undefined) {
    body = JSON.stringify(init.body);
    headers["content-type"] = "application/json";
  }
  return app.request(`${BASE}${path}`, { method, headers, ...(body !== undefined ? { body } : {}) });
}
const data = async (res: Response) => ((await res.json()) as { data: unknown }).data;
const error = async (res: Response) => (await res.json()) as { code: string };
const logRows = () => prisma.loggingActivity.count({ where: { email: { in: Object.values(EMAILS) } } });

/** Runs a mutation and asserts it wrote at least one activity-log row. */
async function expectLogged(run: () => Promise<Response>, status: number): Promise<Response> {
  const before = await logRows();
  const res = await run();
  expect(res.status).toBe(status);
  expect(await logRows()).toBeGreaterThan(before);
  return res;
}

async function seed() {
  const itemA = await createRmItem("rt1");
  const itemB = await createRmItem("rt2");
  const { projection, members } = await seedProjection("Rt", [
    { key: "RT1", bom: [{ component: itemA, quantity: 1 }, { component: itemB, quantity: 2 }] },
  ]);
  await setForecast(projection.id, members[0]!.id, [100, 100, 100], 10);
  return { itemA, itemB, projection, member: members[0]! };
}

/** An old Projection: its member has `fg_id` only (ADR 0029). Prodev must treat it as unknown (BR1, AC28). */
async function seedOldProjection() {
  const group = await createGroup(`${PRDV} Rt Old`);
  const reference = await createGroup(`${PRDV} Rt Old Ref`);
  const fg = await prisma.finishGood.create({ data: { code: `RTOLD-${PRDV}`, slug: `rtold-${PRDV}`.toLowerCase(), name: `${PRDV} rt old`, status: "NEW_LAUNCHING", updated_by: ACTOR } });
  return prisma.prodevProjection.create({
    data: {
      forecast_group_id: group.id, reference_group_id: reference.id, launch_month: LAUNCH.month, launch_year: LAUNCH.year, horizon: 3, created_by: ACTOR,
      members: { create: { fg_id: fg.id, reference_fg_id: fg.id } },
    },
  });
}

const NEW_SKU = itemSku("RTCNEW");

/**
 * Create bodies over fresh fixtures, for POST /projections. `body` makes a new group with one new FG item (sku only);
 * `adoptBody` adopts a NEW_LAUNCHING group of one fixture item.
 */
async function createWorld(options: { adoptedStatus?: "ACTIVE" } = {}) {
  const referenceGroup = await createGroup(`${PRDV} Rt Create Ref`);
  const reference = await createFgItem({ sku: itemSku("RTCREF"), name: "PRDV RTC REF", status: "ACTIVE", group_id: referenceGroup.id, role: "SINGLE" });
  const adoptedGroup = await createGroup(`${PRDV} Rt Adopt Group`);
  const fg = await createFgItem({
    sku: itemSku("RTC"), name: "PRDV RTC", group_id: adoptedGroup.id, role: "SINGLE", status: options.adoptedStatus ?? "NEW_LAUNCHING",
  });
  const component = await createRmItem("rtc");
  const bom = [{ component_item_id: component.id, quantity: 1 }];
  const common = { reference_group_id: referenceGroup.id, launch_month: LAUNCH.month, launch_year: LAUNCH.year, horizon: 3 };
  const body = {
    group: { mode: "NEW" as const, name: `${PRDV} Rt Create`, abbreviation: "RTC", gender: "UNISEX" as const },
    ...common,
    members: [{ sku: NEW_SKU, reference_item_id: reference.id, bom }],
  };
  const adoptBody = {
    group: { mode: "ADOPT" as const, group_id: adoptedGroup.id, gender: "UNISEX" as const },
    ...common,
    members: [{ item_id: fg.id, reference_item_id: reference.id, bom }],
  };
  return { body, adoptBody, fg, reference, component, referenceGroup, adoptedGroup, bom };
}

// ── Request matrix (401 and 403 per key, AC27) ───────────────────────────────

const ID = ":id";
const ROUTES: Array<[string, string, Exclude<Key, "none">]> = [
  ["GET", "/projections", "read"],
  ["POST", "/projections", "manage"],
  ["GET", `/projections/${ID}`, "read"],
  ["PUT", `/projections/${ID}`, "manage"],
  ["DELETE", `/projections/${ID}`, "manage"],
  ["GET", `/projections/${ID}/sales`, "read"],
  ["GET", `/projections/${ID}/bom`, "read"],
  ["POST", `/projections/${ID}/run`, "manage"],
  ["GET", `/projections/${ID}/forecast`, "read"],
  ["PATCH", `/projections/${ID}/forecast`, "manage"],
  ["GET", `/projections/${ID}/recommendation`, "read"],
  ["PUT", `/projections/${ID}/recommendation/corrections`, "manage"],
  ["POST", `/projections/${ID}/work-orders`, "manage"],
  ["DELETE", `/projections/${ID}/work-orders`, "manage"],
  ["POST", `/projections/${ID}/finish`, "finish"],
  ["GET", `/projections/${ID}/sign-off`, "read"],
  ["POST", `/projections/${ID}/sign-off`, "manage"],
  ["POST", `/projections/${ID}/sign-off/revoke`, "manage"],
  ["GET", "/fg-options", "manage"],
  ["GET", "/adoptable-groups", "manage"],
  ["GET", "/reference-groups", "manage"],
  ["GET", `/reference-groups/${ID}/members`, "manage"],
  ["GET", `/reference-items/${UNKNOWN_ID}/recipe`, "manage"],
  ["GET", "/component-options", "manage"],
];
const APPROVER_ROUTES: Array<[string, string]> = [
  ["POST", `/projections/${ID}/sign-off/approver`],
  ["POST", `/projections/${ID}/sign-off/approver/revoke`],
];
const pathOf = (path: string) => path.replace(ID, UNKNOWN_ID);

describe("AC27: authentication and permissions", () => {
  test.each(ROUTES)("401 without a token: %s %s", async (method, path) => {
    const res = await call(method, pathOf(path), { body: {} });
    expect(res.status).toBe(401);
  });

  test.each(ROUTES)("403 without any key and with the other two keys: %s %s", async (method, path, key) => {
    const others = (Object.keys(tokens) as Key[]).filter((candidate) => candidate !== key);
    for (const other of others) {
      const res = await call(method, pathOf(path), { token: tokens[other], body: {} });
      expect(res.status).toBe(403);
    }
  });

  test.each(APPROVER_ROUTES)("the approver route answers 401 without a token and 403 for every prodev key: %s %s", async (method, path) => {
    expect((await call(method, pathOf(path), { body: {} })).status).toBe(401);
    for (const key of Object.keys(tokens) as Key[]) {
      expect((await call(method, pathOf(path), { token: tokens[key], body: {} })).status).toBe(403);
    }
  });
});

// ── Reads ────────────────────────────────────────────────────────────────────

describe("reads with prodev:read", () => {
  test("list, detail, sales, bom, forecast, and recommendation return the shared response shapes", async () => {
    const { projection } = await seed();
    const read = tokens.read;

    const list = await call("GET", "/projections?search=Rt&status=OPEN&sortBy=launch&sortOrder=asc", { token: read });
    expect(list.status).toBe(200);
    const parsed = ResponseProdevProjectionListSchema.parse(await data(list));
    expect(parsed.items.map((item) => item.id)).toContain(projection.id);

    for (const [path, schema] of [
      [`/projections/${projection.id}`, ResponseProdevProjectionSchema],
      [`/projections/${projection.id}/sales`, ResponseProdevSalesSchema],
      [`/projections/${projection.id}/bom`, ResponseProdevBomSchema],
      [`/projections/${projection.id}/forecast`, ResponseProdevForecastSchema],
      [`/projections/${projection.id}/recommendation?take=1`, ResponseProdevRecommendationListSchema],
    ] as const) {
      const res = await call("GET", path, { token: read });
      expect(res.status).toBe(200);
      expect(schema.safeParse(await data(res)).success).toBe(true);
    }
  });

  test("AC25: a Projection response names each member with item_id, sku, and name, and has no slug", async () => {
    const { projection, member } = await seed();

    const res = await call("GET", `/projections/${projection.id}`, { token: tokens.read });

    const detail = ResponseProdevProjectionSchema.parse(await data(res));
    expect(detail.members).toHaveLength(1);
    expect(detail.members![0]).toMatchObject({ item_id: member.id, sku: member.sku, name: member.name });
    expect(JSON.stringify(await data(await call("GET", `/projections/${projection.id}`, { token: tokens.read })))).not.toMatch(/_slug|"slug"/);
  });

  test("projection list and recommendation take: 500 is accepted, 501 is 422 VALIDATION_ERROR, and no take answers 25 (ADR 0026)", async () => {
    const { projection } = await seed();
    for (const path of ["/projections", `/projections/${projection.id}/recommendation`]) {
      const max = await call("GET", `${path}?take=500`, { token: tokens.read });
      expect(max.status).toBe(200);
      expect(((await data(max)) as { take: number }).take).toBe(500);
      const over = await call("GET", `${path}?take=501`, { token: tokens.read });
      expect(over.status).toBe(422);
      expect(((await over.json()) as { code: string }).code).toBe("VALIDATION_ERROR");
      expect(((await data(await call("GET", path, { token: tokens.read }))) as { take: number }).take).toBe(25);
    }
  });

  test("404 for an unknown Projection and 422 for a malformed id or query", async () => {
    const read = tokens.read;
    for (const suffix of ["", "/sales", "/bom", "/forecast", "/recommendation"]) {
      expect((await call("GET", `/projections/${UNKNOWN_ID}${suffix}`, { token: read })).status).toBe(404);
    }
    expect((await call("GET", "/projections/not-a-uuid", { token: read })).status).toBe(422);
    expect((await call("GET", "/projections?take=501", { token: read })).status).toBe(422);
    expect((await call("GET", "/projections?status=BOGUS", { token: read })).status).toBe(422);
  });
});

describe("lookups with prodev:manage", () => {
  test("fg-options, reference-groups, members, reference recipe, and component-options return the shared shapes", async () => {
    const world = await createWorld();
    const manage = tokens.manage;
    await setItemRecipe(world.reference.id, [{ component_item_id: world.component.id, quantity: 1 }]);

    const cases = [
      [`/fg-options?reference_group_id=${world.referenceGroup.id}&abbreviation=MGB`, ResponseProdevFgOptionListSchema],
      ["/adoptable-groups?search=Rt", ResponseProdevAdoptableGroupListSchema],
      ["/reference-groups?search=Create%20Ref", ResponseProdevReferenceGroupListSchema],
      [`/reference-groups/${world.referenceGroup.id}/members`, ResponseProdevReferenceMemberListSchema],
      [`/reference-items/${world.reference.id}/recipe`, ResponseProdevReferenceRecipeSchema],
      ["/component-options?search=rtc", ResponseProdevComponentOptionListSchema],
    ] as const;
    for (const [path, schema] of cases) {
      const res = await call("GET", path, { token: manage });
      expect(res.status).toBe(200);
      expect(schema.safeParse(await data(res)).success).toBe(true);
    }
    expect((await call("GET", `/reference-groups/${UNKNOWN_ID}/members`, { token: manage })).status).toBe(404);
    expect((await call("GET", `/reference-items/${UNKNOWN_ID}/recipe`, { token: manage })).status).toBe(404);
    expect((await call("GET", "/component-options?take=101", { token: manage })).status).toBe(422);
  });

  test("the old paths /reference-fg/:slug/bom and /rm-options are gone (404)", async () => {
    expect((await call("GET", "/reference-fg/some-fg/bom", { token: tokens.manage })).status).toBe(404);
    expect((await call("GET", "/rm-options", { token: tokens.manage })).status).toBe(404);
  });

  test("adoptable-groups lists an eligible group and returns 422 on a bad query", async () => {
    const group = await createGroup(`${PRDV} Rt Adopt`);
    await createFgItem({ sku: `RTA-MAG-${PRDV}`, name: `${PRDV} Rt Adopt`, status: "NEW_LAUNCHING", group_id: group.id, role: "SINGLE" });

    const res = await call("GET", "/adoptable-groups?search=Rt%20Adopt", { token: tokens.manage });

    expect(res.status).toBe(200);
    const body = ResponseProdevAdoptableGroupListSchema.parse(await data(res));
    expect(body.items).toEqual([{ id: group.id, name: `${PRDV} Rt Adopt`, member_count: 1, default_abbreviation: `MAG-${PRDV}` }]);
    for (const bad of ["?take=101", "?page=0", `?search=${"x".repeat(101)}`]) {
      expect((await call("GET", `/adoptable-groups${bad}`, { token: tokens.manage })).status).toBe(422);
    }
  });

  test("fg-options returns 422 without the abbreviation or with a bad id, and 404 for an unknown group", async () => {
    const world = await createWorld();

    const missing = await call("GET", `/fg-options?reference_group_id=${world.referenceGroup.id}`, { token: tokens.manage });
    const badId = await call("GET", "/fg-options?reference_group_id=nope&abbreviation=MGB", { token: tokens.manage });
    const unknown = await call("GET", `/fg-options?reference_group_id=${UNKNOWN_ID}&abbreviation=MGB`, { token: tokens.manage });
    const adopt = await call("GET", `/fg-options?reference_group_id=${world.referenceGroup.id}&abbreviation=MGB&adopt_group_id=${UNKNOWN_ID}`, { token: tokens.manage });

    expect([missing.status, badId.status, unknown.status, adopt.status]).toEqual([422, 422, 404, 404]);
  });
});

// ── Projection writes ────────────────────────────────────────────────────────

describe("projection writes with prodev:manage", () => {
  test("create 201, update 200, and delete 200 each write the activity log", async () => {
    const world = await createWorld();
    const manage = tokens.manage;

    const created = await expectLogged(() => call("POST", "/projections", { token: manage, body: world.body }), 201);
    const projection = ResponseProdevProjectionSchema.parse(await data(created));
    expect(projection.created_by).toBe(EMAILS.manage);
    // The saved member is sent by item id on edit; a SKU would add one more new item.
    const editBody = {
      ...world.body,
      members: projection.members!.map((member) => ({ item_id: member.item_id, reference_item_id: world.reference.id, bom: world.bom })),
    };

    const updated = await expectLogged(
      () => call("PUT", `/projections/${projection.id}`, { token: manage, body: { ...editBody, horizon: 4, version: projection.version } }),
      200,
    );
    const afterUpdate = ResponseProdevProjectionSchema.parse(await data(updated));
    expect(afterUpdate).toMatchObject({ horizon: 4, version: projection.version + 1 });

    const deleted = await expectLogged(() => call("DELETE", `/projections/${projection.id}`, { token: manage }), 200);
    expect(ResponseProdevProjectionDeleteSchema.safeParse(await data(deleted)).success).toBe(true);
    expect(await prisma.prodevProjection.count({ where: { id: projection.id } })).toBe(0);
  });

  test("AC3: a reference item that is DISCONTINUE returns 400 and writes nothing", async () => {
    const world = await createWorld();
    const discontinued = await createFgItem({ sku: itemSku("RTCDISC"), name: "PRDV RTC DISC", status: "DISCONTINUE", group_id: world.referenceGroup.id, role: "SINGLE" });
    const body = { ...world.body, members: [{ ...world.body.members[0]!, reference_item_id: discontinued.id }] };

    const res = await call("POST", "/projections", { token: tokens.manage, body });

    expect(res.status).toBe(400);
    expect(await prisma.prodevProjection.count({ where: { reference_group_id: world.referenceGroup.id } })).toBe(0);
    expect(await prisma.item.count({ where: { sku: NEW_SKU } })).toBe(0);
  });

  test("AC8, AB1: an adopted group with an ACTIVE FG item returns 400 and writes nothing", async () => {
    const world = await createWorld({ adoptedStatus: "ACTIVE" });

    const res = await call("POST", "/projections", { token: tokens.manage, body: world.adoptBody });

    expect(res.status).toBe(400);
    expect((await error(res)).code).toBe("BAD_REQUEST");
    expect(await prisma.prodevProjection.count({ where: { forecast_group_id: world.adoptedGroup.id } })).toBe(0);
  });

  test("an actor with prodev:manage and no item key creates new FG items with 201, and the log names the SKUs (S02)", async () => {
    const world = await createWorld();

    const res = await call("POST", "/projections", { token: tokens.manage, body: world.body });

    expect(res.status).toBe(201);
    const projection = ResponseProdevProjectionSchema.parse(await data(res));
    expect(projection.members?.map((member) => [member.sku, member.fg_created])).toEqual([[NEW_SKU, true]]);
    const log = await prisma.loggingActivity.findFirstOrThrow({ where: { email: EMAILS.manage, activity: "CREATE" } });
    expect(log.description).toContain(NEW_SKU);
  });

  test("S26: a control character in a new SKU never reaches the create or Trash log line", async () => {
    const world = await createWorld();
    const dirty = itemSku("CTL\tX");
    const body = { ...world.body, members: [{ ...world.body.members[0]!, sku: dirty }] };

    const created = ResponseProdevProjectionSchema.parse(await data(await call("POST", "/projections", { token: tokens.manage, body })));
    const createLog = await prisma.loggingActivity.findFirstOrThrow({ where: { email: EMAILS.manage, activity: "CREATE" }, orderBy: { id: "desc" } });
    await call("DELETE", `/projections/${created.id}`, { token: tokens.manage });
    const deleteLog = await prisma.loggingActivity.findFirstOrThrow({ where: { email: EMAILS.manage, activity: "DELETE" }, orderBy: { id: "desc" } });

    expect(createLog.description).toContain(dirty.replace("\t", ""));
    expect(createLog.description).not.toContain("\t");
    expect(deleteLog.description).toContain(`moved to Trash: ${dirty.replace("\t", "")}`);
    expect(deleteLog.description).not.toContain("\t");
  });

  test("adoption returns 201 with the adopted group id and flag", async () => {
    const world = await createWorld();

    const res = await call("POST", "/projections", { token: tokens.manage, body: world.adoptBody });

    expect(res.status).toBe(201);
    expect(ResponseProdevProjectionSchema.parse(await data(res))).toMatchObject({ group_id: world.adoptedGroup.id, group_adopted: true });
  });

  test("AC7: a SKU of an item in Trash returns 400 VALIDATION_ERROR with the row path and writes nothing", async () => {
    const world = await createWorld();
    await createFgItem({ sku: NEW_SKU, name: "PRDV TAKEN", deleted: true });

    const res = await call("POST", "/projections", { token: tokens.manage, body: world.body });

    expect(res.status).toBe(400);
    const failure = (await res.json()) as { code: string; details: Array<{ path: unknown[] }> };
    expect(failure.code).toBe("VALIDATION_ERROR");
    expect(failure.details.map((detail) => detail.path)).toEqual([["members", 0, "sku"]]);
    expect(await prisma.prodevProjection.count({ where: { reference_group_id: world.referenceGroup.id } })).toBe(0);
  });

  test("AC5, AB1: a client-sent number or item attribute returns 422 (strict) and writes nothing", async () => {
    const world = await createWorld();
    const manage = tokens.manage;

    for (const extra of [{ stock: 5 }, { open_po: 5 }, { recommendation: 5 }]) {
      expect((await call("POST", "/projections", { token: manage, body: { ...world.body, ...extra } })).status).toBe(422);
    }
    for (const extra of [
      { role: "VIAL" }, { status: "ACTIVE" }, { is_others: true }, { size: 100 }, { category: "EDP" }, { plan_purchase: true },
      { suppliers: [] }, { name: "X" }, { z_value: 2 }, { fg_created: true },
    ]) {
      const member = { ...world.body.members[0]!, ...extra };
      expect((await call("POST", "/projections", { token: manage, body: { ...world.body, members: [member] } })).status).toBe(422);
    }
    const group = { ...world.body.group, status: "ACTIVE" };
    expect((await call("POST", "/projections", { token: manage, body: { ...world.body, group } })).status).toBe(422);
    expect(await prisma.prodevProjection.count({ where: { reference_group_id: world.referenceGroup.id } })).toBe(0);
    expect(await prisma.item.count({ where: { sku: NEW_SKU } })).toBe(0);
  });

  test("AC25: a member sent with fg_slug, reference_fg_slug, or rm_slug returns 422 and writes nothing", async () => {
    const world = await createWorld();
    const manage = tokens.manage;
    const withSlugs = [
      { fg_slug: "x", reference_item_id: world.reference.id, bom: world.bom },
      { sku: NEW_SKU, reference_fg_slug: "x", bom: world.bom },
      { sku: NEW_SKU, reference_item_id: world.reference.id, bom: [{ rm_slug: "x", quantity: 1 }] },
    ];

    for (const member of withSlugs) {
      expect((await call("POST", "/projections", { token: manage, body: { ...world.body, members: [member] } })).status).toBe(422);
    }

    expect(await prisma.prodevProjection.count({ where: { reference_group_id: world.referenceGroup.id } })).toBe(0);
  });

  test("an edit and a delete move the created items to Trash, and each log names the SKUs (BR17, S02)", async () => {
    const world = await createWorld();
    const manage = tokens.manage;
    const second = itemSku("RTCNEW2");
    const body = { ...world.body, members: [...world.body.members, { ...world.body.members[0]!, sku: second }] };
    const created = ResponseProdevProjectionSchema.parse(await data(await call("POST", "/projections", { token: manage, body })));
    const keepItem = created.members!.find((member) => member.sku === NEW_SKU)!;
    const keep = { item_id: keepItem.item_id, reference_item_id: world.reference.id, bom: world.bom };

    await expectLogged(() => call("PUT", `/projections/${created.id}`, { token: manage, body: { ...body, members: [keep], version: created.version } }), 200);
    const editLog = await prisma.loggingActivity.findFirstOrThrow({ where: { email: EMAILS.manage, activity: "UPDATE" }, orderBy: { id: "desc" } });
    await expectLogged(() => call("DELETE", `/projections/${created.id}`, { token: manage }), 200);
    const deleteLog = await prisma.loggingActivity.findFirstOrThrow({ where: { email: EMAILS.manage, activity: "DELETE" }, orderBy: { id: "desc" } });

    expect(editLog.description).toContain(`moved to Trash: ${second}`);
    expect(deleteLog.description).toContain(`moved to Trash: ${NEW_SKU}`);
    expect((await prisma.item.findFirstOrThrow({ where: { sku: second } })).deleted_at).not.toBeNull();
    expect((await prisma.item.findFirstOrThrow({ where: { sku: NEW_SKU } })).deleted_at).not.toBeNull();
  });

  test("the delete response keeps the shared shape and leaks no SKU", async () => {
    const world = await createWorld();
    const created = ResponseProdevProjectionSchema.parse(await data(await call("POST", "/projections", { token: tokens.manage, body: world.body })));

    const res = await call("DELETE", `/projections/${created.id}`, { token: tokens.manage });

    expect(await data(res)).toEqual({ message: "Proyeksi berhasil dihapus" });
  });

  test("AB19: an edit that sends fg_created returns 422, and an edit that removes an adopted item returns 400; no item moves to Trash", async () => {
    const world = await createWorld();
    const manage = tokens.manage;
    const created = ResponseProdevProjectionSchema.parse(await data(await call("POST", "/projections", { token: manage, body: world.adoptBody })));
    const kept = { item_id: world.fg.id, reference_item_id: world.reference.id, bom: world.bom };

    const marked = await call("PUT", `/projections/${created.id}`, {
      token: manage, body: { ...world.adoptBody, members: [{ ...kept, fg_created: true }], version: created.version },
    });
    const removed = await call("PUT", `/projections/${created.id}`, {
      token: manage, body: { ...world.adoptBody, members: [{ sku: NEW_SKU, reference_item_id: world.reference.id, bom: kept.bom }], version: created.version },
    });

    expect(marked.status).toBe(422);
    expect(removed.status).toBe(400);
    expect((await prisma.item.findUniqueOrThrow({ where: { id: world.fg.id } })).deleted_at).toBeNull();
    expect(await prisma.item.count({ where: { sku: NEW_SKU } })).toBe(0);
  });

  test("a body with 21 members returns 422", async () => {
    const world = await createWorld();
    const members = Array.from({ length: 21 }, (_, index) => ({ ...world.body.members[0]!, sku: itemSku(`RTCMANY${index}`) }));

    const res = await call("POST", "/projections", { token: tokens.manage, body: { ...world.body, members } });

    expect(res.status).toBe(422);
  });

  test("BR4: two equal SKUs in one body return 422 and write nothing", async () => {
    const world = await createWorld();
    const members = [world.body.members[0]!, world.body.members[0]!];

    const res = await call("POST", "/projections", { token: tokens.manage, body: { ...world.body, members } });

    expect(res.status).toBe(422);
    expect(await prisma.prodevProjection.count({ where: { reference_group_id: world.referenceGroup.id } })).toBe(0);
  });

  test("AB6: a stale version returns 409 STALE_VERSION", async () => {
    const world = await createWorld();
    const created = ResponseProdevProjectionSchema.parse(await data(await call("POST", "/projections", { token: tokens.manage, body: world.body })));
    const members = created.members!.map((member) => ({ item_id: member.item_id, reference_item_id: world.reference.id, bom: world.bom }));

    const res = await call("PUT", `/projections/${created.id}`, { token: tokens.manage, body: { ...world.body, members, version: 9 } });

    expect(res.status).toBe(409);
    expect((await error(res)).code).toBe("STALE_VERSION");
  });

  test("a create body over 512 KiB returns 413, and 300 KiB passes the limit to the validator", async () => {
    const pad = (bytes: number) => JSON.stringify({ pad: "x".repeat(bytes) });

    const tooLarge = await call("POST", "/projections", { token: tokens.manage, raw: pad(513 * 1024) });
    const underLimit = await call("POST", "/projections", { token: tokens.manage, raw: pad(300 * 1024) });

    expect(tooLarge.status).toBe(413);
    expect((await error(tooLarge)).code).toBe("PAYLOAD_TOO_LARGE");
    expect(underLimit.status).toBe(422);
  });

  test("404 for an unknown Projection on update and delete", async () => {
    const world = await createWorld();

    expect((await call("PUT", `/projections/${UNKNOWN_ID}`, { token: tokens.manage, body: { ...world.body, version: 1 } })).status).toBe(404);
    expect((await call("DELETE", `/projections/${UNKNOWN_ID}`, { token: tokens.manage })).status).toBe(404);
  });
});

// ── Forecast ─────────────────────────────────────────────────────────────────

describe("forecast writes with prodev:manage", () => {
  test("run 200 without a body, adjust 200, and a stale adjust 409; each writes the activity log", async () => {
    const { projection, member } = await seed();
    const manage = tokens.manage;

    const run = await expectLogged(() => call("POST", `/projections/${projection.id}/run`, { token: manage }), 200);
    expect(ResponseProdevRunSchema.parse(await data(run)).member_count).toBe(1);

    // The seeded rows had version 1; the run replaced them and raised the version to 2.
    const adjustBody = { item_id: member.id, month: LAUNCH.month, year: LAUNCH.year, final_forecast: 55, version: 2 };
    const adjusted = await expectLogged(() => call("PATCH", `/projections/${projection.id}/forecast`, { token: manage, body: adjustBody }), 200);
    expect(ResponseProdevForecastSchema.safeParse(await data(adjusted)).success).toBe(true);

    const stale = await call("PATCH", `/projections/${projection.id}/forecast`, { token: manage, body: { ...adjustBody, version: 1 } });
    expect(stale.status).toBe(409);
    expect((await error(stale)).code).toBe("STALE_VERSION");
  });

  test("422 for an unknown model or field or an fg_slug body, and 404 for an unknown Projection", async () => {
    const { projection, member } = await seed();
    const manage = tokens.manage;

    expect((await call("POST", `/projections/${projection.id}/run`, { token: manage, body: { model_used: "BOGUS" } })).status).toBe(422);
    expect((await call("POST", `/projections/${projection.id}/run`, { token: manage, body: { horizon: 5 } })).status).toBe(422);
    expect((await call("PATCH", `/projections/${projection.id}/forecast`, {
      token: manage, body: { fg_slug: "x", month: 6, year: 2031, final_forecast: 1, version: 1 },
    })).status).toBe(422);
    expect((await call("POST", `/projections/${UNKNOWN_ID}/run`, { token: manage })).status).toBe(404);
    expect((await call("PATCH", `/projections/${UNKNOWN_ID}/forecast`, {
      token: manage, body: { item_id: member.id, month: 6, year: 2031, final_forecast: 1, version: 1 },
    })).status).toBe(404);
  });
});

// ── Corrections ──────────────────────────────────────────────────────────────

describe("corrections with prodev:manage", () => {
  test("200 with the shared shape and the activity log; AB6 a stale version returns 409 STALE_VERSION", async () => {
    const { projection, itemA } = await seed();
    const path = `/projections/${projection.id}/recommendation/corrections`;
    const row = { item_id: itemA.id, quantity: 150, version: 0 };

    const ok = await expectLogged(() => call("PUT", path, { token: tokens.manage, body: { rows: [row] } }), 200);
    expect(ResponseProdevCorrectionsSchema.parse(await data(ok)).items[0]).toMatchObject({ item_id: itemA.id, quantity: 150, version: 1 });

    const stale = await call("PUT", path, { token: tokens.manage, body: { rows: [row] } });
    expect(stale.status).toBe(409);
    expect((await error(stale)).code).toBe("STALE_VERSION");
  });

  test("404 for an unknown item or Projection", async () => {
    const { projection, itemA } = await seed();
    const body = (itemId: string) => ({ rows: [{ item_id: itemId, quantity: 1, version: 0 }] });

    expect((await call("PUT", `/projections/${projection.id}/recommendation/corrections`, { token: tokens.manage, body: body(UNKNOWN_ID) })).status).toBe(404);
    expect((await call("PUT", `/projections/${UNKNOWN_ID}/recommendation/corrections`, { token: tokens.manage, body: body(itemA.id) })).status).toBe(404);
  });

  test("a client-sent number or rm_slug returns 422, 101 rows return 422, a body over 256 KiB returns 413", async () => {
    const { projection, itemA } = await seed();
    const path = `/projections/${projection.id}/recommendation/corrections`;
    const row = { item_id: itemA.id, quantity: 1, version: 0 };

    expect((await call("PUT", path, { token: tokens.manage, body: { rows: [{ ...row, open_po: 4 }] } })).status).toBe(422);
    expect((await call("PUT", path, { token: tokens.manage, body: { rows: [{ rm_slug: "x", quantity: 1, version: 0 }] } })).status).toBe(422);
    expect((await call("PUT", path, { token: tokens.manage, body: { rows: Array.from({ length: 101 }, () => ({ ...row, item_id: randomUUID() })) } })).status).toBe(422);
    const tooLarge = await call("PUT", path, { token: tokens.manage, raw: JSON.stringify({ pad: "x".repeat(257 * 1024) }) });
    expect(tooLarge.status).toBe(413);
    expect(await prisma.prodevRecommendationCorrection.count({ where: { projection_id: projection.id } })).toBe(0);
  });
});

// ── Work Orders and finish ───────────────────────────────────────────────────

describe("work orders with prodev:manage", () => {
  const upsertBody = (itemId: string, key: string = randomUUID(), extra: Record<string, unknown> = {}) => ({
    idempotency_key: key,
    rows: [{ item_id: itemId, month: LAUNCH.month, year: LAUNCH.year, quantity: 30, expected_work_order_id: null, expected_version: null, ...extra }],
  });

  test("AB3: upsert 200, a replay returns the first result, another payload returns 409 IDEMPOTENCY_CONFLICT", async () => {
    const { projection, itemA } = await seed();
    const path = `/projections/${projection.id}/work-orders`;
    const key = randomUUID();

    const first = await expectLogged(() => call("POST", path, { token: tokens.manage, body: upsertBody(itemA.id, key) }), 200);
    const firstData = ResponseProdevWorkOrderUpsertSchema.parse(await data(first));
    const replay = await call("POST", path, { token: tokens.manage, body: upsertBody(itemA.id, key) });
    const other = await call("POST", path, { token: tokens.manage, body: upsertBody(itemA.id, key, { quantity: 31 }) });

    expect(replay.status).toBe(200);
    expect(await data(replay)).toEqual(JSON.parse(JSON.stringify(firstData)));
    expect(other.status).toBe(409);
    expect((await error(other)).code).toBe("IDEMPOTENCY_CONFLICT");
    expect(await prisma.rMWorkOrder.count({ where: { prodev_projection_id: projection.id } })).toBe(1);
  });

  test("AC14: the saved Work Order row holds item_id, PRODEV, the Projection id, and no rm_id", async () => {
    const { projection, itemA } = await seed();

    const res = await call("POST", `/projections/${projection.id}/work-orders`, { token: tokens.manage, body: upsertBody(itemA.id) });

    expect(res.status).toBe(200);
    const row = await prisma.rMWorkOrder.findFirstOrThrow({ where: { prodev_projection_id: projection.id } });
    expect(row).toMatchObject({ item_id: itemA.id, rm_id: null, source: "PRODEV", status: "DRAFT", created_by: EMAILS.manage });
  });

  test("a replay writes no second activity log row", async () => {
    const { projection, itemA } = await seed();
    const path = `/projections/${projection.id}/work-orders`;
    const key = randomUUID();
    await call("POST", path, { token: tokens.manage, body: upsertBody(itemA.id, key) });
    const afterFirst = await logRows();

    const replay = await call("POST", path, { token: tokens.manage, body: upsertBody(itemA.id, key) });

    expect(replay.status).toBe(200);
    expect(await logRows()).toBe(afterFirst);
  });

  test("a row for an item outside the Projection returns 400 and writes nothing", async () => {
    const { projection } = await seed();
    const outsider = await createRmItem("rt-out");

    const res = await call("POST", `/projections/${projection.id}/work-orders`, { token: tokens.manage, body: upsertBody(outsider.id) });

    expect(res.status).toBe(400);
    expect(await prisma.rMWorkOrder.count({ where: { prodev_projection_id: projection.id } })).toBe(0);
  });

  test("AB6: a stale expected version returns 409 STALE_VERSION", async () => {
    const { projection, itemA } = await seed();
    const path = `/projections/${projection.id}/work-orders`;
    const created = ResponseProdevWorkOrderUpsertSchema.parse(await data(await call("POST", path, { token: tokens.manage, body: upsertBody(itemA.id) })));

    const res = await call("POST", path, {
      token: tokens.manage,
      body: upsertBody(itemA.id, randomUUID(), { quantity: 5, expected_work_order_id: created.results[0]!.work_order_id, expected_version: 7 }),
    });

    expect(res.status).toBe(409);
    expect((await error(res)).code).toBe("STALE_VERSION");
  });

  test("a client-sent field or rm_slug returns 422, 101 rows return 422, a body over 256 KiB returns 413", async () => {
    const { projection, itemA } = await seed();
    const path = `/projections/${projection.id}/work-orders`;
    const manage = tokens.manage;

    expect((await call("POST", path, { token: manage, body: upsertBody(itemA.id, randomUUID(), { stock: 3 }) })).status).toBe(422);
    expect((await call("POST", path, { token: manage, body: { idempotency_key: randomUUID(), rows: [{ rm_slug: "x", month: 6, year: 2031, quantity: 1, expected_work_order_id: null, expected_version: null }] } })).status).toBe(422);
    expect((await call("POST", path, { token: manage, body: { ...upsertBody(itemA.id), idempotency_key: "not-a-uuid" } })).status).toBe(422);
    const many = Array.from({ length: 101 }, () => upsertBody(randomUUID()).rows[0]!);
    expect((await call("POST", path, { token: manage, body: { idempotency_key: randomUUID(), rows: many } })).status).toBe(422);
    expect((await call("DELETE", path, { token: manage, body: { rows: Array.from({ length: 101 }, (_, index) => ({ work_order_id: index + 1, expected_version: 1 })) } })).status).toBe(422);
    for (const method of ["POST", "DELETE"]) {
      const res = await call(method, path, { token: manage, raw: JSON.stringify({ pad: "x".repeat(257 * 1024) }) });
      expect(res.status).toBe(413);
    }
    expect(await prisma.rMWorkOrder.count({ where: { prodev_projection_id: projection.id } })).toBe(0);
  });

  test("404 for an unknown Projection or item", async () => {
    const { projection, itemA } = await seed();

    expect((await call("POST", `/projections/${UNKNOWN_ID}/work-orders`, { token: tokens.manage, body: upsertBody(itemA.id) })).status).toBe(404);
    expect((await call("POST", `/projections/${projection.id}/work-orders`, { token: tokens.manage, body: upsertBody(UNKNOWN_ID) })).status).toBe(404);
    expect((await call("DELETE", `/projections/${UNKNOWN_ID}/work-orders`, { token: tokens.manage, body: { rows: [{ work_order_id: 1, expected_version: 1 }] } })).status).toBe(404);
  });

  test("discard 200 with the activity log, an APPROVED row returns 409", async () => {
    const { projection, itemA, itemB } = await seed();
    const path = `/projections/${projection.id}/work-orders`;
    const draft = await createProdevWorkOrder({ itemId: itemA.id, projectionId: projection.id, quantity: 5 });
    const approved = await createProdevWorkOrder({ itemId: itemB.id, projectionId: projection.id, quantity: 5, status: "APPROVED" });

    const conflict = await call("DELETE", path, { token: tokens.manage, body: { rows: [{ work_order_id: approved.id, expected_version: 1 }] } });
    expect(conflict.status).toBe(409);
    expect((await error(conflict)).code).toBe("CONFLICT");

    const ok = await expectLogged(
      () => call("DELETE", path, { token: tokens.manage, body: { rows: [{ work_order_id: draft.id, expected_version: 1 }] } }),
      200,
    );
    expect(ResponseProdevWorkOrderDiscardSchema.parse(await data(ok))).toEqual({ discarded_count: 1, work_order_ids: [draft.id] });
    expect(await prisma.rMWorkOrderChange.count({ where: { work_order_id: draft.id, type: "RESET" } })).toBe(1);
  });
});

describe("finish with prodev:finish", () => {
  test("AC21: 200 with the shared shape and the activity log, member items ACTIVE, a second call returns 409, and a write on the FINISHED Projection returns 409", async () => {
    const { projection, itemA, member } = await seed();
    const path = `/projections/${projection.id}/finish`;

    const ok = await expectLogged(() => call("POST", path, { token: tokens.finish }), 200);
    expect(ResponseProdevFinishSchema.parse(await data(ok))).toMatchObject({ id: projection.id, status: "FINISHED", finished_by: EMAILS.finish });
    expect((await prisma.item.findUniqueOrThrow({ where: { id: member.id } })).status).toBe("ACTIVE");

    expect((await call("POST", path, { token: tokens.finish })).status).toBe(409);
    expect((await call("POST", `/projections/${projection.id}/run`, { token: tokens.manage })).status).toBe(409);
    expect((await call("DELETE", `/projections/${projection.id}`, { token: tokens.manage })).status).toBe(409);
    expect((await call("PUT", `/projections/${projection.id}/recommendation/corrections`, {
      token: tokens.manage, body: { rows: [{ item_id: itemA.id, quantity: 1, version: 0 }] },
    })).status).toBe(409);
  });

  test("AC21: a DRAFT Prodev Work Order returns 409, and an unknown Projection returns 404", async () => {
    const { projection, itemA } = await seed();
    await createProdevWorkOrder({ itemId: itemA.id, projectionId: projection.id, quantity: 5 });

    expect((await call("POST", `/projections/${projection.id}/finish`, { token: tokens.finish })).status).toBe(409);
    expect((await call("POST", `/projections/${UNKNOWN_ID}/finish`, { token: tokens.finish })).status).toBe(404);
  });
});

// ── Old Projections (BR1, AC28) ──────────────────────────────────────────────

describe("AC28: an old Projection (members with fg_id only)", () => {
  test("returns 404 on every Projection route, never shows in the list, and writes nothing", async () => {
    const old = await seedOldProjection();
    const { itemA } = await seed();
    const path = (suffix: string) => `/projections/${old.id}${suffix}`;
    const { manage, read, finish } = tokens;
    const cases: Array<[string, string, string, unknown?]> = [
      ["GET", path(""), read],
      ["GET", path("/sales"), read],
      ["GET", path("/bom"), read],
      ["GET", path("/forecast"), read],
      ["GET", path("/recommendation"), read],
      ["GET", path("/sign-off?month=6&year=2031"), read],
      ["POST", path("/run"), manage, {}],
      ["PATCH", path("/forecast"), manage, { item_id: itemA.id, month: 6, year: 2031, final_forecast: 1, version: 1 }],
      ["PUT", path("/recommendation/corrections"), manage, { rows: [{ item_id: itemA.id, quantity: 1, version: 0 }] }],
      ["POST", path("/work-orders"), manage, { idempotency_key: randomUUID(), rows: [{ item_id: itemA.id, month: 6, year: 2031, quantity: 1, expected_work_order_id: null, expected_version: null }] }],
      ["DELETE", path("/work-orders"), manage, { rows: [{ work_order_id: 1, expected_version: 1 }] }],
      ["POST", path("/finish"), finish],
    ];

    for (const [method, url, key, body] of cases) {
      const res = await call(method, url, { token: key, ...(body === undefined ? {} : { body }) });
      expect([method, url, res.status]).toEqual([method, url, 404]);
    }
    const list = ResponseProdevProjectionListSchema.parse(await data(await call("GET", "/projections?take=500", { token: read })));
    expect(list.items.map((item) => item.id)).not.toContain(old.id);
    expect((await prisma.prodevProjection.findUniqueOrThrow({ where: { id: old.id } })).status).toBe("OPEN");
    expect(await prisma.rMWorkOrder.count({ where: { prodev_projection_id: old.id } })).toBe(0);
  });

  test("returns 404 on edit and delete", async () => {
    const old = await seedOldProjection();
    const world = await createWorld();

    expect((await call("PUT", `/projections/${old.id}`, { token: tokens.manage, body: { ...world.body, version: 1 } })).status).toBe(404);
    expect((await call("DELETE", `/projections/${old.id}`, { token: tokens.manage })).status).toBe(404);
    expect(await prisma.prodevProjection.count({ where: { id: old.id } })).toBe(1);
  });
});
