import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { computeUnitStage } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { correctionTuple, fingerprintOf, loadUnitContent, workOrderTuple, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { signOff, viewSignOff } from "../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { cleanupProdev, createRm as createProdevRm, createRmItem } from "../../prodev/prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { PERIOD, cleanupSignOff, createItemRm, createRm, createSigner, createWorkOrder, setQuantity } from "./sign-off.fixtures.js";

// S3b-1 (BR3, BR14): the fingerprint of an RM_GROUP unit hashes item Work Orders only. Old RM Work Orders, and the sign-offs
// that were stored over them, no longer lock anything. S9a does the same for the Prodev and Discontinue units (BR18).
const LOCAL: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };

async function cleanup() {
  await cleanupSignOff();
  await cleanupProdev();
}
beforeEach(cleanup);
afterAll(cleanup);

describe("AC5: the sign of the unit covers the item Work Order only", () => {
  test("the maker sign stores the fingerprint of R1's Work Order; a change of the old Work Order leaves the sign-off VALID", async () => {
    const maker = await createSigner("MakerI", { signature: true });
    const item = await createItemRm("IK1", "FP_LOCAL");
    const old = await createRm("IK1O", "FP_LOCAL");
    const itemWo = await createWorkOrder(item.id, 10);
    const oldWo = await createWorkOrder(old.id, 99);

    const view = await signOff(prisma, LOCAL, (await loadUnitContent(prisma, LOCAL)).fingerprint, maker.actor);
    await setQuantity(oldWo.id, 120);

    expect(view.fingerprint).toBe(fingerprintOf([workOrderTuple(itemWo.id, item.id, 10)]));
    expect(await viewSignOff(prisma, LOCAL)).toMatchObject({ status: "VALID", signer_email: maker.email });
    expect((await computeUnitStage(prisma, LOCAL)).stage).toBe("DIAJUKAN");
  });

  test("a change of the item Work Order makes the sign-off STALE and the stage DRAFT", async () => {
    const maker = await createSigner("MakerI", { signature: true });
    const item = await createItemRm("IK2", "FP_LOCAL");
    const itemWo = await createWorkOrder(item.id, 10);
    await signOff(prisma, LOCAL, (await loadUnitContent(prisma, LOCAL)).fingerprint, maker.actor);

    await setQuantity(itemWo.id, 11);

    expect(await viewSignOff(prisma, LOCAL)).toMatchObject({ status: "STALE" });
    expect((await computeUnitStage(prisma, LOCAL)).stage).toBe("DRAFT");
  });
});

describe("AC18: a sign-off stored before the migration reads STALE", () => {
  test("an active maker sign-off over an old Work Order is STALE and the stage is DRAFT, with an item Work Order in the unit or none", async () => {
    const maker = await createSigner("MakerO", { signature: true });
    const old = await createRm("IK3O", "FP_LOCAL");
    const oldWo = await createWorkOrder(old.id, 100);
    // The row as the old code stored it: the fingerprint of the old tuple ["wo", id, rm_id, quantity].
    await prisma.recommendationSignOff.create({
      data: {
        scope: "RM_GROUP", month: PERIOD.month, year: PERIOD.year, planning_group: "FP_LOCAL", role: "MAKER",
        fingerprint: fingerprintOf([workOrderTuple(oldWo.id, old.id, new Prisma.Decimal(100))]),
        signer_account_id: maker.accountId, signer_email: maker.email, signer_name: maker.name,
      },
    });

    expect(await viewSignOff(prisma, LOCAL)).toMatchObject({ status: "STALE" });
    expect((await computeUnitStage(prisma, LOCAL)).stage).toBe("DRAFT");

    await createWorkOrder((await createItemRm("IK3", "FP_LOCAL")).id, 5);

    expect(await viewSignOff(prisma, LOCAL)).toMatchObject({ status: "STALE" });
    expect((await computeUnitStage(prisma, LOCAL)).stage).toBe("DRAFT");
  });
});

// S9a BR18, AC24: the Prodev and Discontinue units hash item Work Orders only. An old `rm_id` row never enters the fingerprint,
// and the migration ends no sign-off.
describe("AC24: a Prodev sign-off hashes item Work Orders (BR18)", () => {
  test("the fingerprint holds the item Work Order, and a General item Work Order of the month does not move it", async () => {
    const maker = await createSigner("MakerP", { signature: true });
    const component = await createRmItem("ik4");
    const { projection } = await seedProjection("Ik4", [{ key: "IK4", bom: [{ component, quantity: 1 }] }]);
    const wo = await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 100 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, month: LAUNCH.month, year: LAUNCH.year };
    await signOff(prisma, unit, (await loadUnitContent(prisma, unit)).fingerprint, maker.actor);

    await createWorkOrder((await createItemRm("IK4", "FP_LOCAL")).id, 5, { period: { month: LAUNCH.month, year: LAUNCH.year } });

    expect((await loadUnitContent(prisma, unit)).fingerprint).toBe(fingerprintOf([workOrderTuple(wo.id, component.id, 100)]));
    expect(await viewSignOff(prisma, unit)).toMatchObject({ status: "VALID" });
    expect((await computeUnitStage(prisma, unit)).stage).toBe("DIAJUKAN");
  });

  test("a quantity change of the item Work Order turns the sign-off STALE and the stage DRAFT", async () => {
    const maker = await createSigner("MakerQ", { signature: true });
    const component = await createRmItem("ik5");
    const { projection } = await seedProjection("Ik5", [{ key: "IK5", bom: [{ component, quantity: 1 }] }]);
    const wo = await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 100 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, month: LAUNCH.month, year: LAUNCH.year };
    await signOff(prisma, unit, (await loadUnitContent(prisma, unit)).fingerprint, maker.actor);

    await setQuantity(wo.id, 110);

    expect(await viewSignOff(prisma, unit)).toMatchObject({ status: "STALE" });
    expect((await computeUnitStage(prisma, unit)).stage).toBe("DRAFT");
  });

  test("an old Work Order with rm_id is not hashed, and a correction counts by item id", async () => {
    const component = await createRmItem("ik6");
    const oldRm = await createProdevRm("ik6o");
    const { projection } = await seedProjection("Ik6", [{ key: "IK6", bom: [{ component, quantity: 1 }] }]);
    const wo = await createProdevWorkOrder({ itemId: component.id, projectionId: projection.id, quantity: 100 });
    await createProdevWorkOrder({ rmId: oldRm.id, projectionId: projection.id, quantity: 7 });
    await prisma.prodevRecommendationCorrection.create({
      data: { projection_id: projection.id, item_id: component.id, item_type: "RM", quantity: 150, reason: "x", created_by: "ik@test.local" },
    });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, month: LAUNCH.month, year: LAUNCH.year };

    expect((await loadUnitContent(prisma, unit)).fingerprint).toBe(
      fingerprintOf([workOrderTuple(wo.id, component.id, 100), correctionTuple(component.id, 150, "x")]),
    );
  });

  test("a DISCONTINUE unit hashes item Work Orders only; an old rm_id row does not move the fingerprint", async () => {
    const unit: SignOffUnit = { scope: "DISCONTINUE", month: 4, year: 2038 };
    const component = await createRmItem("ik7");
    const oldRm = await createProdevRm("ik7o");
    const itemWo = await prisma.rMWorkOrder.create({
      data: { item_id: component.id, item_type: "RM", source: "DISCONTINUE", month: 4, year: 2038, quantity: 12, created_by: "ik@test.local" },
    });
    const before = (await loadUnitContent(prisma, unit)).fingerprint;

    await prisma.rMWorkOrder.create({ data: { rm_id: oldRm.id, source: "DISCONTINUE", month: 4, year: 2038, quantity: 9, created_by: "ik@test.local" } });

    expect((await loadUnitContent(prisma, unit)).fingerprint).toBe(before);
    expect(before).toBe(fingerprintOf([workOrderTuple(itemWo.id, component.id, 12)]));
  });
});
