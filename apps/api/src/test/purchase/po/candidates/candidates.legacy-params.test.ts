import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Client } from "pg";
import prisma from "../../../../config/prisma.js";
import { listApprovers } from "../../../../modules/application/purchase/po/candidates/candidates.approvers.service.js";
import { listCandidates } from "../../../../modules/application/purchase/po/candidates/candidates.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { cleanupLegacyUnits } from "../../../fixtures/recommendation-units.js";
import { cleanupSignOff, createItemRm, submitUnitsOf } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { TEST_STAFF_ID } from "../../../setup.js";

// L1-R2-F4 (D09): no statement of the legacy read carries one bind parameter per Work Order. PostgreSQL refuses a statement above
// 65535 parameters, so a legacy unit of 70000 open WOs would fail both reads. The periods of this file are in 2041.
const EMAIL = "wosg.legparam@wosg.test";
const BIG = { month: 4, year: 2041 };
const actor: RequestUser = { id: TEST_STAFF_ID, role: "staff", perms: ["purchase:po:local:candidate-approve", "purchase:po:local:read"], email: EMAIL, is_system: false };

async function cleanup() {
  await cleanupLegacyUnits();
  await cleanupSignOff();
}
beforeEach(cleanup);
afterAll(cleanup);

describe("no statement carries a bind parameter per Work Order", () => {
  useApprovalRelease();

  /** The most bind parameters that one statement of `run` sends. */
  const maxParameters = async (run: () => Promise<unknown>): Promise<number> => {
    const spy = spyOn(Client.prototype, "query");
    spy.mockClear();
    try {
      await run();
      return Math.max(0, ...spy.mock.calls.map(([query]) => {
        const config: unknown = query;
        return typeof config === "object" && config !== null && "values" in config && Array.isArray(config.values) ? config.values.length : 0;
      }));
    } finally {
      spy.mockRestore();
    }
  };

  test("Given 1200 open WOs of one legacy Discontinue unit, then the list and the approvers read send at most two ids per shown row in one statement (1050), never one per Work Order of the unit", async () => {
    const template = await createItemRm("LSBIG", "FP_LOCAL");
    const source = await prisma.item.findUniqueOrThrow({ where: { id: template.id } });
    const link = await prisma.itemSupplier.findFirstOrThrow({ where: { item_id: template.id, is_preferred: true } });
    const skus = Array.from({ length: 1200 }, (_, index) => `WOSG-LSBIG-${String(index).padStart(4, "0")}`);
    await prisma.item.createMany({ data: skus.map((sku) => ({ sku, name: `WOSG ${sku}`, type: "RM" as const, category_id: source.category_id, unit_id: source.unit_id, updated_by: source.updated_by })) });
    const created = await prisma.item.findMany({ where: { sku: { in: skus } }, select: { id: true } });
    await prisma.itemSupplier.createMany({ data: created.map((item) => ({ item_id: item.id, supplier_id: link.supplier_id, currency: link.currency, unit_price: link.unit_price, lead_time: link.lead_time, is_preferred: true })) });
    await prisma.rMWorkOrder.createMany({ data: created.map((item) => ({ item_id: item.id, item_type: "RM" as const, ...BIG, source: "DISCONTINUE" as const, quantity: 10, status: "DRAFT" as const, created_by: EMAIL, updated_by: EMAIL })) });
    const first = await prisma.rMWorkOrder.findFirstOrThrow({ where: { item_id: created[0]!.id, ...BIG } });
    await submitUnitsOf([first.id]); // the unit is a legacy unit at DIAJUKAN: every WO of it is visible

    let rows: Awaited<ReturnType<typeof listCandidates>> = [];
    let approvers: Awaited<ReturnType<typeof listApprovers>> | undefined;
    const listMax = await maxParameters(async () => { rows = await listCandidates("LOCAL", BIG, actor); });
    const approversMax = await maxParameters(async () => { approvers = await listApprovers("LOCAL", BIG, actor); });

    expect(rows.length).toBe(500);
    expect(approvers?.units.map((unit) => unit.key)).toEqual(["DISCONTINUE"]);
    // A page is 500 ids and a statement binds them at most twice (1001 measured). Before the fix one statement bound all 1200 (1202 measured).
    expect(listMax).toBeLessThanOrEqual(1050);
    expect(approversMax).toBeLessThanOrEqual(1050);

    await cleanup();
    await prisma.$executeRaw`VACUUM (ANALYZE) "item_suppliers"`;
    await prisma.$executeRaw`VACUUM (ANALYZE) "rm_work_orders"`;
    await prisma.$executeRaw`VACUUM (ANALYZE) "items"`;
  }, 180_000);
});
