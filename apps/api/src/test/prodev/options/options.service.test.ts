import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as optionsService from "../../../modules/application/prodev/options/options.service.js";
import {
  ResponseListProdevFgOptionSchema,
  ResponseListProdevReferenceGroupSchema,
  ResponseListProdevReferenceMemberSchema,
  ResponseListProdevRmOptionSchema,
  ResponseProdevReferenceBomSchema,
} from "../../../modules/application/prodev/options/options.schema.js";
import {
  ACTOR, PRDV, addIssuance, cleanupProdev, createChannel, createFg, createGroup, createRm, currentPeriod, fgCode, pinSalesHistoryMonths,
  setRecipe, shiftPeriod,
} from "../prodev.fixtures.js";

let restoreSetting: () => Promise<void>;
beforeAll(async () => {
  restoreSetting = await pinSalesHistoryMonths(3);
});
afterAll(async () => {
  await cleanupProdev();
  await restoreSetting();
});
beforeEach(cleanupProdev);
afterEach(cleanupProdev);

const page = { page: 1, take: 20 };

describe("listReferenceGroups", () => {
  test("lists only groups that have ACTIVE or FAVOURITE members and counts those members", async () => {
    const mixed = await createGroup("PRDV Mixed");
    await createFg({ code: fgCode("A1"), name: "PRDV Mixed A", status: "ACTIVE", group_id: mixed.id, role: "MAIN_BOTTLE" });
    await createFg({ code: fgCode("A2"), name: "PRDV Mixed B", status: "FAVOURITE", group_id: mixed.id, role: "VIAL" });
    await createFg({ code: fgCode("A3"), name: "PRDV Mixed C", status: "DISCONTINUE", group_id: mixed.id, role: "SINGLE" });
    await createFg({ code: fgCode("A4"), name: "PRDV Mixed D", status: "ACTIVE", deleted: true, group_id: mixed.id, role: "SINGLE" });
    const onlyNew = await createGroup("PRDV Only New");
    await createFg({ code: fgCode("B1"), name: "PRDV New A", status: "NEW_LAUNCHING", group_id: onlyNew.id, role: "SINGLE" });
    await createGroup("PRDV Empty");

    const result = await optionsService.listReferenceGroups({ ...page, search: "PRDV" });

    expect(ResponseListProdevReferenceGroupSchema.safeParse(result).success).toBe(true);
    expect(result.items).toEqual([{ id: mixed.id, name: "PRDV Mixed", member_count: 2 }]);
    expect(result.total).toBe(1);
  });

  test("filters by name and pages with a stable order", async () => {
    for (const name of ["PRDV Alpha", "PRDV Beta", "PRDV Gamma"]) {
      const group = await createGroup(name);
      await createFg({ code: fgCode(name.slice(-5)), name, status: "ACTIVE", group_id: group.id, role: "SINGLE" });
    }

    const first = await optionsService.listReferenceGroups({ page: 1, take: 2, search: "PRDV" });
    const second = await optionsService.listReferenceGroups({ page: 2, take: 2, search: "PRDV" });
    const searched = await optionsService.listReferenceGroups({ ...page, search: "prdv bet" });

    expect(first.items.map((item) => item.name)).toEqual(["PRDV Alpha", "PRDV Beta"]);
    expect(second.items.map((item) => item.name)).toEqual(["PRDV Gamma"]);
    expect(first.total).toBe(3);
    expect(searched.items.map((item) => item.name)).toEqual(["PRDV Beta"]);
  });
});

describe("listReferenceMembers", () => {
  test("returns ACTIVE and FAVOURITE members with role and the sales of the last closed months", async () => {
    const group = await createGroup("PRDV Serenity");
    const main = await createFg({ code: fgCode("S1"), name: "PRDV Serenity 100", status: "ACTIVE", group_id: group.id, role: "MAIN_BOTTLE" });
    const vial = await createFg({ code: fgCode("S2"), name: "PRDV Serenity 2", status: "FAVOURITE", group_id: group.id, role: "VIAL" });
    await createFg({ code: fgCode("S3"), name: "PRDV Serenity Old", status: "DISCONTINUE", group_id: group.id, role: "SINGLE" });
    const channelA = await createChannel();
    const channelB = await prisma.issuanceChannel.create({ data: { code: "PRDV-CH-B", name: "Prodev B", created_by: ACTOR } });
    const now = currentPeriod();
    // Closed months are the 3 months before the current one. The current month is not closed.
    await addIssuance(main.id, channelA.id, shiftPeriod(now, -1), 10);
    await addIssuance(main.id, channelB.id, shiftPeriod(now, -1), 5);
    await addIssuance(main.id, channelA.id, shiftPeriod(now, -3), 7);
    await addIssuance(main.id, channelA.id, shiftPeriod(now, -4), 99);
    await addIssuance(main.id, channelA.id, now, 99);

    const result = await optionsService.listReferenceMembers(group.id, page);

    expect(ResponseListProdevReferenceMemberSchema.safeParse(result).success).toBe(true);
    expect(result.items.map((item) => item.fg_code)).toEqual([main.code, vial.code]);
    const mainRow = result.items[0]!;
    expect(mainRow.role).toBe("MAIN_BOTTLE");
    expect(mainRow.status).toBe("ACTIVE");
    expect(mainRow.sales).toEqual([
      { ...shiftPeriod(now, -3), qty: 7 },
      { ...shiftPeriod(now, -2), qty: 0 },
      { ...shiftPeriod(now, -1), qty: 15 },
    ]);
    expect(result.items[1]!.status).toBe("FAVOURITE");
    expect(result.items[1]!.sales.map((month) => month.qty)).toEqual([0, 0, 0]);
    expect(result.total).toBe(2);
  });

  test("pages the members", async () => {
    const group = await createGroup("PRDV Paged Members");
    for (const suffix of ["P1", "P2", "P3"]) {
      await createFg({ code: fgCode(suffix), name: `PRDV Paged ${suffix}`, status: "ACTIVE", group_id: group.id, role: "SINGLE" });
    }

    const second = await optionsService.listReferenceMembers(group.id, { page: 2, take: 2 });

    expect(second.items.map((item) => item.fg_code)).toEqual([fgCode("P3")]);
    expect(second.total).toBe(3);
  });

  test("returns 404 for an unknown group", async () => {
    await expect(optionsService.listReferenceMembers("00000000-0000-4000-8000-000000000000", page))
      .rejects.toMatchObject({ statusCode: 404 });
  });
});

describe("listFgOptions", () => {
  test("lists NEW_LAUNCHING FG without a Projection and leaves out other states", async () => {
    const free = await createFg({ code: fgCode("F1"), name: "PRDV Free", size: 100 });
    await createFg({ code: fgCode("F2"), name: "PRDV Active", status: "ACTIVE" });
    await createFg({ code: fgCode("F3"), name: "PRDV Deleted", deleted: true });
    await createFg({ code: fgCode("F4"), name: "PRDV Others", is_others: true });
    const taken = await createFg({ code: fgCode("F5"), name: "PRDV Taken" });
    const projected = await createGroup("PRDV Projected");
    const reference = await createGroup("PRDV Ref For Taken");
    const refFg = await createFg({ code: fgCode("F6"), name: "PRDV Ref FG", status: "ACTIVE", group_id: reference.id, role: "SINGLE" });
    const projection = await prisma.prodevProjection.create({
      data: { forecast_group_id: projected.id, reference_group_id: reference.id, launch_month: 1, launch_year: 2030, horizon: 3, created_by: ACTOR },
    });
    await prisma.prodevProjectionMember.create({ data: { projection_id: projection.id, fg_id: taken.id, reference_fg_id: refFg.id } });

    const result = await optionsService.listFgOptions({ ...page, search: "PRDV" });

    expect(ResponseListProdevFgOptionSchema.safeParse(result).success).toBe(true);
    expect(result.items.map((item) => item.fg_code)).toEqual([free.code]);
    expect(result.rows).toBeUndefined();
  });

  test("searches by code or name and pages", async () => {
    for (const suffix of ["G1", "G2", "G3"]) await createFg({ code: fgCode(suffix), name: `PRDV Pick ${suffix}` });

    const searched = await optionsService.listFgOptions({ ...page, search: "pick g2" });
    const paged = await optionsService.listFgOptions({ page: 2, take: 2, search: "PRDV Pick" });

    expect(searched.items.map((item) => item.fg_code)).toEqual([fgCode("G2")]);
    expect(paged.items.map((item) => item.fg_code)).toEqual([fgCode("G3")]);
    expect(paged.total).toBe(3);
  });

  describe("step-2 rows (AC17)", () => {
    const buildReference = async () => {
      const group = await createGroup("PRDV Serenity Ref");
      const main = await createFg({ code: fgCode("R100"), name: "PRDV SERENITY 100", status: "ACTIVE", group_id: group.id, role: "MAIN_BOTTLE" });
      const vial = await createFg({ code: fgCode("R2"), name: "PRDV SERENITY 2", status: "ACTIVE", group_id: group.id, role: "VIAL" });
      const atomizer = await createFg({ code: fgCode("RATOM"), name: "PRDV SERENITY ATOMIZER", status: "ACTIVE", group_id: group.id, role: "ATOMIZER" });
      const single = await createFg({ code: fgCode("R30"), name: "PRDV SERENITY 30", status: "ACTIVE", group_id: group.id, role: "SINGLE" });
      return { group, main, vial, atomizer, single };
    };

    test("fills one row per reference member by name and role and leaves an unmatched row empty", async () => {
      const ref = await buildReference();
      const aurora100 = await createFg({ code: `PP100E-${PRDV}`, name: "PRDV AURORA 100", size: 100, category_slug: "edp" });
      const aurora2 = await createFg({ code: `V2E-${PRDV}`, name: "PRDV AURORA 2", size: 2, category_slug: "edp" });
      const aurora = await createFg({ code: `ATM-${PRDV}`, name: "PRDV AURORA", category_slug: "atomizer" });

      const result = await optionsService.listFgOptions({ ...page, group_name: "PRDV Aurora", reference_group_id: ref.group.id });

      expect(ResponseListProdevFgOptionSchema.safeParse(result).success).toBe(true);
      expect(result.rows).toHaveLength(4);
      const byReference = new Map(result.rows!.map((row) => [row.reference_fg_code, row]));
      expect(byReference.get(ref.main.code)?.fg?.fg_code).toBe(aurora100.code);
      expect(byReference.get(ref.vial.code)?.fg?.fg_code).toBe(aurora2.code);
      expect(byReference.get(ref.atomizer.code)?.fg?.fg_code).toBe(aurora.code);
      expect(byReference.get(ref.single.code)?.fg).toBeNull();
      expect(result.rows!.every((row) => !row.is_extra)).toBe(true);
      expect(byReference.get(ref.main.code)?.fg?.suggested_role).toBe("MAIN_BOTTLE");
      expect(byReference.get(ref.main.code)?.reference_role).toBe("MAIN_BOTTLE");
    });

    test("lets the lowest code fill the row and adds the other match as an extra row", async () => {
      const ref = await buildReference();
      const low = await createFg({ code: `PP100A-${PRDV}`, name: "PRDV AURORA 100", size: 100, category_slug: "edp" });
      const high = await createFg({ code: `PP100B-${PRDV}`, name: "PRDV AURORA 110", size: 110, category_slug: "edp" });

      const result = await optionsService.listFgOptions({ ...page, group_name: "PRDV Aurora", reference_group_id: ref.group.id });

      const mainRows = result.rows!.filter((row) => row.reference_fg_code === ref.main.code);
      expect(mainRows.map((row) => [row.fg?.fg_code, row.is_extra])).toEqual([[low.code, false], [high.code, true]]);
      expect(result.rows).toHaveLength(5);
    });

    test("never gives one FG to two rows when two reference members share a role", async () => {
      const group = await createGroup("PRDV Twin Ref");
      await createFg({ code: fgCode("T1"), name: "PRDV TWIN ONE", status: "ACTIVE", group_id: group.id, role: "SINGLE" });
      await createFg({ code: fgCode("T2"), name: "PRDV TWIN TWO", status: "ACTIVE", group_id: group.id, role: "SINGLE" });
      const only = await createFg({ code: `SOLO-${PRDV}`, name: "PRDV NOVA", category_slug: "edp" });

      const result = await optionsService.listFgOptions({ ...page, group_name: "PRDV Nova", reference_group_id: group.id });

      const filled = result.rows!.filter((row) => row.fg !== null);
      expect(filled.map((row) => row.fg?.fg_code)).toEqual([only.code]);
      expect(result.rows).toHaveLength(2);
    });

    test("matches nothing for a reference member without a role", async () => {
      const group = await createGroup("PRDV No Role Ref");
      await createFg({ code: fgCode("N1"), name: "PRDV NOROLE", status: "ACTIVE", group_id: group.id, role: null });
      await createFg({ code: `NR-${PRDV}`, name: "PRDV NOROLE", category_slug: "edp" });

      const result = await optionsService.listFgOptions({ ...page, group_name: "PRDV Norole", reference_group_id: group.id });

      expect(result.rows).toHaveLength(1);
      expect(result.rows![0]!.reference_role).toBeNull();
      expect(result.rows![0]!.fg).toBeNull();
    });

    test("returns 404 for an unknown reference group", async () => {
      await expect(optionsService.listFgOptions({
        ...page, group_name: "PRDV Aurora", reference_group_id: "00000000-0000-4000-8000-000000000000",
      })).rejects.toMatchObject({ statusCode: 404 });
    });

    describe("limits (BR1, S22)", () => {
      const bulkFgs = (count: number, status: "ACTIVE" | "NEW_LAUNCHING", label: string) =>
        prisma.finishGood.createManyAndReturn({
          data: Array.from({ length: count }, (_, index) => ({
            code: `${label}${index}-${PRDV}`, slug: `${label}${index}-${PRDV}`.toLowerCase(), name: `PRDV ${label} ${index}`, status, updated_by: ACTOR,
          })),
          select: { id: true },
        });
      const referenceGroupOf = async (count: number) => {
        const group = await createGroup("PRDV Big Ref");
        const fgs = await bulkFgs(count, "ACTIVE", "REF");
        await prisma.finishGoodForecastParam.createMany({ data: fgs.map((fg) => ({ fg_id: fg.id, forecast_group_id: group.id, forecast_role: null })) });
        return group;
      };

      test("refuses a reference group with more than 100 members with a 400 that names the limit", async () => {
        const group = await referenceGroupOf(101);

        await expect(optionsService.listFgOptions({ ...page, group_name: "PRDV Aurora", reference_group_id: group.id }))
          .rejects.toMatchObject({ statusCode: 400, message: "Grup referensi punya lebih dari 100 anggota" });
      });

      test("returns the rows of a reference group with exactly 100 members", async () => {
        const group = await referenceGroupOf(100);

        const result = await optionsService.listFgOptions({ ...page, group_name: "PRDV Aurora", reference_group_id: group.id });

        expect(result.rows).toHaveLength(100);
      });

      test("refuses more than 200 FG that match the group name with a 400 that names the limit", async () => {
        const ref = await referenceGroupOf(1);
        await bulkFgs(201, "NEW_LAUNCHING", "BULK");

        await expect(optionsService.listFgOptions({ ...page, group_name: "PRDV Bulk", reference_group_id: ref.id }))
          .rejects.toMatchObject({ statusCode: 400, message: "Lebih dari 200 FG cocok dengan nama grup" });
      });

      test("accepts exactly 200 FG that match the group name", async () => {
        const ref = await referenceGroupOf(1);
        await bulkFgs(200, "NEW_LAUNCHING", "BULK");

        const result = await optionsService.listFgOptions({ ...page, group_name: "PRDV Bulk", reference_group_id: ref.id });

        expect(result.rows).toHaveLength(1);
      });
    });
  });
});

describe("referenceBom", () => {
  test("returns the BOM lines of a reference FG", async () => {
    const fg = await createFg({ code: fgCode("BOM1"), name: "PRDV BOM", status: "ACTIVE" });
    const rm1 = await createRm("bom-a");
    const rm2 = await createRm("bom-b");
    await setRecipe(fg.id, [{ rm_id: rm1.id, quantity: 2.5 }, { rm_id: rm2.id, quantity: 1, use_size_calc: true }]);

    const result = await optionsService.referenceBom(fg.slug);

    expect(ResponseProdevReferenceBomSchema.safeParse(result).success).toBe(true);
    expect(result.item_count).toBe(2);
    expect(result.items.map((item) => [item.rm_slug, item.quantity, item.use_size_calc])).toEqual([
      [rm1.slug, 2.5, false],
      [rm2.slug, 1, true],
    ]);
  });

  test("returns an empty BOM for a reference FG without a recipe", async () => {
    const fg = await createFg({ code: fgCode("BOM0"), name: "PRDV No Recipe", status: "FAVOURITE" });

    const result = await optionsService.referenceBom(fg.slug);

    expect(result.items).toEqual([]);
    expect(result.item_count).toBe(0);
  });

  test("refuses a reference BOM over 200 lines with a 400 that names the count", async () => {
    const fg = await createFg({ code: fgCode("BOM201"), name: "PRDV Big BOM", status: "ACTIVE" });
    const unit = await prisma.unit.upsert({ where: { slug: "prdv-unit-rm" }, create: { name: "PRDV Unit RM", slug: "prdv-unit-rm" }, update: {} });
    await prisma.rawMaterial.createMany({
      data: Array.from({ length: 201 }, (_, index) => ({ name: `PRDV Bulk ${index}`, slug: `prdv-bulk-${index}`, unit_id: unit.id, updated_by: ACTOR })),
    });
    const rms = await prisma.rawMaterial.findMany({ where: { slug: { startsWith: "prdv-bulk-" } }, select: { id: true } });
    await setRecipe(fg.id, rms.map((rm) => ({ rm_id: rm.id, quantity: 1 })));

    await expect(optionsService.referenceBom(fg.slug)).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining("201"),
    });
  });

  test("returns 404 for an unknown, deleted, or NEW_LAUNCHING FG", async () => {
    const deleted = await createFg({ code: fgCode("BOMD"), name: "PRDV Deleted BOM", status: "ACTIVE", deleted: true });
    const launching = await createFg({ code: fgCode("BOML"), name: "PRDV Launching BOM", status: "NEW_LAUNCHING" });

    for (const slug of ["prdv-unknown-fg", deleted.slug, launching.slug]) {
      await expect(optionsService.referenceBom(slug)).rejects.toMatchObject({ statusCode: 404 });
    }
  });
});

describe("listRmOptions", () => {
  test("excludes deleted and Others RM and searches by name or barcode", async () => {
    const plain = await createRm("opt-plain", { barcode: "PRDV-BC-1" });
    await createRm("opt-others", { is_others: true });
    await createRm("opt-deleted", { deleted: true });
    await createRm("opt-other-name");

    const all = await optionsService.listRmOptions({ ...page, search: "PRDV RM opt" });
    const byBarcode = await optionsService.listRmOptions({ ...page, search: "prdv-bc-1" });

    expect(ResponseListProdevRmOptionSchema.safeParse(all).success).toBe(true);
    expect(all.items.map((item) => item.slug)).toEqual(["prdv-opt-other-name", plain.slug]);
    expect(all.items[0]!.unit).toBe("PRDV Unit RM");
    expect(byBarcode.items.map((item) => item.slug)).toEqual([plain.slug]);
  });

  test("pages with a stable order", async () => {
    for (const suffix of ["pg1", "pg2", "pg3"]) await createRm(suffix);

    const second = await optionsService.listRmOptions({ page: 2, take: 2, search: "PRDV RM pg" });

    expect(second.items.map((item) => item.slug)).toEqual(["prdv-pg3"]);
    expect(second.total).toBe(3);
  });
});
