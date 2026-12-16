import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../config/prisma.js";
import * as optionsService from "../../../modules/application/prodev/options/options.service.js";
import { abbreviationOf, suggestSku } from "../../../modules/application/prodev/internal/prodev.code.utils.js";
import { findRecipeComponents } from "../../../modules/application/production/recipe/recipe-lookup.shared.js";
import {
  ResponseProdevAdoptableGroupListSchema,
  ResponseProdevComponentOptionListSchema,
  ResponseProdevFgOptionListSchema,
  ResponseProdevReferenceGroupListSchema,
  ResponseProdevReferenceMemberListSchema,
  ResponseProdevReferenceRecipeSchema,
} from "../../../modules/application/prodev/options/options.schema.js";
import {
  ACTOR, PRDV, addItemIssuance, bulkFgItems, cleanupProdev, createChannel, createFgItem, createGroup, createRmItem, currentPeriod,
  itemSku, pinSalesHistoryMonths, setItemRecipe, shiftPeriod,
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
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

describe("suggestSku (BR4, AC6)", () => {
  test("AC6: the reference SKU up to its first dash, then the abbreviation", () => {
    expect(suggestSku("PW110E-HOL", "MAG")).toBe("PW110E-MAG");
    expect(suggestSku("DIFFUSER", "MAG")).toBe("DIFFUSER-MAG");
    expect(suggestSku("PW110E-HOL-EX", "MAG")).toBe("PW110E-MAG");
  });

  test("abbreviationOf reads the text after the first dash and gives null without a valid one", () => {
    expect(abbreviationOf("PU120E-MAG")).toBe("MAG");
    expect(abbreviationOf("DIFFUSER")).toBeNull();
  });
});

describe("listReferenceGroups (BR2, AC2)", () => {
  test("lists only groups that have ACTIVE FG item members that are not in Trash, and counts those members", async () => {
    const mixed = await createGroup("PRDV Mixed");
    await createFgItem({ sku: itemSku("A1"), name: "PRDV Mixed A", status: "ACTIVE", group_id: mixed.id, role: "MAIN_BOTTLE" });
    await createFgItem({ sku: itemSku("A2"), name: "PRDV Mixed B", status: "ACTIVE", group_id: mixed.id, role: "VIAL" });
    await createFgItem({ sku: itemSku("A3"), name: "PRDV Mixed C", status: "DISCONTINUE", group_id: mixed.id, role: "SINGLE" });
    await createFgItem({ sku: itemSku("A4"), name: "PRDV Mixed D", status: "ACTIVE", deleted: true, group_id: mixed.id, role: "SINGLE" });
    const onlyNew = await createGroup("PRDV Only New");
    await createFgItem({ sku: itemSku("B1"), name: "PRDV New A", status: "NEW_LAUNCHING", group_id: onlyNew.id, role: "SINGLE" });
    const onlyDiscontinue = await createGroup("PRDV Only Discontinue");
    await createFgItem({ sku: itemSku("B2"), name: "PRDV Old A", status: "DISCONTINUE", group_id: onlyDiscontinue.id, role: "SINGLE" });
    await createGroup("PRDV Empty");

    const result = await optionsService.listReferenceGroups({ ...page, search: "PRDV" });

    expect(ResponseProdevReferenceGroupListSchema.safeParse(result).success).toBe(true);
    expect(result.items).toEqual([{ id: mixed.id, name: "PRDV Mixed", member_count: 2 }]);
    expect(result.total).toBe(1);
  });

  test("does not count a member that is an old FG (BR1)", async () => {
    const group = await createGroup("PRDV Old Only");
    const old = await prisma.finishGood.create({
      data: { code: `OLD1-${PRDV}`, slug: `old1-${PRDV}`.toLowerCase(), name: "PRDV Old FG", status: "ACTIVE", updated_by: ACTOR },
    });
    await prisma.finishGoodForecastParam.create({ data: { fg_id: old.id, forecast_group_id: group.id, forecast_role: "SINGLE" } });

    const result = await optionsService.listReferenceGroups({ ...page, search: "PRDV Old Only" });

    expect(result.items).toEqual([]);
  });

  test("filters by name and pages with a stable order", async () => {
    for (const name of ["PRDV Alpha", "PRDV Beta", "PRDV Gamma"]) {
      const group = await createGroup(name);
      await createFgItem({ sku: itemSku(name.slice(-5)), name, status: "ACTIVE", group_id: group.id, role: "SINGLE" });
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

describe("listReferenceMembers (BR2, BR6, AC2)", () => {
  test("returns ACTIVE members with id, SKU, role, gender, size, and the item issuance of the last closed months", async () => {
    const group = await createGroup("PRDV Serenity");
    const main = await createFgItem({
      sku: itemSku("S1"), name: "PRDV Serenity 100", status: "ACTIVE", group_id: group.id, role: "MAIN_BOTTLE", gender: "MEN", size: 110,
    });
    const vial = await createFgItem({ sku: itemSku("S2"), name: "PRDV Serenity 2", status: "ACTIVE", group_id: group.id, role: "VIAL" });
    await createFgItem({ sku: itemSku("S3"), name: "PRDV Serenity Old", status: "DISCONTINUE", group_id: group.id, role: "SINGLE" });
    const channelA = await createChannel();
    const channelB = await prisma.issuanceChannel.create({ data: { code: "PRDV-CH-B", name: "Prodev B", created_by: ACTOR } });
    const now = currentPeriod();
    // Closed months are the 3 months before the current one. The current month is not closed.
    await addItemIssuance(main.id, channelA.id, shiftPeriod(now, -1), 10);
    await addItemIssuance(main.id, channelB.id, shiftPeriod(now, -1), 5);
    await addItemIssuance(main.id, channelA.id, shiftPeriod(now, -3), 7);
    await addItemIssuance(main.id, channelA.id, shiftPeriod(now, -4), 99);
    await addItemIssuance(main.id, channelA.id, now, 99);

    const result = await optionsService.listReferenceMembers(group.id, page);

    expect(ResponseProdevReferenceMemberListSchema.safeParse(result).success).toBe(true);
    expect(result.items.map((item) => item.sku)).toEqual([main.sku, vial.sku]);
    const mainRow = result.items[0]!;
    expect(mainRow).toMatchObject({ item_id: main.id, name: main.name, role: "MAIN_BOTTLE", status: "ACTIVE", gender: "MEN", size: 110 });
    expect(result.items[1]!.size).toBe(100);
    expect(mainRow.sales).toEqual([
      { ...shiftPeriod(now, -3), qty: 7 },
      { ...shiftPeriod(now, -2), qty: 0 },
      { ...shiftPeriod(now, -1), qty: 15 },
    ]);
    expect(result.items[1]!.sales.map((month) => month.qty)).toEqual([0, 0, 0]);
    expect(result.total).toBe(2);
  });

  test("AC2: a member in Trash is hidden", async () => {
    const group = await createGroup("PRDV Trash Members");
    const live = await createFgItem({ sku: itemSku("TA"), name: "PRDV Trash A", status: "ACTIVE", group_id: group.id, role: "SINGLE" });
    await createFgItem({ sku: itemSku("TB"), name: "PRDV Trash B", status: "ACTIVE", deleted: true, group_id: group.id, role: "SINGLE" });

    const result = await optionsService.listReferenceMembers(group.id, page);

    expect(result.items.map((item) => item.item_id)).toEqual([live.id]);
    expect(result.total).toBe(1);
  });

  test("pages the members", async () => {
    const group = await createGroup("PRDV Paged Members");
    for (const suffix of ["P1", "P2", "P3"]) {
      await createFgItem({ sku: itemSku(suffix), name: `PRDV Paged ${suffix}`, status: "ACTIVE", group_id: group.id, role: "SINGLE" });
    }

    const second = await optionsService.listReferenceMembers(group.id, { page: 2, take: 2 });

    expect(second.items.map((item) => item.sku)).toEqual([itemSku("P3")]);
    expect(second.total).toBe(3);
  });

  test("returns 404 for an unknown group", async () => {
    await expect(optionsService.listReferenceMembers(UNKNOWN_ID, page)).rejects.toMatchObject({ statusCode: 404 });
  });
});

/** Rows of one kind, narrowed for the assertions below. */
const rowsOf = <Row extends { kind: string }, Kind extends Row["kind"]>(items: Row[], kind: Kind) =>
  items.filter((item): item is Extract<Row, { kind: Kind }> => item.kind === kind);

/** A reference group of one ACTIVE FG item per role. SKUs carry the PRDV key so the cleanup finds them. */
const buildReference = async (name = "PRDV Holy Ref") => {
  const group = await createGroup(name);
  const main = await createFgItem({ sku: `PW110E-HOL-${PRDV}`, name: "PRDV HOLY 110", status: "ACTIVE", group_id: group.id, role: "MAIN_BOTTLE", size: 110 });
  const vial = await createFgItem({ sku: `V2E-HOL-${PRDV}`, name: "PRDV HOLY 2", status: "ACTIVE", group_id: group.id, role: "VIAL" });
  const atomizer = await createFgItem({ sku: `A10M-${PRDV}`, name: "PRDV HOLY ATM", status: "ACTIVE", group_id: group.id, role: "ATOMIZER" });
  return { group, main, vial, atomizer };
};

/** A NEW_LAUNCHING group. `PU120E` resolves to MAIN_BOTTLE, `V2E` to VIAL, `15GL` to SINGLE, an atomizer category to ATOMIZER. */
const buildNewLaunchingGroup = async (name: string, skus: string[], overrides: { atomizer?: string } = {}) => {
  const group = await createGroup(name);
  const items = [];
  for (const sku of skus) {
    items.push(await createFgItem({
      sku, name, status: "NEW_LAUNCHING", group_id: group.id, role: "SINGLE",
      ...(sku === overrides.atomizer ? { category_slug: "atomizer" } : {}),
    }));
  }
  return { group, items };
};

describe("listFgOptions, a new group (BR1, BR4)", () => {
  const query = (referenceGroupId: string, extra: Record<string, unknown> = {}) =>
    ({ ...page, reference_group_id: referenceGroupId, abbreviation: "MAG", ...extra });

  test("AC6: one NEW_FG row per reference member with the suggested SKU and size, in SKU order", async () => {
    const ref = await buildReference();

    const result = await optionsService.listFgOptions(query(ref.group.id));

    expect(ResponseProdevFgOptionListSchema.safeParse(result).success).toBe(true);
    expect(result.items.map((row) => row.kind)).toEqual(["NEW_FG", "NEW_FG", "NEW_FG"]);
    const newRows = rowsOf(result.items, "NEW_FG");
    expect(newRows.map((row) => [row.reference_sku, row.suggested_sku, row.reference_role])).toEqual([
      [ref.atomizer.sku, "A10M-MAG", "ATOMIZER"],
      [ref.main.sku, "PW110E-MAG", "MAIN_BOTTLE"],
      [ref.vial.sku, "V2E-MAG", "VIAL"],
    ]);
    expect(newRows.every((row) => row.fg === null && !row.is_extra)).toBe(true);
    expect(newRows[0]).toMatchObject({ reference_item_id: ref.atomizer.id, reference_name: ref.atomizer.name });
    expect(newRows.find((row) => row.reference_item_id === ref.main.id)!.reference_size).toBe(110);
    expect(result.total).toBe(3);
  });

  test("AC6: a reference SKU DIFFUSER-<key> gives DIFFUSER-MAG", async () => {
    const group = await createGroup("PRDV Solo Ref");
    await createFgItem({ sku: `DIFFUSER-${PRDV}`, name: "PRDV SOLO", status: "ACTIVE", group_id: group.id, role: "SINGLE" });

    const result = await optionsService.listFgOptions(query(group.id));

    expect(rowsOf(result.items, "NEW_FG").map((row) => row.suggested_sku)).toEqual(["DIFFUSER-MAG"]);
  });

  test("a reference member that is Others or has no role offers no new FG", async () => {
    const group = await createGroup("PRDV Skip Ref");
    await createFgItem({ sku: itemSku("SK1"), name: "PRDV SKIP ONE", status: "ACTIVE", group_id: group.id, role: "SINGLE" });
    await createFgItem({ sku: itemSku("SK2"), name: "PRDV SKIP TWO", status: "ACTIVE", group_id: group.id, role: null });
    await createFgItem({ sku: itemSku("SK3"), name: "PRDV SKIP THREE", status: "ACTIVE", is_others: true, group_id: group.id, role: "SINGLE" });

    const result = await optionsService.listFgOptions(query(group.id));

    expect(result.items.map((row) => (row.kind === "NEW_FG" ? row.reference_sku : null))).toEqual([itemSku("SK1")]);
  });

  test("AC3, AC2: leaves out a reference member that is DISCONTINUE, NEW_LAUNCHING, or in Trash", async () => {
    const group = await createGroup("PRDV State Ref");
    await createFgItem({ sku: itemSku("ST1"), name: "PRDV STATE ONE", status: "ACTIVE", group_id: group.id, role: "SINGLE" });
    await createFgItem({ sku: itemSku("ST2"), name: "PRDV STATE TWO", status: "DISCONTINUE", group_id: group.id, role: "SINGLE" });
    await createFgItem({ sku: itemSku("ST3"), name: "PRDV STATE THREE", status: "ACTIVE", deleted: true, group_id: group.id, role: "SINGLE" });
    await createFgItem({ sku: itemSku("ST4"), name: "PRDV STATE FOUR", status: "NEW_LAUNCHING", group_id: group.id, role: "SINGLE" });

    const result = await optionsService.listFgOptions(query(group.id));

    expect(result.items).toHaveLength(1);
  });

  test("searches the rows by reference SKU, name, or suggested SKU and pages them", async () => {
    const ref = await buildReference();

    const bySku = await optionsService.listFgOptions(query(ref.group.id, { search: "v2e-mag" }));
    const byName = await optionsService.listFgOptions(query(ref.group.id, { search: "holy atm" }));
    const second = await optionsService.listFgOptions(query(ref.group.id, { page: 2, take: 2 }));

    expect(rowsOf(bySku.items, "NEW_FG").map((row) => row.reference_sku)).toEqual([ref.vial.sku]);
    expect(rowsOf(byName.items, "NEW_FG").map((row) => row.reference_sku)).toEqual([ref.atomizer.sku]);
    expect(second.items).toHaveLength(1);
    expect(second.total).toBe(3);
  });

  test("returns 404 for an unknown reference group", async () => {
    await expect(optionsService.listFgOptions(query(UNKNOWN_ID))).rejects.toMatchObject({ statusCode: 404 });
  });

  describe("limits (BR1, S22)", () => {
    test("refuses a reference group with more than 100 members with a 400 that names the limit", async () => {
      const group = await createGroup("PRDV Big Ref");
      await bulkFgItems(101, "ACTIVE", "REF", group.id);

      await expect(optionsService.listFgOptions(query(group.id)))
        .rejects.toMatchObject({ statusCode: 400, message: "Grup referensi punya lebih dari 100 anggota" });
    });

    test("returns the rows of a reference group with exactly 100 members", async () => {
      const group = await createGroup("PRDV Big Ref");
      await bulkFgItems(100, "ACTIVE", "REF", group.id);

      const result = await optionsService.listFgOptions(query(group.id, { take: 100 }));

      expect(result.items).toHaveLength(100);
      expect(result.total).toBe(100);
    });
  });
});

describe("listFgOptions, an adopted group (BR1, BR5)", () => {
  const query = (referenceGroupId: string, adoptGroupId: string, extra: Record<string, unknown> = {}) =>
    ({ ...page, reference_group_id: referenceGroupId, abbreviation: "MAG", adopt_group_id: adoptGroupId, ...extra });

  const buildFiveMemberReference = async () => {
    const group = await createGroup("PRDV Five Ref");
    const members = {
      main: await createFgItem({ sku: `PW110E-${PRDV}`, name: "PRDV FIVE 110", status: "ACTIVE", group_id: group.id, role: "MAIN_BOTTLE" }),
      vial: await createFgItem({ sku: `V2E-${PRDV}`, name: "PRDV FIVE 2", status: "ACTIVE", group_id: group.id, role: "VIAL" }),
      atomizer: await createFgItem({ sku: `A10M-${PRDV}`, name: "PRDV FIVE ATM", status: "ACTIVE", group_id: group.id, role: "ATOMIZER" }),
      singleOne: await createFgItem({ sku: `S1-${PRDV}`, name: "PRDV FIVE S1", status: "ACTIVE", group_id: group.id, role: "SINGLE" }),
      singleTwo: await createFgItem({ sku: `S2-${PRDV}`, name: "PRDV FIVE S2", status: "ACTIVE", group_id: group.id, role: "SINGLE" }),
    };
    return { group, ...members };
  };

  test("the group items fill the rows of their role, the other rows offer a new FG", async () => {
    const ref = await buildFiveMemberReference();
    const adopted = await buildNewLaunchingGroup("PRDV MAGNETISM", [`15GL-${PRDV}`, `PU120E-${PRDV}`, `V2E-MAG-${PRDV}`]);

    const result = await optionsService.listFgOptions(query(ref.group.id, adopted.group.id));

    expect(ResponseProdevFgOptionListSchema.safeParse(result).success).toBe(true);
    const byReference = new Map(result.items.map((row) => [row.reference_sku, row]));
    const main = byReference.get(ref.main.sku)!;
    const vial = byReference.get(ref.vial.sku)!;
    const single = byReference.get(ref.singleOne.sku)!;
    expect(main.kind === "ADOPTED" && main.fg.sku).toBe(`PU120E-${PRDV}`);
    expect(vial.kind === "ADOPTED" && vial.fg.sku).toBe(`V2E-MAG-${PRDV}`);
    expect(single.kind === "ADOPTED" && single.fg.sku).toBe(`15GL-${PRDV}`);
    // Two reference members share SINGLE; the first one takes the item, the second one offers a new FG.
    expect(byReference.get(ref.singleTwo.sku)!.kind).toBe("NEW_FG");
    expect(byReference.get(ref.atomizer.sku)!.kind).toBe("NEW_FG");
    expect(rowsOf(result.items, "NEW_FG").map((row) => row.suggested_sku)).toEqual(["A10M-MAG", "S2-MAG"]);
    expect(rowsOf(result.items, "ADOPTED")).toHaveLength(3);
    expect(result.total).toBe(5);
  });

  test("an ADOPTED row names its reference member and the role of the item", async () => {
    const ref = await buildFiveMemberReference();
    const adopted = await buildNewLaunchingGroup("PRDV Pair", [`PU120E-${PRDV}`]);

    const result = await optionsService.listFgOptions(query(ref.group.id, adopted.group.id));

    const row = rowsOf(result.items, "ADOPTED")[0]!;
    expect(row).toMatchObject({
      reference_item_id: ref.main.id,
      reference_sku: ref.main.sku,
      reference_name: ref.main.name,
      reference_role: "MAIN_BOTTLE",
      suggested_sku: null,
      is_extra: false,
    });
    expect(row.fg).toMatchObject({ item_id: adopted.items[0]!.id, sku: adopted.items[0]!.sku, suggested_role: "MAIN_BOTTLE" });
  });

  test("lets the lowest SKU fill the row and adds another item of the role as an extra row of the same reference", async () => {
    const ref = await buildFiveMemberReference();
    const adopted = await buildNewLaunchingGroup("PRDV Twin", [`PU120F-${PRDV}`, `PU120E-${PRDV}`]);

    const result = await optionsService.listFgOptions(query(ref.group.id, adopted.group.id));

    const mainRows = rowsOf(result.items, "ADOPTED").filter((row) => row.reference_sku === ref.main.sku);
    expect(mainRows.map((row) => [row.fg.sku, row.is_extra])).toEqual([[`PU120E-${PRDV}`, false], [`PU120F-${PRDV}`, true]]);
  });

  test("an item whose role no reference member has gets an ADOPTED row with null reference fields", async () => {
    const group = await createGroup("PRDV Two Ref");
    await createFgItem({ sku: `PW110E-${PRDV}`, name: "PRDV TWO 110", status: "ACTIVE", group_id: group.id, role: "MAIN_BOTTLE" });
    const adopted = await buildNewLaunchingGroup("PRDV Atm Group", [`PU120E-${PRDV}`, `ATM-${PRDV}`], { atomizer: `ATM-${PRDV}` });

    const result = await optionsService.listFgOptions(query(group.id, adopted.group.id));

    const orphan = rowsOf(result.items, "ADOPTED").find((row) => row.fg.sku === `ATM-${PRDV}`)!;
    expect(orphan).toMatchObject({
      reference_item_id: null, reference_sku: null, reference_name: null, reference_role: null, is_extra: false,
    });
    expect(orphan.fg.suggested_role).toBe("ATOMIZER");
    expect(ResponseProdevFgOptionListSchema.safeParse(result).success).toBe(true);
    // The unmatched row comes after the reference rows.
    expect(result.items.at(-1)).toBe(orphan);
  });

  test("returns 404 for an unknown adopted group", async () => {
    const ref = await buildReference();

    await expect(optionsService.listFgOptions(query(ref.group.id, UNKNOWN_ID))).rejects.toMatchObject({ statusCode: 404 });
  });

  test("AC8: returns 400 for a group with an ACTIVE, Trash, Others, or old FG member", async () => {
    const ref = await buildReference();
    const active = await buildNewLaunchingGroup("PRDV Has Active", [itemSku("HA1")]);
    await createFgItem({ sku: itemSku("HA2"), name: "PRDV Has Active", status: "ACTIVE", group_id: active.group.id, role: "SINGLE" });
    const trash = await buildNewLaunchingGroup("PRDV Has Trash", [itemSku("HD1")]);
    await createFgItem({ sku: itemSku("HD2"), name: "PRDV Has Trash", status: "NEW_LAUNCHING", deleted: true, group_id: trash.group.id, role: "SINGLE" });
    const others = await buildNewLaunchingGroup("PRDV Has Others", [itemSku("HO1")]);
    await createFgItem({ sku: itemSku("HO2"), name: "PRDV Has Others", status: "NEW_LAUNCHING", is_others: true, group_id: others.group.id, role: "SINGLE" });
    const old = await buildNewLaunchingGroup("PRDV Has Old", [itemSku("HF1")]);
    const oldFg = await prisma.finishGood.create({
      data: { code: `HF2-${PRDV}`, slug: `hf2-${PRDV}`.toLowerCase(), name: "PRDV Has Old", status: "NEW_LAUNCHING", updated_by: ACTOR },
    });
    await prisma.finishGoodForecastParam.create({ data: { fg_id: oldFg.id, forecast_group_id: old.group.id, forecast_role: "SINGLE" } });

    for (const group of [active.group, trash.group, others.group, old.group]) {
      await expect(optionsService.listFgOptions(query(ref.group.id, group.id))).rejects.toMatchObject({ statusCode: 400 });
    }
  });

  test("returns 400 for a group of 21 items and for an empty group", async () => {
    const ref = await buildReference();
    const big = await createGroup("PRDV Big Adopt");
    await bulkFgItems(21, "NEW_LAUNCHING", "BIG", big.id);
    const empty = await createGroup("PRDV Empty Adopt");

    await expect(optionsService.listFgOptions(query(ref.group.id, big.id))).rejects.toMatchObject({ statusCode: 400 });
    await expect(optionsService.listFgOptions(query(ref.group.id, empty.id))).rejects.toMatchObject({ statusCode: 400 });
  });

  test("returns 409 for a group that a Projection uses", async () => {
    const ref = await buildReference();
    const adopted = await buildNewLaunchingGroup("PRDV Used", [itemSku("US1")]);
    const reference = await createGroup("PRDV Used Ref");
    await prisma.prodevProjection.create({
      data: { forecast_group_id: adopted.group.id, reference_group_id: reference.id, launch_month: 1, launch_year: 2030, horizon: 3, created_by: ACTOR },
    });

    await expect(optionsService.listFgOptions(query(ref.group.id, adopted.group.id))).rejects.toMatchObject({ statusCode: 409 });
  });

  test("D09: the number of database calls does not grow with the group size", async () => {
    const ref = await buildFiveMemberReference();
    const small = await buildNewLaunchingGroup("PRDV Small", [itemSku("SM1")]);
    const large = await buildNewLaunchingGroup("PRDV Large", Array.from({ length: 12 }, (_, index) => itemSku(`LG${index}`)));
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

describe("listAdoptableGroups (BR5, AC8)", () => {
  test("AC8: lists a group of 3 NEW_LAUNCHING items with its member count and the default abbreviation of the lowest SKU", async () => {
    const group = await createGroup("PRDV Magnetism");
    for (const sku of [`PU120E-MAG-${PRDV}`, `15GL-MAG-${PRDV}`, `V2E-MAG-${PRDV}`]) {
      await createFgItem({ sku, name: "PRDV Magnetism", status: "NEW_LAUNCHING", group_id: group.id, role: "SINGLE" });
    }

    const result = await optionsService.listAdoptableGroups({ ...page, search: "PRDV Magnetism" });

    expect(ResponseProdevAdoptableGroupListSchema.safeParse(result).success).toBe(true);
    expect(result.items).toEqual([{ id: group.id, name: "PRDV Magnetism", member_count: 3, default_abbreviation: `MAG-${PRDV}` }]);
    expect(result.total).toBe(1);
  });

  test("gives no default abbreviation when the lowest SKU has no dash", async () => {
    const group = await createGroup("PRDV No Dash");
    await createFgItem({ sku: "AAA" + PRDV, name: "PRDV No Dash", status: "NEW_LAUNCHING", group_id: group.id, role: "SINGLE" });
    await createFgItem({ sku: `ZZZ-MAG-${PRDV}`, name: "PRDV No Dash", status: "NEW_LAUNCHING", group_id: group.id, role: "SINGLE" });

    const result = await optionsService.listAdoptableGroups({ ...page, search: "PRDV No Dash" });

    expect(result.items.map((item) => item.default_abbreviation)).toEqual([null]);
  });

  test("AC8: leaves out a group with an ACTIVE, Trash, Others, or old FG member, or no member", async () => {
    const active = await buildNewLaunchingGroup("PRDV X Active", [itemSku("XA1")]);
    await createFgItem({ sku: itemSku("XA2"), name: "PRDV X Active", status: "ACTIVE", group_id: active.group.id, role: "SINGLE" });
    const trash = await buildNewLaunchingGroup("PRDV X Trash", [itemSku("XD1")]);
    await createFgItem({ sku: itemSku("XD2"), name: "PRDV X Trash", status: "NEW_LAUNCHING", deleted: true, group_id: trash.group.id, role: "SINGLE" });
    const others = await buildNewLaunchingGroup("PRDV X Others", [itemSku("XO1")]);
    await createFgItem({ sku: itemSku("XO2"), name: "PRDV X Others", status: "NEW_LAUNCHING", is_others: true, group_id: others.group.id, role: "SINGLE" });
    const old = await buildNewLaunchingGroup("PRDV X Old", [itemSku("XF1")]);
    const oldFg = await prisma.finishGood.create({
      data: { code: `XF2-${PRDV}`, slug: `xf2-${PRDV}`.toLowerCase(), name: "PRDV X Old", status: "NEW_LAUNCHING", updated_by: ACTOR },
    });
    await prisma.finishGoodForecastParam.create({ data: { fg_id: oldFg.id, forecast_group_id: old.group.id, forecast_role: "SINGLE" } });
    await createGroup("PRDV X Empty");
    const fine = await buildNewLaunchingGroup("PRDV X Fine", [itemSku("XR1")]);

    const result = await optionsService.listAdoptableGroups({ ...page, search: "PRDV X" });

    expect(result.items.map((item) => item.id)).toEqual([fine.group.id]);
    expect(result.total).toBe(1);
  });

  test("lists a group of 20 items and leaves out a group of 21 items", async () => {
    const twenty = await createGroup("PRDV Y Twenty");
    const twentyOne = await createGroup("PRDV Y TwentyOne");
    await bulkFgItems(20, "NEW_LAUNCHING", "TWN", twenty.id);
    await bulkFgItems(21, "NEW_LAUNCHING", "TWO", twentyOne.id);

    const result = await optionsService.listAdoptableGroups({ ...page, search: "PRDV Y" });

    expect(result.items.map((item) => [item.name, item.member_count])).toEqual([["PRDV Y Twenty", 20]]);
  });

  test("AC8: leaves out the group of any Projection, OPEN or FINISHED", async () => {
    const reference = await createGroup("PRDV Z Ref");
    const open = await buildNewLaunchingGroup("PRDV Z Open", [itemSku("ZO1")]);
    const finished = await buildNewLaunchingGroup("PRDV Z Finished", [itemSku("ZF1")]);
    const free = await buildNewLaunchingGroup("PRDV Z Free", [itemSku("ZR1")]);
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
      await buildNewLaunchingGroup(name, [itemSku(`P${name.slice(-3)}`.replace("%", "X"))]);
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

describe("referenceRecipe (BR7, ID7)", () => {
  test("returns the recipe lines of a reference item with units and use_size_calc", async () => {
    const item = await createFgItem({ sku: itemSku("RC1"), name: "PRDV Recipe", status: "ACTIVE" });
    const rm1 = await createRmItem("rc-a");
    const rm2 = await createRmItem("rc-b");
    await setItemRecipe(item.id, [{ component_item_id: rm1.id, quantity: 2.5 }, { component_item_id: rm2.id, quantity: 1, use_size_calc: true }]);

    const result = await optionsService.referenceRecipe(item.id);

    expect(ResponseProdevReferenceRecipeSchema.safeParse(result).success).toBe(true);
    expect(result).toMatchObject({ item_id: item.id, sku: item.sku, name: item.name, item_count: 2 });
    expect(result.items.map((line) => [line.component_item_id, line.quantity, line.use_size_calc])).toEqual([
      [rm1.id, 2.5, false],
      [rm2.id, 1, true],
    ]);
    expect(result.items[0]).toMatchObject({ component_sku: rm1.sku, unit_id: null, unit: "PRDV-UNIT", valid: true, invalid_reason: null });
    expect(result.items[0]!.unit_options?.length).toBeGreaterThan(0);
  });

  test("marks a line whose component left the recipe rules", async () => {
    const item = await createFgItem({ sku: itemSku("RC2"), name: "PRDV Recipe Rules", status: "ACTIVE" });
    const others = await createRmItem("rc-others", { is_others: true });
    const trashed = await createRmItem("rc-trash", { deleted: true });
    await setItemRecipe(item.id, [{ component_item_id: others.id, quantity: 1 }, { component_item_id: trashed.id, quantity: 1 }]);

    const result = await optionsService.referenceRecipe(item.id);

    expect(result.items.map((line) => [line.valid, line.invalid_reason])).toEqual([[false, "OTHERS"], [false, "TRASHED"]]);
  });

  test("returns an empty recipe for a reference item without one", async () => {
    const item = await createFgItem({ sku: itemSku("RC0"), name: "PRDV No Recipe", status: "ACTIVE" });

    const result = await optionsService.referenceRecipe(item.id);

    expect(result.items).toEqual([]);
    expect(result.item_count).toBe(0);
  });

  test("ID7: refuses a reference recipe over 100 lines with a 400 that names the count", async () => {
    const item = await createFgItem({ sku: itemSku("RC101"), name: "PRDV Big Recipe", status: "ACTIVE" });
    const [category, unit] = [await prisma.itemCategory.findFirstOrThrow({ where: { slug: "prdv-item-cat" } }), await prisma.unit.findFirstOrThrow({ where: { slug: "prdv-item-unit" } })];
    const components = await prisma.item.createManyAndReturn({
      data: Array.from({ length: 101 }, (_, index) => ({
        sku: `${PRDV}-BULK-${index}`, type: "RM" as const, name: `${PRDV} bulk ${index}`, category_id: category.id, unit_id: unit.id, updated_by: ACTOR,
      })),
      select: { id: true },
    });
    await setItemRecipe(item.id, components.map((component) => ({ component_item_id: component.id, quantity: 1 })));

    await expect(optionsService.referenceRecipe(item.id)).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining("101"),
    });
  });

  test("returns 404 for an unknown, Trash, DISCONTINUE, NEW_LAUNCHING, or RM item", async () => {
    const trash = await createFgItem({ sku: itemSku("RCD"), name: "PRDV Trash Recipe", status: "ACTIVE", deleted: true });
    const discontinued = await createFgItem({ sku: itemSku("RCX"), name: "PRDV Discontinued Recipe", status: "DISCONTINUE" });
    const launching = await createFgItem({ sku: itemSku("RCL"), name: "PRDV Launching Recipe", status: "NEW_LAUNCHING" });
    const rm = await createRmItem("rc-rm");

    for (const id of [UNKNOWN_ID, trash.id, discontinued.id, launching.id, rm.id]) {
      await expect(optionsService.referenceRecipe(id)).rejects.toMatchObject({ statusCode: 404 });
    }
  });
});

describe("listComponentOptions (the production recipe lookup rule)", () => {
  test("shows live RM items and bought FG items, hides Others and Trash items, and searches by SKU or name", async () => {
    const plain = await createRmItem("opt-plain");
    await createRmItem("opt-others", { is_others: true });
    await createRmItem("opt-deleted", { deleted: true });
    const bought = await createFgItem({ sku: itemSku("OPTB"), name: "PRDV Bought FG", status: "ACTIVE", plan_purchase: true });
    await createFgItem({ sku: itemSku("OPTN"), name: "PRDV Not Bought FG", status: "ACTIVE", plan_purchase: false });

    const all = await optionsService.listComponentOptions({ ...page, search: PRDV });
    const bySku = await optionsService.listComponentOptions({ ...page, search: "prdv-rm-opt-pl" });

    expect(ResponseProdevComponentOptionListSchema.safeParse(all).success).toBe(true);
    expect(all.items.map((item) => item.item_id).sort()).toEqual([plain.id, bought.id].sort());
    expect(all.items.find((item) => item.item_id === plain.id)).toMatchObject({ sku: plain.sku, unit: "PRDV-UNIT", type: "RM" });
    expect(all.items.every((item) => (item.unit_options?.length ?? 0) > 0)).toBe(true);
    expect(bySku.items.map((item) => item.item_id)).toEqual([plain.id]);
  });

  test("gives the same rows, order, total, and unit options as the production recipe lookup", async () => {
    for (const suffix of ["pg1", "pg2", "pg3"]) await createRmItem(suffix);
    await createRmItem("pg-others", { is_others: true });
    await createFgItem({ sku: itemSku("PGB"), name: "PRDV Bought Paged", status: "ACTIVE", plan_purchase: true });

    const mine = await optionsService.listComponentOptions({ page: 2, take: 2, search: PRDV });
    const production = await prisma.$transaction((tx) => findRecipeComponents(tx, { page: 2, take: 2, search: PRDV }));

    expect(mine.items).toEqual(production.items);
    expect(mine.total).toBe(production.total);
    expect(mine.total).toBe(4);
  });
});
