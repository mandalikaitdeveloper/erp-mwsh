import { afterEach, beforeEach, describe, expect, test, vi } from "bun:test";
import { FG_BULK_STATUS_BLOCKED } from "@erp/shared/inventory/fg/fg.schema";
import prisma from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import * as projectionService from "../../../modules/application/prodev/projection/projection.service.js";
import { bulkUpsertFG, type BulkFGRow } from "../../../modules/application/inventory/fg/import/bulk/bulk.upsert.js";
import { processFGImportJob } from "../../../modules/application/inventory/fg/import/queue/import.worker.js";
import type { FGImportPreviewRow } from "../../../modules/application/inventory/fg/import/import.schema.js";
import { ImportCacheService } from "../../../lib/utils/import.cache.js";
import { ACTOR, cleanupProdev, createFg, createGroup, createRm, fgCode, PRDV } from "../../prodev/prodev.fixtures.js";
import { seedProjection } from "../../prodev/prodev.seed.js";

const KEY = "T14";
const OPEN_FG_MESSAGE = "FG dipakai Proyeksi Prodev yang masih OPEN";
const IMPORT_ID = "14141414-2222-4333-8444-555555555555";

beforeEach(cleanupProdev);
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanupProdev();
});

async function seedOpenMember(suffix: string) {
  const rm = await createRm(`${KEY}-${suffix}`, { barcode: `PRDV-${KEY}-${suffix}` });
  const { projection, members } = await seedProjection(`${KEY} ${suffix}`, [{ key: `${KEY}${suffix}`, bom: [{ rm, quantity: 1 }] }]);
  const member = members[0]!;
  const param = await prisma.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: member.id } });
  const group = await prisma.forecastGroup.findUniqueOrThrow({ where: { id: param.forecast_group_id ?? "" } });
  return { projection, member, param, group };
}

const stored = (id: string) => prisma.finishGood.findUniqueOrThrow({ where: { id }, include: { forecast_param: true } });

describe("FG write guard for an OPEN Prodev member (BR12, AC7, AB3)", () => {
  test("refuses a status change with 409 and keeps the status", async () => {
    const { member } = await seedOpenMember("STA");

    await expect(fgService.changeStatus(member.slug, "ACTIVE", ACTOR)).rejects.toMatchObject({ statusCode: 409, message: OPEN_FG_MESSAGE });

    expect((await stored(member.id)).status).toBe("NEW_LAUNCHING");
  });

  test("accepts a status write that keeps the same status", async () => {
    const { member } = await seedOpenMember("SAME");

    const response = await fgService.changeStatus(member.slug, "NEW_LAUNCHING", ACTOR);

    expect(response.status).toBe("NEW_LAUNCHING");
  });

  test("reports both protected and unavailable selections and leaves the entire batch unchanged", async () => {
    const { member } = await seedOpenMember("BULK");
    const free = await createFg({ code: fgCode(`${KEY}BULKFREE`), name: `${PRDV} free`, status: "FAVOURITE" });
    const missing = "bulk-prodev-missing";

    await expect(fgService.changeBulkStatus({ slugs: [member.slug, free.slug, missing], status: "ACTIVE" }, ACTOR))
      .rejects.toMatchObject({
        statusCode: 409,
        code: FG_BULK_STATUS_BLOCKED,
        details: { blocked: [
          { slug: member.slug, code: member.code, reason: "PRODEV_OPEN_MEMBER" },
          { slug: missing, code: null, reason: "UNAVAILABLE" },
        ] },
      });

    expect((await stored(member.id)).status).toBe("NEW_LAUNCHING");
    expect((await stored(free.id)).status).toBe("FAVOURITE");
  });

  test("allows an unchanged protected selection in a bulk status assignment", async () => {
    const { member } = await seedOpenMember("BULKSAME");
    const free = await createFg({ code: fgCode(`${KEY}BULKSAMEFREE`), name: `${PRDV} free`, status: "ACTIVE" });
    const before = await stored(member.id);

    const result = await fgService.changeBulkStatus({ slugs: [member.slug, free.slug], status: "NEW_LAUNCHING" }, ACTOR);

    expect(result).toEqual({ changed_count: 1, firstChangedSlug: free.slug });
    expect(await stored(member.id)).toEqual(before);
    expect((await stored(free.id)).status).toBe("NEW_LAUNCHING");
  });

  test("refuses an edit that changes the status or the Others flag, but allows a name edit", async () => {
    const { member } = await seedOpenMember("EDIT");

    await expect(fgService.update(member.slug, { status: "ACTIVE" }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
    await expect(fgService.update(member.slug, { is_others: true }, ACTOR)).rejects.toMatchObject({ statusCode: 409 });
    await fgService.update(member.slug, { name: `${PRDV} renamed` }, ACTOR);

    const row = await stored(member.id);
    expect([row.status, row.is_others, row.name]).toEqual(["NEW_LAUNCHING", false, `${PRDV} renamed`]);
  });

  test("refuses to remove the member from its group and to change its role", async () => {
    const { member, param, group } = await seedOpenMember("GRP");
    const otherRole = param.forecast_role === "SINGLE" ? "MAIN_BOTTLE" : "SINGLE";

    await expect(fgService.update(member.slug, { forecast_group_change: { current: { id: group.id, version: group.version }, next: null } }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409, message: OPEN_FG_MESSAGE });
    await expect(fgService.update(member.slug, {
      forecast_group_change: { current: { id: group.id, version: group.version }, next: { id: group.id, version: group.version, role: otherRole } },
    }, ACTOR)).rejects.toMatchObject({ statusCode: 409, message: OPEN_FG_MESSAGE });

    const row = await stored(member.id);
    expect([row.forecast_param?.forecast_group_id, row.forecast_param?.forecast_role]).toEqual([group.id, param.forecast_role]);
    expect((await prisma.forecastGroup.findUniqueOrThrow({ where: { id: group.id } })).version).toBe(group.version);
  });

  test("refuses Others for a selection that holds a member and changes no other FG", async () => {
    const { member } = await seedOpenMember("OTH");
    const free = await createFg({ code: fgCode(`${KEY}OTHFREE`), name: `${PRDV} free`, status: "ACTIVE" });

    await expect(fgService.setForecastEligibility([free.slug, member.slug], true, ACTOR)).rejects.toMatchObject({ statusCode: 409 });

    expect((await stored(free.id)).is_others).toBe(false);
    expect((await stored(member.id)).is_others).toBe(false);
  });

  test("refuses a delete and keeps the FG", async () => {
    const { member } = await seedOpenMember("DEL");

    await expect(fgService.softDelete(member.slug, ACTOR)).rejects.toMatchObject({ statusCode: 409, message: OPEN_FG_MESSAGE });

    expect((await stored(member.id)).deleted_at).toBeNull();
  });

  test("allows every write once the Projection is FINISHED", async () => {
    const { projection, member } = await seedOpenMember("FIN");
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });

    await fgService.changeStatus(member.slug, "ACTIVE", ACTOR);
    await fgService.setForecastEligibility([member.slug], true, ACTOR);
    await fgService.softDelete(member.slug, ACTOR);

    const row = await stored(member.id);
    expect([row.status, row.is_others, row.deleted_at === null]).toEqual(["ACTIVE", true, false]);
  });

  test("leaves an FG outside Prodev unchanged by the guard", async () => {
    const free = await createFg({ code: fgCode(`${KEY}FREE`), name: `${PRDV} free`, status: "ACTIVE" });

    await fgService.changeStatus(free.slug, "DISCONTINUE", ACTOR);
    await fgService.setForecastEligibility([free.slug], true, ACTOR);
    await fgService.softDelete(free.slug, ACTOR);

    expect((await stored(free.id)).deleted_at).not.toBeNull();
  });
});

describe("FG import guard for an OPEN Prodev member (BR12, N11)", () => {
  const bulkRow = (code: string, slug: string | null, isOthers: boolean | undefined): BulkFGRow => ({
    slug, code, name: `${PRDV} import ${code}`, gender: "UNISEX", category_id: null, size_id: 1, unit_id: null,
    safety_percentage: 0, distribution_percentage: 0, is_others: isOthers, z_value: null, lead_time: null, updated_by: ACTOR,
  });

  test("bulkUpsertFG returns the member row as skipped, with the reason, and saves the other rows", async () => {
    const { member } = await seedOpenMember("BLK");
    const size = await prisma.finishGoodSize.upsert({ where: { size: 7414 }, create: { size: 7414 }, update: {} });
    const free = await createFg({ code: fgCode(`${KEY}BLKFREE`), name: `${PRDV} free`, status: "ACTIVE" });
    const rows = [
      { ...bulkRow(member.code, member.slug, true), size_id: size.id },
      { ...bulkRow(free.code, null, true), size_id: size.id },
    ];

    const result = await prisma.$transaction((tx) => bulkUpsertFG(tx, rows, "update"));

    expect(result.skipped).toEqual([{ code: member.code, reason: OPEN_FG_MESSAGE }]);
    expect(result.saved.map((row) => row.code)).toEqual([free.code]);
    expect((await stored(member.id)).is_others).toBe(false);
    expect((await stored(free.id)).is_others).toBe(true);
    await prisma.finishGoodSize.deleteMany({ where: { size: 7414 } });
  });

  test("the job skips the member row, saves the valid rows, reports the reason, and succeeds", async () => {
    const { member } = await seedOpenMember("JOB");
    const free = await createFg({ code: fgCode(`${KEY}JOBFREE`), name: `${PRDV} free`, status: "ACTIVE" });
    const previewRow = (code: string): FGImportPreviewRow => ({
      slug: null, code, name: `${PRDV} job ${code}`, gender: "UNISEX", size: 7415, category: null, uom: "PCS",
      distribution_percentage: 0, safety_percentage: 0, is_others: true, z_value: null, lead_time: null, errors: [], warnings: [],
    } as FGImportPreviewRow);
    const rows = [previewRow(member.code), previewRow(free.code), previewRow(fgCode(`${KEY}JOBNEW`))];
    vi.spyOn(ImportCacheService, "get").mockResolvedValueOnce({ rows, total: rows.length, valid: rows.length, invalid: 0 });
    vi.spyOn(ImportCacheService, "extendTTL").mockResolvedValueOnce();
    vi.spyOn(ImportCacheService, "remove").mockResolvedValueOnce();
    const job = { data: { import_id: IMPORT_ID, mode: "update", actorEmail: "owner@test.local" }, updateProgress: vi.fn() };

    const result = await processFGImportJob(job as never);

    expect(result.created).toBe(1);
    expect(result.updated).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.warnings).toContain(`FG ${member.code}: ${OPEN_FG_MESSAGE}`);
    expect((await stored(member.id)).is_others).toBe(false);
    expect((await stored(free.id)).is_others).toBe(true);
    await prisma.finishGoodSize.deleteMany({ where: { size: 7415 } });
  });
});

describe("FG guard races (BR19, AB12, N2)", () => {
  test.each(["single", "bulk"] as const)("a Prodev create racing a %s status change never leaves an ACTIVE member", async (mode) => {
    for (let round = 0; round < 4; round++) {
      const rm = await createRm(`${KEY}-race-${round}`);
      const referenceGroup = await createGroup(`${PRDV} ${KEY} race ref ${round}`);
      const reference = await createFg({ code: fgCode(`${KEY}RACE${round}REF`), name: `${PRDV} ref`, status: "ACTIVE", group_id: referenceGroup.id, role: "SINGLE" });
      const adoptedGroup = await createGroup(`${PRDV} ${KEY} race ${round}`);
      const candidate = await createFg({ code: fgCode(`${KEY}RACE${round}`), name: `${PRDV} candidate`, group_id: adoptedGroup.id, role: "SINGLE" });

      const [created, changed] = await Promise.allSettled([
        projectionService.create({
          group: { mode: "ADOPT", group_id: adoptedGroup.id, gender: "UNISEX" },
          reference_group_id: referenceGroup.id,
          launch_month: 6,
          launch_year: 2031,
          horizon: 3,
          members: [{ fg_slug: candidate.slug, reference_fg_slug: reference.slug, bom: [{ rm_slug: rm.slug, quantity: 1, use_size_calc: false }] }],
        }, ACTOR),
        mode === "bulk"
          ? fgService.changeBulkStatus({ slugs: [candidate.slug], status: "ACTIVE" }, ACTOR)
          : fgService.changeStatus(candidate.slug, "ACTIVE", ACTOR),
      ]);

      expect([created.status, changed.status].filter((status) => status === "fulfilled")).toHaveLength(1);
      const reason = (created.status === "rejected" ? created.reason : changed.status === "rejected" ? changed.reason : null) as { statusCode: number };
      expect(reason.statusCode).toBe(created.status === "rejected" ? 400 : 409);
      const openMembers = await prisma.prodevProjectionMember.count({ where: { fg_id: candidate.id, projection: { status: "OPEN" } } });
      expect((await stored(candidate.id)).status === "ACTIVE" && openMembers > 0).toBe(false);
    }
  });

  test("a grouping edit and a PERCENTAGE FG run on one group finish without a deadlock (N2)", async () => {
    const source = await createGroup(`${PRDV} ${KEY} N2 source`);
    const target = await createGroup(`${PRDV} ${KEY} N2 target`);
    const fg = await createFg({ code: fgCode(`${KEY}N2`), name: `${PRDV} n2`, status: "ACTIVE", group_id: source.id, role: "SINGLE" });
    let release!: () => void;
    let groupLocked!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    const held = new Promise<void>((resolve) => { groupLocked = resolve; });
    // The holder takes the locks in the FG run order (forecast.run.shared.ts:760-780): groups, then the FG row.
    const run = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM forecast_groups WHERE id = ${source.id} FOR UPDATE`;
      groupLocked();
      await released;
      await tx.$queryRaw`SELECT id FROM finish_goods WHERE id = ${fg.id} FOR UPDATE`;
    }, { timeout: 20_000 });
    await held;

    const edit = fgService.update(fg.slug, {
      forecast_group_change: { current: { id: source.id, version: source.version }, next: { id: target.id, version: target.version, role: "SINGLE" } },
    }, ACTOR);
    const settled = edit.then(() => "saved" as const, (error: Error) => error.message);
    let waiterSeen = false;
    const deadline = Date.now() + 10_000;
    while (!waiterSeen && Date.now() < deadline) {
      const [state] = await prisma.$queryRaw<Array<{ count: number }>>`
        SELECT COUNT(*)::int AS count FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%forecast_groups%'`;
      waiterSeen = (state?.count ?? 0) >= 1;
      if (!waiterSeen) await Bun.sleep(25);
    }
    release();

    await run;
    // The edit must wait on the held group lock first, or the race is not proven.
    expect(waiterSeen).toBe(true);
    expect(await settled).toBe("saved");
    expect((await stored(fg.id)).forecast_param?.forecast_group_id).toBe(target.id);
  });
});
