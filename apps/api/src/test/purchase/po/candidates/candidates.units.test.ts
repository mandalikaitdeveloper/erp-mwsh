import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { ResponsePurchaseRmCandidateBucketSchema } from "@erp/shared/purchase/po/candidates/candidates.schema";
import { ResponseApproversSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { cleanupProdev, createRm as createProdevRm } from "../../../prodev/prodev.fixtures.js";
import { createProdevWorkOrder, seedProjection } from "../../../prodev/prodev.seed.js";
import {
  PERIOD, approve, cleanupSignOff, createItemRm, createRm, createSigner, createWorkOrder, releaseUnitsOf, submitUnitsOf, cleanupUnitFixtures, type SignerFixture,
} from "../../../forecast/sign-off/sign-off.fixtures.js";
import { cleanupActivity, dataOf, getJson, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);

// BR24, BR30, AC38, AC50: the candidates list hides the WOs of DRAFT units (legacy WOs stay); the approvers response
// carries units[] and the approver sign-off of the main group, and never a name, signature, or approval of a DRAFT unit.
const BASE = "/api/app/purchase/po/candidates";
const QUERY = `month=${PERIOD.month}&year=${PERIOD.year}`;
const READ = ["purchase:po:fragrance:read"];
const READ_AND_APPROVE = [...READ, "purchase:po:fragrance:candidate-approve"];

let reader: SignerFixture;
let planner: SignerFixture;
let legacyApprover: SignerFixture;
let leakApprover: SignerFixture;
async function cleanup() {
  await cleanupActivity();
  await prisma.supplierMaterial.deleteMany({ where: { raw_material: { slug: { startsWith: "prdv-" } } } });
  await cleanupUnitFixtures();
  await cleanupSignOff();
  await cleanupProdev();
}
beforeEach(async () => {
  await cleanup();
  reader = await createSigner("ReaderU");
  planner = await createSigner("PlannerU", { signature: true });
  legacyApprover = await createSigner("LegacyD", { signature: true });
  leakApprover = await createSigner("LeakE", { signature: true });
});
afterAll(cleanup);

let counter = 0;
// The list shows old RM Work Orders (the Purchase candidate endpoints stay on RM until S4, BR15), but a unit holds item Work
// Orders only (BR3, BR14). So each call makes an old Work Order for the list and an item Work Order of the same unit for the
// unit content (stage, count, staleness). The result is the old Work Order, with the id of its item twin.
async function ffoWorkOrder(options: { approver?: SignerFixture } = {}) {
  counter += 1;
  const rm = await createRm(`UN${counter}`, "FFO");
  const item = await createItemRm(`UI${counter}`, "FFO");
  const wo = await createWorkOrder(rm.id, 100);
  const twin = await createWorkOrder(item.id, 100);
  if (options.approver) await approve(twin.id, options.approver);
  const listed = options.approver ? await approve(wo.id, options.approver) : wo;
  return Object.assign(listed, { itemWorkOrderId: twin.id });
}
const list = async (perms = READ) => getJson(`${BASE}/fragrance?${QUERY}`, await tokenFor(reader, perms));
const approvers = async (perms = READ) => getJson(`${BASE}/fragrance/approvers?${QUERY}`, await tokenFor(reader, perms));
const parsedApprovers = async (perms = READ) => ResponseApproversSchema.parse(await dataOf(await approvers(perms)));
const listedIds = async () => (await dataOf<Array<{ work_order_id: number }>>(await list())).map((row) => row.work_order_id).sort();

describe("AC38: a DRAFT unit is hidden", () => {
  test("3 DRAFT WOs of FFO with no maker sign-off are not listed; the unit shows label, stage, and WO count only", async () => {
    await ffoWorkOrder();
    await ffoWorkOrder();
    await ffoWorkOrder();

    const res = await list();
    const data = await parsedApprovers();

    expect(res.status).toBe(200);
    expect(await dataOf<unknown[]>(res)).toHaveLength(0);
    expect(data.units).toEqual([{ kind: "RM_GROUP", key: "FFO", label: "FFO Juli 2037", stage: "DRAFT", wo_count: 3 }]);
    expect(data.approvers).toEqual([]);
    expect(data.approver_sign_off).toBeNull();
  });

  test("a DIAJUKAN unit lists its WOs; a stale maker row (quantity changed) hides them again (A8)", async () => {
    const wo = await ffoWorkOrder();
    await submitUnitsOf([wo.id]);
    expect(await listedIds()).toEqual([wo.id]);

    // The content of the unit is its item Work Orders: a change of the item twin makes the maker row stale.
    await prisma.rMWorkOrder.update({ where: { id: wo.itemWorkOrderId }, data: { quantity: 101, version: { increment: 1 } } });

    expect(await listedIds()).toEqual([]);
    expect((await parsedApprovers()).units[0]).toMatchObject({ stage: "DRAFT" });
  });
});

describe("AC50 and the BR24 leak case", () => {
  test("a legacy WO is listed and its approver shown; a non-legacy WO of the DRAFT unit and its approver are not in the response", async () => {
    const legacy = await ffoWorkOrder({ approver: legacyApprover });
    const released = (await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).released_at;
    await prisma.rMWorkOrder.update({ where: { id: legacy.id }, data: { approved_at: new Date(released.getTime() - 86_400_000) } });
    const fresh = await ffoWorkOrder({ approver: leakApprover });

    const res = await approvers();
    const body = JSON.stringify(await res.clone().json());
    const data = ResponseApproversSchema.parse(await dataOf(res));

    expect(await listedIds()).toEqual([legacy.id]);
    expect(data.approvers.map((row) => row.email)).toEqual([legacyApprover.email]);
    expect(body).not.toContain(leakApprover.email);
    expect(body).not.toContain(leakApprover.name);
    expect(body).not.toContain(leakApprover.signatureKey as string);
    expect(body).not.toContain(planner.email);
    expect(data.units).toHaveLength(1);
    expect(data.units[0]).toEqual(expect.objectContaining({ stage: "DRAFT", wo_count: 2 }));
    expect(Object.keys(data.units[0]!).sort()).toEqual(["key", "kind", "label", "stage", "wo_count"]);
    expect(fresh.id).not.toBe(legacy.id);
  });
});

describe("units[] per stage", () => {
  test("DIAJUKAN: approved_count, all_approved, and the can_sign hint follow the actor key", async () => {
    const approved = await ffoWorkOrder({ approver: legacyApprover });
    const open = await ffoWorkOrder();
    await submitUnitsOf([approved.id, open.id]);

    const partial = await parsedApprovers(READ_AND_APPROVE);
    expect(partial.units[0]).toMatchObject({ stage: "DIAJUKAN", wo_count: 2, approved_count: 1, all_approved: false, can_sign: false, can_revoke: false });
    expect(partial.approver_sign_off).toBeNull();

    await approve(open.id, leakApprover);
    await approve(open.itemWorkOrderId, leakApprover);
    await submitUnitsOf([approved.id, open.id]);
    expect((await parsedApprovers(READ_AND_APPROVE)).units[0]).toMatchObject({ approved_count: 2, all_approved: true, can_sign: true, can_revoke: false });
    expect((await parsedApprovers(READ)).units[0]).toMatchObject({ all_approved: true, can_sign: false });
  });

  test("DIRILIS: approver_sign_off of the main group is set, can_revoke follows the key", async () => {
    const wo = await ffoWorkOrder({ approver: legacyApprover });
    await releaseUnitsOf([wo.id]);

    const withKey = await parsedApprovers(READ_AND_APPROVE);
    expect(withKey.approver_sign_off).toMatchObject({ signer_name: "Unit Fixture" });
    expect(withKey.units[0]).toMatchObject({ stage: "DIRILIS", can_revoke: true, can_sign: false });
    expect((await parsedApprovers(READ)).units[0]).toMatchObject({ can_revoke: false });
  });

  test("Discontinue and Prodev units of the category appear next to the main group", async () => {
    const rm = await createRm("UND", "FFO");
    const discontinue = await approve((await createWorkOrder(rm.id, 20, { source: "DISCONTINUE" })).id, legacyApprover);
    const prodevRm = await createProdevRm("un-p1");
    await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: prodevRm.id } });
    const link = await prisma.supplierMaterial.findFirstOrThrow({ where: { raw_material_id: rm.id, is_preferred: true } });
    await prisma.supplierMaterial.create({ data: { raw_material_id: prodevRm.id, supplier_id: link.supplier_id, currency: "IDR", unit_price: 1, min_buy: 1, lead_time: 1, is_preferred: true } });
    const { projection } = await seedProjection("UNP", [{ key: "UNP", bom: [{ rm: prodevRm, quantity: 1 }] }]);
    const prodevWo = await createProdevWorkOrder({ rmId: prodevRm.id, projectionId: projection.id, quantity: 10, month: PERIOD.month, year: PERIOD.year });
    await submitUnitsOf([discontinue.id, prodevWo.id]);

    const data = await parsedApprovers();

    expect(data.units.map((unit) => unit.kind).sort()).toEqual(["DISCONTINUE", "PRODEV"]);
    expect(data.units.find((unit) => unit.kind === "DISCONTINUE")).toMatchObject({ label: "Discontinue Juli 2037", stage: "DIAJUKAN", wo_count: 1 });
    expect(data.units.find((unit) => unit.kind === "PRODEV")).toMatchObject({ key: projection.id, stage: "DIAJUKAN" });
    expect(data.units.find((unit) => unit.kind === "DISCONTINUE")?.key).toBe("DISCONTINUE");
  });
});

describe("units[].key is the natural key (api.md)", () => {
  test("an FP_LOCAL unit of the local category has the key FP_LOCAL, not the internal map key", async () => {
    const rm = await createRm("UNL", "FP_LOCAL");
    const wo = await approve((await createWorkOrder(rm.id, 10)).id, legacyApprover);
    await submitUnitsOf([wo.id]);

    const res = await getJson(`${BASE}/general/local/approvers?${QUERY}`, await tokenFor(reader, ["purchase:po:local:read"]));
    const data = ResponseApproversSchema.parse(await dataOf(res));

    expect(data.units).toHaveLength(1);
    expect(data.units[0]).toMatchObject({ kind: "RM_GROUP", key: "FP_LOCAL", label: "FP Local Juli 2037", stage: "DIAJUKAN" });
  });
});

describe("work_order_released per bucket row (BR28, BR30, AC48)", () => {
  const rows = async () => ResponsePurchaseRmCandidateBucketSchema.array().parse(await dataOf(await list()));

  test("a DIRILIS unit gives true; a DIAJUKAN unit gives false", async () => {
    const released = await ffoWorkOrder({ approver: legacyApprover });
    await releaseUnitsOf([released.id]);
    expect((await rows()).find((row) => row.work_order_id === released.id)?.work_order_released).toBe(true);

    await submitUnitsOf([released.id]);
    expect((await rows()).find((row) => row.work_order_id === released.id)?.work_order_released).toBe(false);
  });

  test("AC48: a legacy WO in a DRAFT unit is listed and true, and a non-legacy WO of that unit stays hidden", async () => {
    const legacy = await ffoWorkOrder({ approver: legacyApprover });
    const released = (await prisma.recommendationReleaseSetting.findUniqueOrThrow({ where: { id: 1 } })).released_at;
    await prisma.rMWorkOrder.update({ where: { id: legacy.id }, data: { approved_at: new Date(released.getTime() - 86_400_000) } });
    await ffoWorkOrder({ approver: leakApprover });

    const listed = await rows();

    expect(listed.map((row) => [row.work_order_id, row.work_order_released])).toEqual([[legacy.id, true]]);
  });
});

describe("the 500-row cap counts visible WOs only (D10, BR24)", () => {
  test("more than 500 hidden DRAFT WOs ahead of a DIRILIS WO: the DIRILIS WO is listed, and no hidden WO is", async () => {
    const releasedRm = await createRm("CAPZ", "FFO");
    await prisma.rawMaterial.update({ where: { id: releasedRm.id }, data: { name: "ZZZ last by name" } });
    const link = await prisma.supplierMaterial.findFirstOrThrow({ where: { raw_material_id: releasedRm.id, is_preferred: true } });
    const ids = Array.from({ length: 510 }, (_, index) => `wosg-cap-${String(index).padStart(4, "0")}`);
    await prisma.rawMaterial.createMany({ data: ids.map((id) => ({ id, slug: id, barcode: id.toUpperCase(), name: `AAA ${id}`, is_others: false })) });
    await prisma.supplierMaterial.createMany({ data: ids.map((id) => ({ raw_material_id: id, supplier_id: link.supplier_id, currency: "IDR" as const, unit_price: 1000, is_preferred: true })) });
    await prisma.rMWorkOrder.createMany({ data: ids.map((id) => ({ rm_id: id, month: PERIOD.month, year: PERIOD.year, quantity: 1, status: "DRAFT" as const, created_by: "wosg.cap@wosg.test" })) });
    // The DIRILIS WO belongs to the Discontinue unit, so the 510 General WOs of the FFO unit stay DRAFT.
    const released = await approve((await createWorkOrder(releasedRm.id, 20, { source: "DISCONTINUE" })).id, legacyApprover);
    await releaseUnitsOf([released.id]);

    const listed = await dataOf<Array<{ work_order_id: number }>>(await list());

    expect(listed.map((row) => row.work_order_id)).toEqual([released.id]);
  });
});
