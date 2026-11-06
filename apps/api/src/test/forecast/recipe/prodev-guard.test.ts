import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as recipeService from "../../../modules/application/forecast/recipe/recipe.service.js";
import { applyRecipeImportChunk } from "../../../modules/application/forecast/recipe/import/bulk/bulk.upsert.js";
import type { RecipeImportSnapshotGroupDTO } from "../../../modules/application/forecast/recipe/import/import.schema.js";
import { ACTOR, cleanupProdev, createFg, createGroup, createRm, fgCode, PRDV } from "../../prodev/prodev.fixtures.js";
import { seedProjection } from "../../prodev/prodev.seed.js";
import * as importService from "../../../modules/application/forecast/recipe/import/import.service.js";
import { cleanupImportFixtures, makeRecipeCsv, trackImportId } from "./import/fixtures.shared.js";

const KEY = "T13";
const OPEN_FG_MESSAGE = "FG dipakai Proyeksi Prodev yang masih OPEN";

beforeEach(cleanupProdev);
afterEach(async () => {
  await cleanupImportFixtures();
  await cleanupProdev();
});

async function seedOpenMember(suffix: string) {
  const rm = await createRm(`${KEY}-${suffix}-bom`, { barcode: `PRDV-${KEY}-${suffix}-B` });
  const other = await createRm(`${KEY}-${suffix}-new`, { barcode: `PRDV-${KEY}-${suffix}-N` });
  const { projection, members } = await seedProjection(`${KEY} ${suffix}`, [{ key: `${KEY}${suffix}`, bom: [{ rm, quantity: 2 }] }]);
  const member = members[0]!;
  return { rm, other, projection, member };
}

const recipeItems = async (fgId: string) =>
  (await prisma.fGRecipeItem.findMany({ where: { fg_id: fgId }, orderBy: { id: "asc" } })).map((item) => ({ rm_id: item.rm_id, quantity: Number(item.quantity) }));

describe("recipe write guard for an OPEN Prodev member (BR12, BR15, AC19, AB14)", () => {
  test("refuses a PUT of an OPEN member with 409 and keeps the BOM", async () => {
    const { rm, other, member } = await seedOpenMember("PUT");

    await expect(recipeService.upsert(member.slug, { description: "x", items: [{ rm_slug: other.slug, quantity: 5 }] }, ACTOR))
      .rejects.toMatchObject({ statusCode: 409, message: OPEN_FG_MESSAGE });

    expect(await recipeItems(member.id)).toEqual([{ rm_id: rm.id, quantity: 2 }]);
  });

  test("refuses a DELETE of an OPEN member with 409 and keeps the Recipe", async () => {
    const { rm, member } = await seedOpenMember("DEL");

    await expect(recipeService.destroy(member.slug)).rejects.toMatchObject({ statusCode: 409, message: OPEN_FG_MESSAGE });

    expect(await recipeItems(member.id)).toEqual([{ rm_id: rm.id, quantity: 2 }]);
  });

  test("allows a PUT and a DELETE once the Projection is FINISHED", async () => {
    const { other, projection, member } = await seedOpenMember("FIN");
    await prisma.prodevProjection.update({ where: { id: projection.id }, data: { status: "FINISHED" } });

    await recipeService.upsert(member.slug, { description: "x", items: [{ rm_slug: other.slug, quantity: 5 }] }, ACTOR);
    expect(await recipeItems(member.id)).toEqual([{ rm_id: other.id, quantity: 5 }]);
    await recipeService.destroy(member.slug);

    expect(await recipeItems(member.id)).toEqual([]);
  });

  test("leaves an FG outside Prodev unchanged by the guard", async () => {
    const rm = await createRm(`${KEY}-free`, { barcode: `PRDV-${KEY}-F` });
    const fg = await createFg({ code: fgCode(`${KEY}FREE`), name: `${PRDV} free`, status: "ACTIVE" });

    await recipeService.upsert(fg.slug, { description: null, items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);
    await recipeService.destroy(fg.slug);

    expect(await recipeItems(fg.id)).toEqual([]);
  });

  test("locks the FG row before it reads the membership (a member created while the PUT waits)", async () => {
    const rm = await createRm(`${KEY}-lock`, { barcode: `PRDV-${KEY}-L` });
    const fg = await createFg({ code: fgCode(`${KEY}LOCK`), name: `${PRDV} lock`, status: "NEW_LAUNCHING" });
    const reference = await createFg({ code: fgCode(`${KEY}LOCKREF`), name: `${PRDV} lock ref`, status: "ACTIVE" });
    const projectedGroup = await createGroup(`${PRDV} ${KEY} lock projected`);
    const referenceGroup = await createGroup(`${PRDV} ${KEY} lock reference`);
    let release!: () => void;
    let ready!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    const locked = new Promise<void>((resolve) => { ready = resolve; });
    // The holder plays a Prodev create: it holds the FG row, then commits the membership.
    const holder = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM finish_goods WHERE id = ${fg.id} FOR UPDATE`;
      ready();
      await released;
      await tx.prodevProjection.create({
        data: {
          forecast_group_id: projectedGroup.id,
          reference_group_id: referenceGroup.id,
          launch_month: 6,
          launch_year: 2031,
          horizon: 3,
          created_by: ACTOR,
          members: { create: [{ fg_id: fg.id, reference_fg_id: reference.id }] },
        },
      });
    }, { timeout: 15_000 });
    await locked;

    const write = recipeService.upsert(fg.slug, { description: null, items: [{ rm_slug: rm.slug, quantity: 1 }] }, ACTOR);
    const outcome = write.then(() => "saved" as const, (error: { statusCode?: number }) => error.statusCode ?? 0);
    let waiterSeen = false;
    const deadline = Date.now() + 10_000;
    while (!waiterSeen && Date.now() < deadline) {
      const [state] = await prisma.$queryRaw<Array<{ count: number }>>`
        SELECT COUNT(*)::int AS count FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%finish_goods%' AND query ILIKE '%FOR UPDATE%'`;
      waiterSeen = (state?.count ?? 0) >= 1;
      if (!waiterSeen) await Bun.sleep(25);
    }
    release();
    await holder;

    // The write must wait on the held row lock first, or the race is not proven.
    expect(waiterSeen).toBe(true);
    expect(await outcome).toBe(409);
    expect(await recipeItems(fg.id)).toEqual([]);
  });
});

describe("recipe import guard for an OPEN Prodev member (AC19, AB14)", () => {
  const groupFor = (fg: { id: string; code: string }, rm: { id: string; barcode: string | null }, row: number): RecipeImportSnapshotGroupDTO => ({
    fg_code: fg.code,
    fg_id: fg.id,
    description: "import",
    row_numbers: [row],
    items: [{ rm_id: rm.id, rm_barcode: rm.barcode ?? "", quantity: 7, use_size_calc: false, row_number: row }],
    errors: [],
  });

  test("skips the member row with a reason, saves the other row, and keeps the member BOM", async () => {
    const { rm, other, member } = await seedOpenMember("IMP");
    const freeRm = await createRm(`${KEY}-imp-free`, { barcode: `PRDV-${KEY}-IF` });
    const free = await createFg({ code: fgCode(`${KEY}IMPFREE`), name: `${PRDV} imp free`, status: "ACTIVE" });
    const importId = crypto.randomUUID();

    const results = await applyRecipeImportChunk(importId, [groupFor(member, other, 2), groupFor(free, freeRm, 3)], "replace", ACTOR);

    const skipped = results.find((group) => group.fg_code === member.code);
    expect(skipped?.outcome).toBe("skipped");
    expect(skipped?.reasons).toEqual([{ row_number: 2, message: OPEN_FG_MESSAGE }]);
    expect(results.find((group) => group.fg_code === free.code)?.outcome).toBe("created");
    expect(await recipeItems(member.id)).toEqual([{ rm_id: rm.id, quantity: 2 }]);
    expect(await recipeItems(free.id)).toEqual([{ rm_id: freeRm.id, quantity: 7 }]);
  });

  test("marks an OPEN member row as an error in the preview with the same reason as execute (SEC-05)", async () => {
    const { other, member } = await seedOpenMember("PRV");
    const freeRm = await createRm(`${KEY}-prv-free`, { barcode: `PRDV-${KEY}-PF` });
    const free = await createFg({ code: fgCode(`${KEY}PRVFREE`), name: `${PRDV} prv free`, status: "ACTIVE" });

    const preview = await importService.preview(
      makeRecipeCsv([
        [member.code, "", other.barcode ?? "", "7", "FALSE"],
        [free.code, "", freeRm.barcode ?? "", "7", "FALSE"],
      ]),
      ACTOR,
    );
    trackImportId(preview.import_id);

    expect(preview.rows.find((row) => row.fg_code === member.code)?.errors).toEqual([{ row_number: 2, message: OPEN_FG_MESSAGE }]);
    expect(preview.rows.find((row) => row.fg_code === free.code)?.errors).toEqual([]);
    expect(preview.valid_fg).toBe(1);
    expect(preview.invalid_fg).toBe(1);
  });
});
