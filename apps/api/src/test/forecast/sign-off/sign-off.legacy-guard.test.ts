import { afterAll, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadUnitContent, unitKeyOf, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { lockUnits } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { resolveUnitFlows } from "../../../modules/application/forecast/internal/sign-off/recommendation-legacy-guard.shared.js";
import { revokeSignOff, signOff } from "../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { approverRevoke, approverSignOff, type ApproverActor } from "../../../modules/application/forecast/internal/sign-off/sign-off.approver.shared.js";
import { countingTx } from "../../fixtures/counting-tx.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { markLegacyUnits } from "../../fixtures/recommendation-units.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { createCandidateItem, createPoLine, createSupplier, type PurchaseCategory } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { LAUNCH, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { createSigner, type SignerFixture } from "./sign-off.fixtures.js";
import { cleanupActivity, codeOf, postJson, tokenFor } from "./sign-off.route-helpers.js";
import { cleanupRecommendationFlow, createFlowWorkOrder } from "./recommendation-flow.fixtures.js";

// T13 (be-basis): the legacy closing guard of the four old sign-off functions (README BR20, BR27, AC27c, AC45;
// flow.md → Cutover, Legacy closing). A unit without a legacy row is a new-flow unit: 409 RECOMMENDATION_FLOW_UNIT. A legacy
// unit is finished when every WO has sum(allocated − cancelled) at least equal to its quantity (an over-allocation counts as
// full; a WO of quantity 0 and a unit without a WO count as finished): 409 RECOMMENDATION_LEGACY_CLOSED. Only an unfinished
// legacy unit reaches the old checks.
// The General units of this file are in 2049, far from the periods of the other files.

spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://cdn.test/${key}`);
// One serial process shares s3Lib across files: restore every spy of this file when it ends (L617).
afterAll(() => mock.restore());

const GENERAL_PERIOD = { month: 3, year: 2049 };
const DISCONTINUE_PERIOD = { month: 4, year: 2049 };

async function cleanup() {
  await cleanupActivity();
  await cleanupRecommendationFlow();
}
beforeEach(cleanup);
afterAll(cleanup);
// The release guard runs before the closing guard (L1-R2-F1, BR20, N19): this file tests the closing guard of a released module.
useApprovalRelease();

type Scope = "RM_GROUP" | "PRODEV" | "DISCONTINUE";
type ScopeUnit = { unit: SignOffUnit; itemId: string; supplierId: number; workOrderId: number; key: string };

let keySeq = 0;
const nextKey = (prefix: string) => `${prefix}${(keySeq += 1)}`;

/**
 * One unit of the scope with one APPROVED WO of quantity 10 of a candidate item (a PRDV item with a preferred supplier).
 * A FRAGRANCE supplier puts the General item in the FFO group. No legacy row: the caller marks the unit legacy.
 */
async function seedUnit(scope: Scope, quantity = 10, discontinueMonth = DISCONTINUE_PERIOD.month): Promise<ScopeUnit> {
  const key = nextKey(`lg${scope.slice(0, 2).toLowerCase()}`);
  const category: PurchaseCategory = scope === "RM_GROUP" ? "FRAGRANCE" : "LOCAL";
  const supplier = await createSupplier(key, category);
  const item = await createCandidateItem(key.toUpperCase(), supplier.id);
  if (scope === "PRODEV") {
    const { projection } = await seedProjection(key.toUpperCase(), [{ key: `${key.toUpperCase()}M`, bom: [{ component: item, quantity: 1 }] }]);
    const wo = await createProdevWorkOrder({ itemId: item.id, projectionId: projection.id, quantity, status: "APPROVED" });
    return { unit: { scope: "PRODEV", projectionId: projection.id, ...LAUNCH }, itemId: item.id, supplierId: supplier.id, workOrderId: wo.id, key };
  }
  const period = scope === "RM_GROUP" ? GENERAL_PERIOD : { ...DISCONTINUE_PERIOD, month: discontinueMonth };
  const wo = await createFlowWorkOrder({ itemId: item.id, quantity, ...period, source: scope === "RM_GROUP" ? "GENERAL" : "DISCONTINUE", status: "APPROVED" });
  const unit: SignOffUnit = scope === "RM_GROUP" ? { scope: "RM_GROUP", group: "FFO", ...period } : { scope: "DISCONTINUE", ...period };
  return { unit, itemId: item.id, supplierId: supplier.id, workOrderId: wo.id, key };
}

/** A PO line that allocates `qty` of the WO (and cancels `cancelledQty` of it). */
const allocate = (seeded: ScopeUnit, qty: number, cancelledQty = 0) =>
  createPoLine({ key: nextKey(`${seeded.key}po`), supplierId: seeded.supplierId, currency: "IDR", itemId: seeded.itemId, allocations: [{ workOrderId: seeded.workOrderId, qty, cancelledQty }] });

const fingerprint = async (unit: SignOffUnit) => (await loadUnitContent(prisma, unit)).fingerprint;

const approverOf = (signer: SignerFixture): ApproverActor => ({
  ...signer.actor,
  perms: [PERMISSIONS.purchase.fragranceCandidateApprove, PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.importCandidateApprove],
  is_system: false,
});

const activeRows = (unit: SignOffUnit) =>
  prisma.recommendationSignOff.findMany({ where: { scope: unit.scope, month: unit.month, year: unit.year, ended_at: null }, orderBy: { seq: "asc" } });

const FLOW_UNIT = { statusCode: 409, code: "RECOMMENDATION_FLOW_UNIT" };
const LEGACY_CLOSED = { statusCode: 409, code: "RECOMMENDATION_LEGACY_CLOSED" };

// Each old function: the state it needs to work, and the call. A refused call writes nothing.
type Signers = { maker: SignerFixture; approver: SignerFixture };
type OldFunction = {
  name: string;
  /** Brings an unfinished legacy unit to the state the call needs (rows written through the old functions). */
  prepare: (unit: SignOffUnit, signers: Signers) => Promise<void>;
  call: (unit: SignOffUnit, signers: Signers) => Promise<unknown>;
  /** Active rows of the unit after a call that worked. */
  rowsAfter: Array<"MAKER" | "APPROVER">;
};

const makerSign = async (unit: SignOffUnit, signers: Signers) => { await signOff(prisma, unit, await fingerprint(unit), signers.maker.actor); };
const approverSign = async (unit: SignOffUnit, signers: Signers) => {
  const [maker] = await activeRows(unit);
  await approverSignOff(prisma, unit, maker?.fingerprint ?? (await fingerprint(unit)), approverOf(signers.approver));
};

const OLD_FUNCTIONS: OldFunction[] = [
  { name: "maker sign (signOff)", prepare: async () => {}, call: makerSign, rowsAfter: ["MAKER"] },
  { name: "maker revoke (revokeSignOff)", prepare: makerSign, call: (unit, signers) => revokeSignOff(prisma, unit, signers.maker.actor), rowsAfter: [] },
  { name: "approver sign (approverSignOff)", prepare: makerSign, call: approverSign, rowsAfter: ["MAKER", "APPROVER"] },
  {
    name: "approver revoke (approverRevoke)",
    prepare: async (unit, signers) => { await makerSign(unit, signers); await approverSign(unit, signers); },
    call: (unit, signers) => approverRevoke(prisma, unit, approverOf(signers.approver)),
    rowsAfter: ["MAKER"],
  },
];
const SCOPES: Scope[] = ["RM_GROUP", "PRODEV", "DISCONTINUE"];

async function signers(): Promise<Signers> {
  return { maker: await createSigner(nextKey("LgMaker")), approver: await createSigner(nextKey("LgApprover")) };
}

describe("the four old sign-off functions by flow (BR20, BR27, AC27c, AC45)", () => {
  for (const fn of OLD_FUNCTIONS) {
    for (const scope of SCOPES) {
      test(`${fn.name}, ${scope}: Given a new-flow unit, then 409 RECOMMENDATION_FLOW_UNIT and no row is written`, async () => {
        const people = await signers();
        const seeded = await seedUnit(scope);

        await expect(fn.call(seeded.unit, people)).rejects.toMatchObject(FLOW_UNIT);

        expect(await activeRows(seeded.unit)).toHaveLength(0);
      });

      test(`${fn.name}, ${scope}: Given a finished legacy unit (the WO fully allocated), then 409 RECOMMENDATION_LEGACY_CLOSED and the rows stay`, async () => {
        const people = await signers();
        const seeded = await seedUnit(scope);
        await markLegacyUnits([seeded.unit]);
        await fn.prepare(seeded.unit, people);
        const before = (await activeRows(seeded.unit)).map((row) => row.id);
        await allocate(seeded, 10);

        await expect(fn.call(seeded.unit, people)).rejects.toMatchObject(LEGACY_CLOSED);

        expect((await activeRows(seeded.unit)).map((row) => row.id)).toEqual(before);
      });

      test(`${fn.name}, ${scope}: Given an unfinished legacy unit (a WO not fully allocated), then the call works`, async () => {
        const people = await signers();
        const seeded = await seedUnit(scope);
        await markLegacyUnits([seeded.unit]);
        await fn.prepare(seeded.unit, people);

        await fn.call(seeded.unit, people);

        expect((await activeRows(seeded.unit)).map((row) => row.role)).toEqual(fn.rowsAfter);
      });
    }
  }
});

describe("a unit without a WO is never an unfinished legacy unit (BR27)", () => {
  for (const scope of SCOPES) {
    test(`${scope}: Given no WO, then the maker sign answers 409 RECOMMENDATION_LEGACY_CLOSED with a legacy row and 409 RECOMMENDATION_FLOW_UNIT without one, never 422`, async () => {
      const people = await signers();
      const seeded = await seedUnit(scope);
      await prisma.rMWorkOrder.delete({ where: { id: seeded.workOrderId } });

      await expect(makerSign(seeded.unit, people)).rejects.toMatchObject(FLOW_UNIT);
      await markLegacyUnits([seeded.unit]);
      await expect(makerSign(seeded.unit, people)).rejects.toMatchObject(LEGACY_CLOSED);

      expect(await activeRows(seeded.unit)).toHaveLength(0);
    });
  }
});

describe("resolveUnitFlows: the finished rule (BR27)", () => {
  test("Given a partial allocation, then the legacy unit is not finished; given a full one, then it is finished", async () => {
    const seeded = await seedUnit("DISCONTINUE");
    await markLegacyUnits([seeded.unit]);
    await allocate(seeded, 4);

    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: false });

    await allocate(seeded, 6);
    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: true });
  });

  test("B2-R1-F2: Given a net allocation above the WO quantity (12 of 10), then the legacy unit is finished and the old maker sign answers 409 RECOMMENDATION_LEGACY_CLOSED", async () => {
    const people = await signers();
    const seeded = await seedUnit("DISCONTINUE");
    await markLegacyUnits([seeded.unit]);
    await allocate(seeded, 12);

    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: true });
    await expect(makerSign(seeded.unit, people)).rejects.toMatchObject(LEGACY_CLOSED);
    expect(await activeRows(seeded.unit)).toHaveLength(0);
  });

  test("Given an allocation that is fully cancelled, then the quantity is open again and the unit is not finished", async () => {
    const seeded = await seedUnit("DISCONTINUE");
    await markLegacyUnits([seeded.unit]);
    await allocate(seeded, 10, 10);

    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: false });
  });

  test("Given only a WO of quantity 0, then the legacy unit is finished; a second open WO makes it unfinished", async () => {
    const seeded = await seedUnit("DISCONTINUE", 0);
    await markLegacyUnits([seeded.unit]);

    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: true });

    const second = await createCandidateItem(`${seeded.key.toUpperCase()}B`, seeded.supplierId);
    await createFlowWorkOrder({ itemId: second.id, quantity: 5, ...DISCONTINUE_PERIOD, source: "DISCONTINUE" });
    expect((await resolveUnitFlows(prisma, [seeded.unit])).get(unitKeyOf(seeded.unit))).toEqual({ flow: "LEGACY", finished: false });
  });

  test("Given 1 unit and 3 units of one scope, then the read runs the same number of statements (D09), and each unit has its own answer", async () => {
    const units = [await seedUnit("DISCONTINUE", 10, 4), await seedUnit("DISCONTINUE", 10, 5), await seedUnit("DISCONTINUE", 10, 6)];
    await markLegacyUnits(units.slice(0, 2).map((seeded) => seeded.unit));
    await allocate(units[1]!, 10);
    const count = async (list: SignOffUnit[]) => {
      let calls = 0;
      await prisma.$transaction(async (tx) => { await resolveUnitFlows(countingTx(tx, () => { calls += 1; }), list); });
      return calls;
    };

    const flows = await resolveUnitFlows(prisma, units.map((seeded) => seeded.unit));

    expect(units.map((seeded) => flows.get(unitKeyOf(seeded.unit)))).toEqual([
      { flow: "LEGACY", finished: false }, { flow: "LEGACY", finished: true }, { flow: "RECOMMENDATION", finished: false },
    ]);
    expect(await count(units.map((seeded) => seeded.unit))).toBe(await count([units[0]!.unit]));
  });
});

describe("the check runs after the unit lock (D14, T02)", () => {
  test("Given the unit lock held while the last open quantity gets allocated, then the maker sign waits and answers 409 RECOMMENDATION_LEGACY_CLOSED", async () => {
    const people = await signers();
    const seeded = await seedUnit("RM_GROUP");
    await markLegacyUnits([seeded.unit]);
    const seen = await fingerprint(seeded.unit);
    const holder = await holdLock((tx) => lockUnits(tx, [seeded.unit], "EXCLUSIVE"));

    let outcome: unknown = "pending";
    const signing = signOff(prisma, seeded.unit, seen, people.maker.actor).then(
      () => { outcome = "signed"; },
      (error: unknown) => { outcome = error; },
    );
    await waitForLockWaiters(1);
    await allocate(seeded, 10);
    expect(outcome).toBe("pending");
    await holder.release();
    await signing;

    expect(outcome).toMatchObject(LEGACY_CLOSED);
    expect(await activeRows(seeded.unit)).toHaveLength(0);
  });

  test("Given the unit lock held while the unit gets its legacy row, then the approver revoke waits and reaches the old check (404), not 409 RECOMMENDATION_FLOW_UNIT", async () => {
    const people = await signers();
    const seeded = await seedUnit("DISCONTINUE");
    const holder = await holdLock((tx) => lockUnits(tx, [seeded.unit], "EXCLUSIVE"));

    let outcome: unknown = "pending";
    const revoking = approverRevoke(prisma, seeded.unit, approverOf(people.approver)).then(
      () => { outcome = "revoked"; },
      (error: unknown) => { outcome = error; },
    );
    await waitForLockWaiters(1);
    await markLegacyUnits([seeded.unit]);
    await holder.release();
    await revoking;

    expect(outcome).toMatchObject({ statusCode: 404 });
  });
});

describe("routes through app.request() (AC45, AC27c)", () => {
  const FINALIZE = ["forecast:rm:finalize"];
  const MANAGE = ["prodev:manage"];
  type RouteCase = { scope: Scope; path: (unit: SignOffUnit) => string; body: (unit: SignOffUnit) => object; perms: string[] };
  const ROUTES: RouteCase[] = [
    { scope: "RM_GROUP", path: () => "/api/app/forecast/rm/sign-off", body: (unit) => ({ group: "FFO", month: unit.month, year: unit.year }), perms: FINALIZE },
    {
      scope: "PRODEV",
      path: (unit) => `/api/app/prodev/projections/${unit.scope === "PRODEV" ? unit.projectionId : ""}/sign-off`,
      body: (unit) => ({ month: unit.month, year: unit.year }),
      perms: MANAGE,
    },
    { scope: "DISCONTINUE", path: () => "/api/app/forecast/discontinue/sign-off", body: (unit) => ({ month: unit.month, year: unit.year }), perms: FINALIZE },
  ];

  for (const route of ROUTES) {
    test(`${route.scope} maker sign: 409 RECOMMENDATION_FLOW_UNIT for a new-flow unit, 409 RECOMMENDATION_LEGACY_CLOSED for a finished legacy unit, 201 for an unfinished one`, async () => {
      const people = await signers();
      const token = await tokenFor(people.maker, route.perms);
      const seeded = await seedUnit(route.scope);
      const body = { ...route.body(seeded.unit), fingerprint: await fingerprint(seeded.unit) };

      const flowUnit = await postJson(route.path(seeded.unit), body, token);
      expect(flowUnit.status).toBe(409);
      expect(await codeOf(flowUnit)).toBe("RECOMMENDATION_FLOW_UNIT");

      await markLegacyUnits([seeded.unit]);
      const legacyBody = { ...route.body(seeded.unit), fingerprint: await fingerprint(seeded.unit) };
      expect((await postJson(route.path(seeded.unit), legacyBody, token)).status).toBe(201);
      expect((await postJson(`${route.path(seeded.unit)}/revoke`, route.body(seeded.unit), token)).status).toBe(200);

      await allocate(seeded, 10);
      const closed = await postJson(route.path(seeded.unit), legacyBody, token);
      expect(closed.status).toBe(409);
      expect(await codeOf(closed)).toBe("RECOMMENDATION_LEGACY_CLOSED");
    });
  }

  // B2-R1-F6 (api.md:327): the three-unit matrix (new flow, finished legacy, open legacy) runs through every other old route.
  const APPROVER_PERMS = [PERMISSIONS.purchase.fragranceCandidateApprove, PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.importCandidateApprove];
  type OtherRoute = { name: string; suffix: string; actor: "maker" | "approver"; prepare: (unit: SignOffUnit, people: Signers) => Promise<void>; status: number; revoke: boolean };
  const OTHER_ROUTES: OtherRoute[] = [
    { name: "maker revoke", suffix: "/revoke", actor: "maker", prepare: makerSign, status: 200, revoke: true },
    { name: "approver sign", suffix: "/approver", actor: "approver", prepare: makerSign, status: 201, revoke: false },
    {
      name: "approver revoke", suffix: "/approver/revoke", actor: "approver", status: 200, revoke: true,
      prepare: async (unit, people) => { await makerSign(unit, people); await approverSign(unit, people); },
    },
  ];
  for (const route of ROUTES) {
    for (const other of OTHER_ROUTES) {
      test(`${route.scope} ${other.name}: 409 RECOMMENDATION_FLOW_UNIT for a new-flow unit, ${other.status} for an unfinished legacy unit, 409 RECOMMENDATION_LEGACY_CLOSED for a finished one`, async () => {
        const people = await signers();
        const token = other.actor === "maker" ? await tokenFor(people.maker, route.perms) : await tokenFor(people.approver, APPROVER_PERMS);
        const seeded = await seedUnit(route.scope);
        const url = `${route.path(seeded.unit)}${other.suffix}`;
        // A sign body carries the fingerprint, which changes when the unit gets its legacy row: read it before each call.
        const bodyOf = async () => (other.revoke ? route.body(seeded.unit) : { ...route.body(seeded.unit), fingerprint: await fingerprint(seeded.unit) });

        const flowUnit = await postJson(url, await bodyOf(), token);
        expect(flowUnit.status).toBe(409);
        expect(await codeOf(flowUnit)).toBe("RECOMMENDATION_FLOW_UNIT");
        expect(await activeRows(seeded.unit)).toHaveLength(0);

        await markLegacyUnits([seeded.unit]);
        await other.prepare(seeded.unit, people);
        expect((await postJson(url, await bodyOf(), token)).status).toBe(other.status);

        const before = (await activeRows(seeded.unit)).map((row) => row.id);
        await allocate(seeded, 10);
        const closed = await postJson(url, await bodyOf(), token);
        expect(closed.status).toBe(409);
        expect(await codeOf(closed)).toBe("RECOMMENDATION_LEGACY_CLOSED");
        expect((await activeRows(seeded.unit)).map((row) => row.id)).toEqual(before);
      });
    }
  }
});
