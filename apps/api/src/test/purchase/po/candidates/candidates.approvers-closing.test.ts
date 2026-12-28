import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import app from "../../../../app.js";
import prisma from "../../../../config/prisma.js";
import * as s3Lib from "../../../../lib/s3.js";
import { encryptAccess } from "../../../../lib/paseto.js";
import { ResponseApproversSchema } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { loadUnitContent, type SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { loadApprovers } from "../../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import * as signOffShared from "../../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { cleanupRecommendationStages, markLegacyUnits, unitShape } from "../../../fixtures/recommendation-units.js";
import {
  approve, cleanupSignOff, createItemRm, createSigner, createWorkOrder, submitUnitsOf, type SignerFixture,
} from "../../../forecast/sign-off/sign-off.fixtures.js";
import { TEST_STAFF_ID } from "../../../setup.js";
import { createPoLine } from "./prodev-source.fixture.js";

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
afterAll(() => mock.restore());

// T48 (recommendation approval be-legacy): the `approvers` read is a collection of the unfinished legacy units (README BR27, R25;
// flow.md → Old endpoints on a new-flow unit; api.md → Legacy endpoints; AC27e, AC28d). A new-flow unit and a finished legacy unit
// give no entry in `approvers` or `units`, and their signer names and signature URLs appear in no field: `sign_off` and
// `approver_sign_off` included. The answer is always 200, never 409. The periods of this file are in 2039.
const EMAIL = "wosg.apprclose@wosg.test";
const BASE = "/api/app/purchase/po/candidates/general/local/approvers";
const SCENARIO = { month: 11, year: 2039 };
const NOT_RELEASED = { month: 12, year: 2039 };
const MAIN: SignOffUnit = { scope: "RM_GROUP", group: "FP_LOCAL", ...SCENARIO };

const tokens = new Map<string, string>();
async function tokenOf(...perms: string[]): Promise<string> {
  const key = perms.join(",");
  const cached = tokens.get(key);
  if (cached) return cached;
  const token = await encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: EMAIL });
  tokens.set(key, token);
  return token;
}
const read = (token: string | null, period = SCENARIO) =>
  app.request(`${BASE}?month=${period.month}&year=${period.year}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

async function cleanup() {
  await prisma.loggingActivity.deleteMany({ where: { email: EMAIL } });
  await cleanupRecommendationStages();
  await cleanupSignOff();
}
beforeEach(cleanup);
afterAll(cleanup);

/** The MAKER and APPROVER rows of a unit, signed against its current content, each with its own signature row (PP4). */
async function signUnit(unit: SignOffUnit, maker: SignerFixture, approver: SignerFixture): Promise<void> {
  await markLegacyUnits([unit]);
  const { fingerprint } = await loadUnitContent(prisma, unit);
  const base = { ...unitShape(unit), fingerprint };
  const makerRow = await prisma.recommendationSignOff.create({
    data: { ...base, role: "MAKER", signer_account_id: maker.accountId, signer_email: maker.email, signer_name: maker.name, user_signature_id: maker.signatureId },
  });
  await prisma.recommendationSignOff.create({
    data: { ...base, role: "APPROVER", maker_sign_off_id: makerRow.id, signer_account_id: approver.accountId, signer_email: approver.email, signer_name: approver.name, user_signature_id: approver.signatureId },
  });
}

/** Signers: the box signers (maker, approver) and the two accounts that approved a WO (shown unit B, filtered unit A). */
async function signers() {
  return {
    maker: await createSigner("BoxMaker", { signature: true }),
    approver: await createSigner("BoxApprover", { signature: true }),
    shown: await createSigner("ApprovedShown", { signature: true }),
    filtered: await createSigner("ApprovedFiltered", { signature: true }),
  };
}

/**
 * Main RM group A (FP_LOCAL) with an APPROVED WO approved by `filtered`, and open legacy unit B (DISCONTINUE, the shown unit)
 * with an APPROVED WO approved by `shown`. Both WOs keep quantity left. Unit A holds the maker and approver rows.
 */
async function scenario() {
  const who = await signers();
  const itemA = await createItemRm("AC1", "FP_LOCAL");
  const itemB = await createItemRm("AC2", "FP_LOCAL");
  const woA = await approve((await createWorkOrder(itemA.id, 100, { period: SCENARIO })).id, who.filtered);
  const woB = await approve((await createWorkOrder(itemB.id, 100, { period: SCENARIO, source: "DISCONTINUE" })).id, who.shown);
  await signUnit(MAIN, who.maker, who.approver);
  await submitUnitsOf([woB.id]);
  return { who, itemA, woA, woB };
}

/** Allocates the whole WO of unit A, so every WO of the legacy unit A is placed and the unit is finished (BR27). */
let lineCounter = 0;
async function finishUnitA(itemId: string, workOrderId: number) {
  const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: itemId, is_preferred: true } });
  lineCounter += 1;
  await createPoLine({ key: `ac27e${lineCounter}`, supplierId: link.supplier_id, currency: "IDR", itemId, allocations: [{ workOrderId, qty: 100 }] });
}

const dataOf = async (res: Response) => ResponseApproversSchema.parse(((await res.json()) as { data: unknown }).data);
const names = (who: Awaited<ReturnType<typeof signers>>) => [who.maker, who.approver];
const leaks = (body: string, who: Awaited<ReturnType<typeof signers>>) =>
  names(who).flatMap((signer) => [signer.name, signer.signatureKey ?? ""]).filter((text) => text !== "" && body.includes(text));

describe("access of the approvers read", () => {
  useApprovalRelease();

  test("401 without a token, 403 without the read key of the category", async () => {
    expect((await read(null)).status).toBe(401);
    expect((await read(await tokenOf("forecast:rm:submit"))).status).toBe(403);
  });
});

describe("N9: 503 before the backfill", () => {
  test("Given approval_released_at is null, then the approvers read answers 503 RECOMMENDATION_NOT_RELEASED", async () => {
    const res = await read(await tokenOf("purchase:po:local:read"), NOT_RELEASED);

    expect(res.status).toBe(503);
    expect(((await res.json()) as { code?: string }).code).toBe("RECOMMENDATION_NOT_RELEASED");
  });
});

describe("AC27e: the approvers collection of unfinished legacy units", () => {
  useApprovalRelease();
  const token = () => tokenOf("purchase:po:local:read");

  test("Given main RM group A and another group B are unfinished legacy units, then both boxes hold the names and the URLs of A, and both units and both approvers show", async () => {
    const { who, woA, woB } = await scenario();
    const both = await prisma.$transaction((tx) => loadApprovers(tx, [woA.id, woB.id]));
    expect(both.map((row) => row.email).sort()).toEqual([who.filtered.email, who.shown.email].sort());

    const res = await read(await token());

    expect(res.status).toBe(200);
    const data = await dataOf(res);
    expect(data.sign_off).toMatchObject({ status: "VALID", signer_name: who.maker.name, signature_url: `https://cdn.test/${who.maker.signatureKey}` });
    expect(data.approver_sign_off).toMatchObject({ signer_name: who.approver.name, signature_url: `https://cdn.test/${who.approver.signatureKey}` });
    expect(data.approvers.map((row) => row.email).sort()).toEqual([who.filtered.email, who.shown.email].sort());
    expect(data.units.map((unit) => unit.key).sort()).toEqual(["DISCONTINUE", "FP_LOCAL"]);
  });

  test("AC27e: Given main group A is a finished legacy unit, then A is absent from approvers and units, no signer of A appears in any field, and the entry of open unit B stays", async () => {
    const { who, itemA, woA, woB } = await scenario();
    await finishUnitA(itemA.id, woA.id);

    const res = await read(await token());

    expect(res.status).toBe(200);
    const body = JSON.stringify(await res.clone().json());
    const data = await dataOf(res);
    expect(data.sign_off).toMatchObject({ status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null });
    expect(data.approver_sign_off).toBeNull();
    expect(data.units.map((unit) => unit.key)).toEqual(["DISCONTINUE"]);
    expect(data.approvers.map((row) => row.email)).toEqual([who.shown.email]);
    expect(leaks(body, who)).toEqual([]);
    expect(body).not.toContain(who.filtered.name);
    expect((await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: woB.id } })).status).toBe("APPROVED");
  });

  test("AC27e: Given main group A is a unit of the new flow with an active MAKER and APPROVER sign-off, then A is absent, no signer name or URL appears in any field, and the approver of its WO is absent", async () => {
    const { who } = await scenario();
    await prisma.recommendationLegacyUnit.deleteMany({ where: unitShape(MAIN) });

    const res = await read(await token());

    expect(res.status).toBe(200);
    const body = JSON.stringify(await res.clone().json());
    const data = await dataOf(res);
    expect(data.sign_off).toMatchObject({ status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null });
    expect(data.approver_sign_off).toBeNull();
    expect(data.units.map((unit) => unit.key)).toEqual(["DISCONTINUE"]);
    expect(data.approvers.map((row) => row.email)).toEqual([who.shown.email]);
    expect(leaks(body, who)).toEqual([]);
    expect(body).not.toContain(who.filtered.name);
  });

  test("AC28d: Given every legacy unit is finished and the token holds candidate-approve and read, then 200 with an empty list", async () => {
    const { itemA, woA, woB } = await scenario();
    await finishUnitA(itemA.id, woA.id);
    const itemB = await prisma.rMWorkOrder.findUniqueOrThrow({ where: { id: woB.id }, select: { item_id: true } });
    await finishUnitA(itemB.item_id as string, woB.id);

    const res = await read(await tokenOf("purchase:po:local:candidate-approve", "purchase:po:local:read"));

    expect(res.status).toBe(200);
    const data = await dataOf(res);
    expect(data.approvers).toEqual([]);
    expect(data.units).toEqual([]);
    expect(data.sign_off.status).toBe("UNSIGNED");
    expect(data.approver_sign_off).toBeNull();
  });
});

describe("one snapshot per read (L1-R1-F4)", () => {
  useApprovalRelease();

  test("AC27e: Given the last allocation closes main group A between the scan of the units and the reads of the approvers and boxes, then the response shows one state: A with both boxes and its approver", async () => {
    const { who, itemA, woA } = await scenario();
    const original = signOffShared.loadApprovers;
    let fired = 0;
    const spy = spyOn(signOffShared, "loadApprovers").mockImplementation(async (...args) => {
      fired += 1;
      // The writer commits on its own connection after the unit scan and before the approver read.
      if (fired === 1) await finishUnitA(itemA.id, woA.id);
      return original(...args);
    });
    try {
      const res = await read(await tokenOf("purchase:po:local:read"));

      expect(fired).toBeGreaterThan(0);
      const data = await dataOf(res);
      // The state before the writer. A response with the approver of A and empty boxes (or the reverse) never existed.
      expect(data.sign_off).toMatchObject({ status: "VALID", signer_name: who.maker.name, signature_url: `https://cdn.test/${who.maker.signatureKey}` });
      expect(data.approver_sign_off).toMatchObject({ signer_name: who.approver.name });
      expect(data.approvers.map((row) => row.email).sort()).toEqual([who.filtered.email, who.shown.email].sort());
      expect(data.units.map((unit) => unit.key).sort()).toEqual(["DISCONTINUE", "FP_LOCAL"]);
    } finally {
      spy.mockRestore();
    }
    // Control: the writer did commit, so the next read shows the state after it.
    const after = await dataOf(await read(await tokenOf("purchase:po:local:read")));
    expect(after.sign_off.status).toBe("UNSIGNED");
    expect(after.units.map((unit) => unit.key)).toEqual(["DISCONTINUE"]);
    expect(after.approvers.map((row) => row.email)).toEqual([who.shown.email]);
  });
});
