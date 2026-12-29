import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { loadApprovers, viewSignOff } from "../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { cleanupProdev } from "../../prodev/prodev.fixtures.js";
import { markLegacyUnits } from "../../fixtures/recommendation-units.js";
import {
  PERIOD, approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, deleteSignature, setQuantity, signMaker, uploadSignature,
} from "./sign-off.fixtures.js";

// The view and the approvers of a sign-off. The old sign and revoke functions were removed (purchase-estimate BR14, L234): the
// `signMaker` fixture writes the MAKER row that the sign wrote, so the view tests keep their setup.
spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

const FFO: SignOffUnit = { scope: "RM_GROUP", group: "FFO", ...PERIOD };
const LOCAL: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...PERIOD };
const DISCONTINUE: SignOffUnit = { scope: "DISCONTINUE", ...PERIOD };
const IMPORT: SignOffUnit = { scope: "RM_GROUP", group: "FP_IMPORT", ...PERIOD };

async function cleanup() {
  await cleanupSignOff();
  await cleanupProdev();
}
beforeEach(async () => {
  await cleanup();
  await markLegacyUnits([FFO, LOCAL, DISCONTINUE, IMPORT]);
});
afterAll(cleanup);

const currentFingerprint = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).fingerprint;
const sign = async (unit: SignOffUnit, signer: { actor: { id: string; email: string } }, fingerprint?: string) =>
  signMaker(unit, fingerprint ?? (await currentFingerprint(unit)), signer.actor);

async function seedFfoUnit(count = 3) {
  const ids: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const rm = await createItemRm(`F${i}`, "FFO");
    ids.push((await createWorkOrder(rm.id, 10 + i)).id);
  }
  return ids;
}

describe("view (BR5, BR9, BR10)", () => {
  test("an unsigned unit shows UNSIGNED with the current fingerprint (AC18)", async () => {
    await seedFfoUnit();

    const view = await viewSignOff(prisma, FFO);

    expect(view).toMatchObject({ status: "UNSIGNED", signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [] });
    expect(view.fingerprint).toBe(await currentFingerprint(FFO));
  });

  test("AC14: a WO change makes the sign-off STALE with no signer; the old quantity makes it VALID again", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    const [woId] = await seedFfoUnit();
    await sign(FFO, a);
    const signed = (await viewSignOff(prisma, FFO)).fingerprint;
    const original = (await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: woId! } })).quantity.toNumber();

    await setQuantity(woId!, 999);
    const stale = await viewSignOff(prisma, FFO);
    await setQuantity(woId!, original);
    const restored = await viewSignOff(prisma, FFO);

    expect(stale).toMatchObject({ status: "STALE", signer_name: null, signer_email: null, signature_url: null, signed_at: null });
    expect(stale.fingerprint).not.toBe(signed);
    expect(restored).toMatchObject({ status: "VALID", signer_email: a.email });
  });

  test("AC16: an approval keeps the sign-off VALID and shows the approver", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    const c = await createSigner("ApproverC", { signature: true });
    const [woId] = await seedFfoUnit();
    await sign(FFO, a);

    await approve(woId!, c);
    const view = await viewSignOff(prisma, FFO);

    expect(view.status).toBe("VALID");
    expect(view.approvers.map((approver) => approver.email)).toEqual([c.email]);
  });

  test("AC7: a later upload of the signer does not change the stored image", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    await seedFfoUnit();
    await sign(FFO, a);

    await uploadSignature(a, "signatures/new-s2.webp");

    expect((await viewSignOff(prisma, FFO)).signature_url).toBe(`https://cdn.test/${a.signatureKey}`);
  });

  test("BR5: deleting the signature of the signer keeps the stored image", async () => {
    const a = await createSigner("PlannerA", { signature: true });
    await seedFfoUnit();
    await sign(FFO, a);

    await deleteSignature(a);

    expect((await viewSignOff(prisma, FFO)).signature_url).toBe(`https://cdn.test/${a.signatureKey}`);
  });
});

describe("approvers (BR10, BR14, BR15)", () => {
  test("AC24 and AC33: one approver per account, the latest approval each, with name, image, and time", async () => {
    const c = await createSigner("ApproverC", { signature: true });
    const d = await createSigner("ApproverD");
    const ids = await seedFfoUnit(4);
    const first = await approve(ids[0]!, c);
    await Bun.sleep(5);
    const latest = await approve(ids[1]!, c);
    await approve(ids[2]!, c);
    const dApproval = await approve(ids[3]!, d);
    await prisma.rMWorkOrder.update({ where: { id: ids[2]! }, data: { approved_at: first.approved_at } });
    await prisma.rMWorkOrder.update({ where: { id: ids[1]! }, data: { approved_at: new Date(latest.approved_at!.getTime() + 60_000) } });

    const approvers = await loadApprovers(prisma, ids);

    expect(approvers).toHaveLength(2);
    const forC = approvers.find((approver) => approver.email === c.email)!;
    expect(forC).toMatchObject({ name: c.name, signature_url: `https://cdn.test/${c.signatureKey}` });
    expect(forC.approved_at.getTime()).toBe(latest.approved_at!.getTime() + 60_000);
    expect(approvers.find((approver) => approver.email === d.email)).toMatchObject({ name: d.name, signature_url: null });
    expect(approvers.find((approver) => approver.email === d.email)?.approved_at.getTime()).toBe(dApproval.approved_at!.getTime());
  });

  test("AC25: DRAFT WOs give no approver", async () => {
    const ids = await seedFfoUnit(2);

    expect(await loadApprovers(prisma, ids)).toEqual([]);
  });

  test("AC23 and BR14: a WO approved before the release has no snapshot; the name comes from the user, then the email", async () => {
    const c = await createSigner("ApproverC", { signature: true });
    const ids = await seedFfoUnit(2);
    await prisma.rMWorkOrder.update({ where: { id: ids[0]! }, data: { status: "APPROVED", approved_by: c.email, approved_at: new Date() } });
    await prisma.rMWorkOrder.update({ where: { id: ids[1]! }, data: { status: "APPROVED", approved_by: "gone@wosg.test", approved_at: new Date() } });

    const approvers = await loadApprovers(prisma, ids);

    expect(approvers.find((approver) => approver.email === c.email)).toMatchObject({ name: c.name, signature_url: null });
    expect(approvers.find((approver) => approver.email === "gone@wosg.test")).toMatchObject({ name: "gone@wosg.test", signature_url: null });
  });

  test("AC8: a deleted signature of the approver still shows the stored image", async () => {
    const c = await createSigner("ApproverC", { signature: true });
    const ids = await seedFfoUnit(1);
    await approve(ids[0]!, c);

    await deleteSignature(c);

    expect((await loadApprovers(prisma, ids))[0]?.signature_url).toBe(`https://cdn.test/${c.signatureKey}`);
  });

  test("an empty id list gives no approver and no query error", async () => {
    expect(await loadApprovers(prisma, [])).toEqual([]);
  });
});
