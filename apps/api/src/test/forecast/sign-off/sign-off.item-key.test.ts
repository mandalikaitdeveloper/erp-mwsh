import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { computeUnitStage } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { fingerprintOf, loadUnitContent, workOrderTuple, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { signOff, viewSignOff } from "../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { cleanupProdev, createRm as createProdevRm } from "../../prodev/prodev.fixtures.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { PERIOD, cleanupSignOff, createItemRm, createRm, createSigner, createWorkOrder, setQuantity } from "./sign-off.fixtures.js";

// S3b-1 (BR3, BR14): the fingerprint of an RM_GROUP unit hashes item Work Orders only. Old RM Work Orders, and the sign-offs
// that were stored over them, no longer lock anything. Prodev and Discontinue units keep their old key until S9.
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

describe("AC19: a Prodev sign-off keeps rm_id and stays VALID", () => {
  test("an item Work Order in the same month does not move the Prodev fingerprint", async () => {
    const maker = await createSigner("MakerP", { signature: true });
    const rm = await createProdevRm("ik4");
    const { projection } = await seedProjection("Ik4", [{ key: "IK4", bom: [{ rm, quantity: 1 }] }]);
    const wo = await createProdevWorkOrder({ rmId: rm.id, projectionId: projection.id, quantity: 100 });
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, month: LAUNCH.month, year: LAUNCH.year };
    await signOff(prisma, unit, (await loadUnitContent(prisma, unit)).fingerprint, maker.actor);

    await createWorkOrder((await createItemRm("IK4", "FP_LOCAL")).id, 5, { period: { month: LAUNCH.month, year: LAUNCH.year } });

    expect((await loadUnitContent(prisma, unit)).fingerprint).toBe(fingerprintOf([workOrderTuple(wo.id, rm.id, 100)]));
    expect(await viewSignOff(prisma, unit)).toMatchObject({ status: "VALID" });
    expect((await computeUnitStage(prisma, unit)).stage).toBe("DIAJUKAN");
  });
});
