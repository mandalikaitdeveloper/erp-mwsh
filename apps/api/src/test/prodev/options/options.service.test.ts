import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import * as optionsService from "../../../modules/application/prodev/options/options.service.js";
import {
  ResponseListProdevAdoptableGroupSchema,
  ResponseListProdevFgOptionSchema,
  ResponseListProdevReferenceGroupSchema,
  ResponseListProdevReferenceMemberSchema,
  ResponseListProdevRmOptionSchema,
  ResponseProdevReferenceBomSchema,
} from "../../../modules/application/prodev/options/options.schema.js";
import {
  ACTOR, PRDV, addIssuance, cleanupProdev, createChannel, createFg, createGroup, createRm, currentPeriod, fgCode, pinSalesHistoryMonths,
  fgx, setRecipe, shiftPeriod,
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
  test("lists only groups that have ACTIVE members and counts those members", async () => {
    const mixed = await createGroup("PRDV Mixed");
    await createFg({ code: fgCode("A1"), name: "PRDV Mixed A", status: "ACTIVE", group_id: mixed.id, role: "MAIN_BOTTLE" });
    await createFg({ code: fgCode("A2"), name: "PRDV Mixed B", status: "ACTIVE", group_id: mixed.id, role: "VIAL" });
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
  test("returns ACTIVE members with role and the sales of the last closed months", async () => {
    const group = await createGroup("PRDV Serenity");
    const main = await createFg({ code: fgCode("S1"), name: "PRDV Serenity 100", status: "ACTIVE", group_id: group.id, role: "MAIN_BOTTLE" });
    const vial = await createFg({ code: fgCode("S2"), name: "PRDV Serenity 2", status: "ACTIVE", group_id: group.id, role: "VIAL" });
    await createFg({ code: fgCode("S3"), name: "PRDV Serenity Old", status: "DISCONTINUE", group_id: group.id, role: "SINGLE" });
    await fgx.update({ where: { id: main.id }, data: { gender: "MEN" } });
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
    expect(result.items.map((item) => item.gender)).toEqual(["MEN", "UNISEX"]);
    expect(mainRow.sales).toEqual([
      { ...shiftPeriod(now, -3), qty: 7 },
      { ...shiftPeriod(now, -2), qty: 0 },
      { ...shiftPeriod(now, -1), qty: 15 },
    ]);
    expect(result.items[1]!.status).toBe("ACTIVE");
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

/** Rows of one kind, narrowed for the assertions below. */
const rowsOf = <Row extends { kind: string }, Kind extends Row["kind"]>(items: Row[], kind: Kind) =>
  items.filter((item): item is Extract<Row, { kind: Kind }> => item.kind === kind);

/** A reference group of one FG per role. Codes carry the PRDV key so the cleanup finds them. */
const buildReference = async (name = "PRDV Holy Ref") => {
  const group = await createGroup(name);
  const main = await createFg({ code: `PW110E-${PRDV}`, name: "PRDV HOLY 110", status: "ACTIVE", group_id: group.id, role: "MAIN_BOTTLE" });
  const vial = await createFg({ code: `V2E-${PRDV}`, name: "PRDV HOLY 2", status: "ACTIVE", group_id: group.id, role: "VIAL" });
  const atomizer = await createFg({ code: `A10M-${PRDV}`, name: "PRDV HOLY ATM", status: "ACTIVE", group_id: group.id, role: "ATOMIZER" });
  return { group, main, vial, atomizer };
};

/** A NEW_LAUNCHING group. `PU120E` resolves to MAIN_BOTTLE, `V2E` to VIAL, `15GL` to SINGLE, an atomizer category to ATOMIZER. */
const buildNewLaunchingGroup = async (name: string, codes: string[], overrides: { atomizer?: string } = {}) => {
  const group = await createGroup(name);
  const fgs = [];
  for (const code of codes) {
    fgs.push(await createFg({
      code, name, group_id: group.id, role: "SINGLE",
      ...(code === overrides.atomizer ? { category_slug: "atomizer" } : {}),
    }));
  }
  return { group, fgs };
};

const bulkFgs = (count: number, status: "ACTIVE" | "NEW_LAUNCHING", label: string) =>
  fgx.createManyAndReturn({
    data: Array.from({ length: count }, (_, index) => ({
      code: `${label}${index}-${PRDV}`, slug: `${label}${index}-${PRDV}`.toLowerCase(), name: `PRDV ${label} ${index}`, status, updated_by: ACTOR,
    })),
    select: { id: true },
  });

describe("listFgOptions, a new group (BR1, BR24)", () => {
  const query = (referenceGroupId: string, extra: Record<string, unknown> = {}) =>
    ({ ...page, reference_group_id: referenceGroupId, abbreviation: "MGB", ...extra });

  test("AC22: one NEW_FG row per reference member with the suggested code, in code order", async () => {
    const ref = await buildReference();

    const result = await optionsService.listFgOptions(query(ref.group.id));

    expect(ResponseListProdevFgOptionSchema.safeParse(result).success).toBe(true);
    expect(result.items.map((row) => row.kind)).toEqual(["NEW_FG", "NEW_FG", "NEW_FG"]);
    const newRows = rowsOf(result.items, "NEW_FG");
    expect(newRows.map((row) => [row.reference_fg_code, row.suggested_code, row.reference_role])).toEqual([
      [ref.atomizer.code, "A10M-MGB", "ATOMIZER"],
      [ref.main.code, "PW110E-MGB", "MAIN_BOTTLE"],
      [ref.vial.code, "V2E-MGB", "VIAL"],
    ]);
    expect(newRows.every((row) => row.fg === null && !row.is_extra)).toBe(true);
    expect(newRows[0]!.reference_fg_slug).toBe(ref.atomizer.slug);
    expect(newRows[0]!.reference_fg_name).toBe(ref.atomizer.name);
    expect(result.total).toBe(3);
  });

  test("uses a reference code without a dash whole", async () => {
    const group = await createGroup("PRDV Solo Ref");
    await createFg({ code: `PRDVSOLO`, name: "PRDV SOLO", status: "ACTIVE", group_id: group.id, role: "SINGLE" });

    const result = await optionsService.listFgOptions(query(group.id));

    expect(rowsOf(result.items, "NEW_FG").map((row) => row.suggested_code)).toEqual(["PRDVSOLO-MGB"]);
  });

  test("cuts the reference code at its first dash only", async () => {
    const group = await createGroup("PRDV Dash Ref");
    await createFg({ code: `PW110E-HOL-EX-${PRDV}`, name: "PRDV DASH", status: "ACTIVE", group_id: group.id, role: "MAIN_BOTTLE" });

    const result = await optionsService.listFgOptions(query(group.id));

    expect(rowsOf(result.items, "NEW_FG").map((row) => row.suggested_code)).toEqual(["PW110E-MGB"]);
  });

  test("a reference member that is Others or has no role offers no new FG", async () => {
    const group = await createGroup("PRDV Skip Ref");
    await createFg({ code: fgCode("SK1"), name: "PRDV SKIP ONE", status: "ACTIVE", group_id: group.id, role: "SINGLE" });
    await createFg({ code: fgCode("SK2"), name: "PRDV SKIP TWO", status: "ACTIVE", group_id: group.id, role: null });
    await createFg({ code: fgCode("SK3"), name: "PRDV SKIP THREE", status: "ACTIVE", is_others: true, group_id: group.id, role: "SINGLE" });

    const result = await optionsService.listFgOptions(query(group.id));

    expect(result.items.map((row) => (row.kind === "NEW_FG" ? row.reference_fg_code : null))).toEqual([fgCode("SK1")]);
  });

  test("leaves out a reference member that is not ACTIVE", async () => {
    const group = await createGroup("PRDV State Ref");
    await createFg({ code: fgCode("ST1"), name: "PRDV STATE ONE", status: "ACTIVE", group_id: group.id, role: "SINGLE" });
    await createFg({ code: fgCode("ST2"), name: "PRDV STATE TWO", status: "DISCONTINUE", group_id: group.id, role: "SINGLE" });
    await createFg({ code: fgCode("ST3"), name: "PRDV STATE THREE", status: "ACTIVE", deleted: true, group_id: group.id, role: "SINGLE" });

    const result = await optionsService.listFgOptions(query(group.id));

    expect(result.items).toHaveLength(1);
  });

  test("searches the rows by reference code, name, or suggested code and pages them", async () => {
    const ref = await buildReference();

    const byCode = await optionsService.listFgOptions(query(ref.group.id, { search: "v2e-mgb" }));
    const byName = await optionsService.listFgOptions(query(ref.group.id, { search: "holy atm" }));
    const second = await optionsService.listFgOptions(query(ref.group.id, { page: 2, take: 2 }));

    expect(rowsOf(byCode.items, "NEW_FG").map((row) => row.reference_fg_code)).toEqual([ref.vial.code]);
    expect(rowsOf(byName.items, "NEW_FG").map((row) => row.reference_fg_code)).toEqual([ref.atomizer.code]);
    expect(second.items).toHaveLength(1);
    expect(second.total).toBe(3);
  });

  test("returns 404 for an unknown reference group", async () => {
    await expect(optionsService.listFgOptions(query("00000000-0000-4000-8000-000000000000")))
      .rejects.toMatchObject({ statusCode: 404 });
  });

  describe("limits (BR1, S22)", () => {
    const referenceGroupOf = async (count: number) => {
      const group = await createGroup("PRDV Big Ref");
      const fgs = await bulkFgs(count, "ACTIVE", "REF");
      await prisma.finishGoodForecastParam.createMany({ data: fgs.map((fg) => ({ fg_id: fg.id, forecast_group_id: group.id, forecast_role: "SINGLE" as const })) });
      return group;
    };

    test("refuses a reference group with more than 100 members with a 400 that names the limit", async () => {
      const group = await referenceGroupOf(101);

      await expect(optionsService.listFgOptions(query(group.id)))
        .rejects.toMatchObject({ statusCode: 400, message: "Grup referensi punya lebih dari 100 anggota" });
    });

    test("returns the rows of a reference group with exactly 100 members", async () => {
      const group = await referenceGroupOf(100);

      const result = await optionsService.listFgOptions(query(group.id, { take: 100 }));

      expect(result.items).toHaveLength(100);
      expect(result.total).toBe(100);
    });
  });
});

describe("listFgOptions, an adopted group (BR1, BR25)", () => {
  const query = (referenceGroupId: string, adoptGroupId: string, extra: Record<string, unknown> = {}) =>
    ({ ...page, reference_group_id: referenceGroupId, abbreviation: "MAG", adopt_group_id: adoptGroupId, ...extra });

  const buildFiveMemberReference = async () => {
    const group = await createGroup("PRDV Five Ref");
    const members = {
      main: await createFg({ code: `PW110E-${PRDV}`, name: "PRDV FIVE 110", status: "ACTIVE", group_id: group.id, role: "MAIN_BOTTLE" }),
      vial: await createFg({ code: `V2E-${PRDV}`, name: "PRDV FIVE 2", status: "ACTIVE", group_id: group.id, role: "VIAL" }),
      atomizer: await createFg({ code: `A10M-${PRDV}`, name: "PRDV FIVE ATM", status: "ACTIVE", group_id: group.id, role: "ATOMIZER" }),
      singleOne: await createFg({ code: `S1-${PRDV}`, name: "PRDV FIVE S1", status: "ACTIVE", group_id: group.id, role: "SINGLE" }),
      singleTwo: await createFg({ code: `S2-${PRDV}`, name: "PRDV FIVE S2", status: "ACTIVE", group_id: group.id, role: "SINGLE" }),
    };
    return { group, ...members };
  };

  test("AC24: the group FG fill the rows of their role, the other rows offer a new FG", async () => {
    const ref = await buildFiveMemberReference();
    const adopted = await buildNewLaunchingGroup("PRDV MAGNETISM", [`15GL-${PRDV}`, `PU120E-${PRDV}`, `V2E-MAG-${PRDV}`]);

    const result = await optionsService.listFgOptions(query(ref.group.id, adopted.group.id));

    expect(ResponseListProdevFgOptionSchema.safeParse(result).success).toBe(true);
    const byReference = new Map(result.items.map((row) => [row.reference_fg_code, row]));
    const main = byReference.get(ref.main.code)!;
    const vial = byReference.get(ref.vial.code)!;
    const single = byReference.get(ref.singleOne.code)!;
    expect(main.kind === "ADOPTED" && main.fg.fg_code).toBe(`PU120E-${PRDV}`);
    expect(vial.kind === "ADOPTED" && vial.fg.fg_code).toBe(`V2E-MAG-${PRDV}`);
    expect(single.kind === "ADOPTED" && single.fg.fg_code).toBe(`15GL-${PRDV}`);
    // Two reference members share SINGLE; the first one takes the FG, the second one offers a new FG.
    const secondSingle = byReference.get(ref.singleTwo.code)!;
    expect(secondSingle.kind).toBe("NEW_FG");
    expect(byReference.get(ref.atomizer.code)!.kind).toBe("NEW_FG");
    expect(rowsOf(result.items, "NEW_FG").map((row) => row.suggested_code)).toEqual(["A10M-MAG", "S2-MAG"]);
    expect(rowsOf(result.items, "ADOPTED")).toHaveLength(3);
    expect(result.total).toBe(5);
  });

  test("an ADOPTED row names its reference member and the role of the FG", async () => {
    const ref = await buildFiveMemberReference();
    const adopted = await buildNewLaunchingGroup("PRDV Pair", [`PU120E-${PRDV}`]);

    const result = await optionsService.listFgOptions(query(ref.group.id, adopted.group.id));

    const row = rowsOf(result.items, "ADOPTED")[0]!;
    expect(row).toMatchObject({
      reference_fg_slug: ref.main.slug,
      reference_fg_code: ref.main.code,
      reference_fg_name: ref.main.name,
      reference_role: "MAIN_BOTTLE",
      suggested_code: null,
      is_extra: false,
    });
    expect(row.fg).toMatchObject({ fg_slug: adopted.fgs[0]!.slug, fg_code: adopted.fgs[0]!.code, suggested_role: "MAIN_BOTTLE" });
  });

  test("lets the lowest code fill the row and adds another FG of the role as an extra row of the same reference", async () => {
    const ref = await buildFiveMemberReference();
    const adopted = await buildNewLaunchingGroup("PRDV Twin", [`PU120F-${PRDV}`, `PU120E-${PRDV}`]);

    const result = await optionsService.listFgOptions(query(ref.group.id, adopted.group.id));

    const mainRows = rowsOf(result.items, "ADOPTED").filter((row) => row.reference_fg_code === ref.main.code);
    expect(mainRows.map((row) => [row.fg.fg_code, row.is_extra])).toEqual([[`PU120E-${PRDV}`, false], [`PU120F-${PRDV}`, true]]);
  });

  test("AC29: an FG whose role no reference member has gets an ADOPTED row with null reference fields", async () => {
    const group = await createGroup("PRDV Two Ref");
    await createFg({ code: `PW110E-${PRDV}`, name: "PRDV TWO 110", status: "ACTIVE", group_id: group.id, role: "MAIN_BOTTLE" });
    const adopted = await buildNewLaunchingGroup("PRDV Atm Group", [`PU120E-${PRDV}`, `ATM-${PRDV}`], { atomizer: `ATM-${PRDV}` });

    const result = await optionsService.listFgOptions(query(group.id, adopted.group.id));

    const orphan = rowsOf(result.items, "ADOPTED").find((row) => row.fg.fg_code === `ATM-${PRDV}`)!;
    expect(orphan).toMatchObject({
      reference_fg_slug: null, reference_fg_code: null, reference_fg_name: null, reference_role: null, is_extra: false,
    });
    expect(orphan.fg.suggested_role).toBe("ATOMIZER");
    expect(ResponseListProdevFgOptionSchema.safeParse(result).success).toBe(true);
    // The unmatched row comes after the reference rows.
    expect(result.items.at(-1)).toBe(orphan);
  });

  test("returns 404 for an unknown adopted group", async () => {
    const ref = await buildReference();

    await expect(optionsService.listFgOptions(query(ref.group.id, "00000000-0000-4000-8000-000000000000")))
      .rejects.toMatchObject({ statusCode: 404 });
  });

  test("AC25: returns 400 for a group with an ACTIVE, deleted, or Others member", async () => {
    const ref = await buildReference();
    const active = await buildNewLaunchingGroup("PRDV Has Active", [fgCode("HA1")]);
    await createFg({ code: fgCode("HA2"), name: "PRDV Has Active", status: "ACTIVE", group_id: active.group.id, role: "SINGLE" });
    const deleted = await buildNewLaunchingGroup("PRDV Has Deleted", [fgCode("HD1")]);
    await createFg({ code: fgCode("HD2"), name: "PRDV Has Deleted", deleted: true, group_id: deleted.group.id, role: "SINGLE" });
    const others = await buildNewLaunchingGroup("PRDV Has Others", [fgCode("HO1")]);
    await createFg({ code: fgCode("HO2"), name: "PRDV Has Others", is_others: true, group_id: others.group.id, role: "SINGLE" });

    for (const group of [active.group, deleted.group, others.group]) {
      await expect(optionsService.listFgOptions(query(ref.group.id, group.id))).rejects.toMatchObject({ statusCode: 400 });
    }
  });

  test("AC25: returns 400 for a group of 21 FG and for an empty group", async () => {
    const ref = await buildReference();
    const big = await createGroup("PRDV Big Adopt");
    const fgs = await bulkFgs(21, "NEW_LAUNCHING", "BIG");
    await prisma.finishGoodForecastParam.createMany({ data: fgs.map((fg) => ({ fg_id: fg.id, forecast_group_id: big.id, forecast_role: "SINGLE" as const })) });
    const empty = await createGroup("PRDV Empty Adopt");

    await expect(optionsService.listFgOptions(query(ref.group.id, big.id))).rejects.toMatchObject({ statusCode: 400 });
    await expect(optionsService.listFgOptions(query(ref.group.id, empty.id))).rejects.toMatchObject({ statusCode: 400 });
  });

  test("returns 409 for a group that a Projection uses", async () => {
    const ref = await buildReference();
    const adopted = await buildNewLaunchingGroup("PRDV Used", [fgCode("US1")]);
    const reference = await createGroup("PRDV Used Ref");
    await prisma.prodevProjection.create({
      data: { forecast_group_id: adopted.group.id, reference_group_id: reference.id, launch_month: 1, launch_year: 2030, horizon: 3, created_by: ACTOR },
    });

    await expect(optionsService.listFgOptions(query(ref.group.id, adopted.group.id))).rejects.toMatchObject({ statusCode: 409 });
  });

  test("D09: the number of database calls does not grow with the group size", async () => {
    const ref = await buildFiveMemberReference();
    const small = await buildNewLaunchingGroup("PRDV Small", [fgCode("SM1")]);
    const large = await buildNewLaunchingGroup("PRDV Large", Array.from({ length: 12 }, (_, index) => fgCode(`LG${index}`)));
    // Counts the SQL statements that reach the database driver.
    const statements = spyOn(Client.prototype, "query");
    const calls = () => statements.mock.calls.length;

    await optionsService.listFgOptions(query(ref.group.id, small.group.id));
    const forSmall = calls();
    await optionsService.listFgOptions(query(ref.group.id, large.group.id));
    const forLarge = calls() - forSmall;
    statements.mockRestore();

    expect(forSmall).toBeGreaterThan(0);
    expect(forLarge).toBe(forSmall);
  });
});

describe("listAdoptableGroups (BR25, AC25)", () => {
  test("lists a NEW_LAUNCHING group with its member count and the default abbreviation of the lowest code", async () => {
    const group = await createGroup("PRDV Magnetism");
    for (const code of [`PU120E-MAG-${PRDV}`, `15GL-MAG-${PRDV}`, `V2E-MAG-${PRDV}`]) {
      await createFg({ code, name: "PRDV Magnetism", group_id: group.id, role: "SINGLE" });
    }

    const result = await optionsService.listAdoptableGroups({ ...page, search: "PRDV Magnetism" });

    expect(ResponseListProdevAdoptableGroupSchema.safeParse(result).success).toBe(true);
    expect(result.items).toEqual([{ id: group.id, name: "PRDV Magnetism", member_count: 3, default_abbreviation: `MAG-${PRDV}` }]);
    expect(result.total).toBe(1);
  });

  test("gives no default abbreviation when the lowest code has no dash", async () => {
    const group = await createGroup("PRDV No Dash");
    await createFg({ code: "AAA" + PRDV, name: "PRDV No Dash", group_id: group.id, role: "SINGLE" });
    await createFg({ code: `ZZZ-MAG-${PRDV}`, name: "PRDV No Dash", group_id: group.id, role: "SINGLE" });

    const result = await optionsService.listAdoptableGroups({ ...page, search: "PRDV No Dash" });

    expect(result.items.map((item) => item.default_abbreviation)).toEqual([null]);
  });

  test("leaves out a group with an ACTIVE, deleted, or Others member, or no member", async () => {
    const active = await buildNewLaunchingGroup("PRDV X Active", [fgCode("XA1")]);
    await createFg({ code: fgCode("XA2"), name: "PRDV X Active", status: "ACTIVE", group_id: active.group.id, role: "SINGLE" });
    const deleted = await buildNewLaunchingGroup("PRDV X Deleted", [fgCode("XD1")]);
    await createFg({ code: fgCode("XD2"), name: "PRDV X Deleted", deleted: true, group_id: deleted.group.id, role: "SINGLE" });
    const others = await buildNewLaunchingGroup("PRDV X Others", [fgCode("XO1")]);
    await createFg({ code: fgCode("XO2"), name: "PRDV X Others", is_others: true, group_id: others.group.id, role: "SINGLE" });
    await createGroup("PRDV X Empty");
    const fine = await buildNewLaunchingGroup("PRDV X Fine", [fgCode("XF1")]);

    const result = await optionsService.listAdoptableGroups({ ...page, search: "PRDV X" });

    expect(result.items.map((item) => item.id)).toEqual([fine.group.id]);
    expect(result.total).toBe(1);
  });

  test("lists a group of 20 FG and leaves out a group of 21 FG", async () => {
    const twenty = await createGroup("PRDV Y Twenty");
    const twentyOne = await createGroup("PRDV Y TwentyOne");
    const first = await bulkFgs(20, "NEW_LAUNCHING", "TWN");
    const second = await bulkFgs(21, "NEW_LAUNCHING", "TWO");
    await prisma.finishGoodForecastParam.createMany({ data: first.map((fg) => ({ fg_id: fg.id, forecast_group_id: twenty.id, forecast_role: "SINGLE" as const })) });
    await prisma.finishGoodForecastParam.createMany({ data: second.map((fg) => ({ fg_id: fg.id, forecast_group_id: twentyOne.id, forecast_role: "SINGLE" as const })) });

    const result = await optionsService.listAdoptableGroups({ ...page, search: "PRDV Y" });

    expect(result.items.map((item) => [item.name, item.member_count])).toEqual([["PRDV Y Twenty", 20]]);
  });

  test("leaves out the group of a Projection, OPEN or FINISHED", async () => {
    const reference = await createGroup("PRDV Z Ref");
    const open = await buildNewLaunchingGroup("PRDV Z Open", [fgCode("ZO1")]);
    const finished = await buildNewLaunchingGroup("PRDV Z Finished", [fgCode("ZF1")]);
    const free = await buildNewLaunchingGroup("PRDV Z Free", [fgCode("ZR1")]);
    for (const [group, status] of [[open.group, "OPEN"], [finished.group, "FINISHED"]] as const) {
      await prisma.prodevProjection.create({
        data: { forecast_group_id: group.id, reference_group_id: reference.id, launch_month: 1, launch_year: 2030, horizon: 3, status, created_by: ACTOR },
      });
    }

    const result = await optionsService.listAdoptableGroups({ ...page, search: "PRDV Z" });

    expect(result.items.map((item) => item.id)).toEqual([free.group.id]);
  });

  test("searches by name, treats % and _ as plain text, and pages in name order", async () => {
    for (const name of ["PRDV P Alpha", "PRDV P Beta", "PRDV P Gamma", "PRDV P 100%"]) {
      await buildNewLaunchingGroup(name, [fgCode(`P${name.slice(-3)}`.replace("%", "X"))]);
    }

    const first = await optionsService.listAdoptableGroups({ page: 1, take: 2, search: "PRDV P" });
    const second = await optionsService.listAdoptableGroups({ page: 2, take: 2, search: "PRDV P" });
    const insensitive = await optionsService.listAdoptableGroups({ ...page, search: "prdv p bet" });
    const percent = await optionsService.listAdoptableGroups({ ...page, search: "100%" });
    const wildcard = await optionsService.listAdoptableGroups({ ...page, search: "PRDV P _lpha" });

    expect(first.items.map((item) => item.name)).toEqual(["PRDV P 100%", "PRDV P Alpha"]);
    expect(second.items.map((item) => item.name)).toEqual(["PRDV P Beta", "PRDV P Gamma"]);
    expect(first.total).toBe(4);
    expect(insensitive.items.map((item) => item.name)).toEqual(["PRDV P Beta"]);
    expect(percent.items.map((item) => item.name)).toEqual(["PRDV P 100%"]);
    expect(wildcard.items).toEqual([]);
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
    const fg = await createFg({ code: fgCode("BOM0"), name: "PRDV No Recipe", status: "ACTIVE" });

    const result = await optionsService.referenceBom(fg.slug);

    expect(result.items).toEqual([]);
    expect(result.item_count).toBe(0);
  });

  test("refuses a reference BOM over 200 lines with a 400 that names the count", async () => {
    const fg = await createFg({ code: fgCode("BOM201"), name: "PRDV Big BOM", status: "ACTIVE" });
    const unit = await prisma.unit.upsert({ where: { slug: "prdv-unit-rm" }, create: { name: "PRDV Unit RM", slug: "prdv-unit-rm" }, update: {} });
    const rms = await prisma.item.createManyAndReturn({
      data: Array.from({ length: 201 }, (_, index) => ({ name: `PRDV Bulk ${index}`, slug: `prdv-bulk-${index}`, sku: `prdv-bulk-${index}`, unit_id: unit.id, updated_by: ACTOR })),
      select: { id: true, sku: true },
    });
    await prisma.itemSkuRegistry.createMany({ data: rms.map((rm) => ({ sku: rm.sku, item_id: rm.id })) });
    await prisma.rawMaterialDetail.createMany({ data: rms.map((rm) => ({ item_id: rm.id })) });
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
