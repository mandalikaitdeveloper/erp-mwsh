import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { ResponseRecommendationHistoryListSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { ResponseRecommendationHistoryListDTO, ResponseRecommendationHistoryRowDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { changeRowUnitIdentityOf } from "../../../modules/application/forecast/internal/sign-off/recommendation-unit-identity.shared.js";
import type { SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { useApprovalRelease } from "../../fixtures/recommendation-release.js";
import { markLegacyUnits, setRecommendationStage, unitShape } from "../../fixtures/recommendation-units.js";
import { traceStatements } from "../../fixtures/statements.js";
import { UNKNOWN_ID, createProdevWorkOrder, seedProjection } from "../../prodev/prodev.seed.js";
import { createRmItem } from "../../prodev/prodev.fixtures.js";
import { createSupplier } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { createItemRm, createSigner, createWorkOrder } from "../sign-off/sign-off.fixtures.js";
import { createPoLine } from "../../purchase/po/candidates/prodev-source.fixture.js";
import { insertSignOffRow, signLegacyUnit } from "../sign-off/recommendation-flow.fixtures.js";
import { BASE, KEY, cleanupT27, codeOf, countByStatement, dataOf, get, legacyFingerprintOf, tokenWith } from "./recommendation.fixtures.js";

// T28 (be-core): GET /api/app/forecast/recommendation/unit/history (BR22, AC47, AC48, AC48b, AC17, PF3, S05, D09). The rows
// are written directly: the sign-off rows by the stage fixtures, the WO change rows and the unit events by hand. The real
// writers (the imports of T26) are proven in recommendation.history.imports.test.ts. Every unit of this file sits in 2056.
const YEAR = 2056;
const ffo = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FFO", month, year: YEAR });
const local = (month: number): SignOffUnit => ({ scope: "RM_GROUP", group: "FP_LOCAL", month, year: YEAR });
const ACTOR = "history.t28@wosg.test";

const DECOY_YEAR = 2058;

let token: string;
const cleanup = async () => {
  decoyMonth = 0;
  await prisma.recommendationUnitEvent.deleteMany({ where: { year: YEAR } });
  await cleanupT27();
};
beforeAll(async () => {
  await cleanup();
  token = await tokenWith([KEY.read]);
});
beforeEach(cleanup);
afterAll(cleanup);

// The 503 case is in recommendation-guard.routes.test.ts: it runs with the release off.
useApprovalRelease();

const historyUrl = (unit: SignOffUnit, extra: Record<string, string> = {}): string => {
  const key = unit.scope === "RM_GROUP" ? unit.group : unit.scope === "PRODEV" ? unit.projectionId : "DISCONTINUE";
  return `${BASE}/unit/history?${new URLSearchParams({ kind: unit.scope, key, month: String(unit.month), year: String(unit.year), ...extra }).toString()}`;
};

const readHistory = async (unit: SignOffUnit, extra: Record<string, string> = {}, bearer = token): Promise<ResponseRecommendationHistoryListDTO> => {
  const res = await get(historyUrl(unit, extra), bearer);
  expect(res.status).toBe(200);
  return ResponseRecommendationHistoryListSchema.parse(await dataOf(res));
};

const eventsOf = (data: ResponseRecommendationHistoryListDTO): string[] => data.items.map((row) => row.event);
const rowOf = (data: ResponseRecommendationHistoryListDTO, event: string): ResponseRecommendationHistoryRowDTO =>
  data.items.find((row) => row.event === event) as ResponseRecommendationHistoryRowDTO;

/** A moment of the test, `minutes` after a fixed start. Distinct moments make the order of the rows exact. */
const at = (minutes: number): Date => new Date(Date.UTC(YEAR, 0, 1, 8, minutes, 0));

type ChangeInput = {
  itemId: string;
  workOrderId: number | null;
  type: "CREATED" | "QUANTITY_UPDATED" | "APPROVED" | "RESET" | "CORRECTION_UPDATED" | "CORRECTION_CLEARED" | "PO_ALLOCATED" | "PRIORITY_UPDATED";
  month: number;
  /** The unit that held the WO at the change; null is a row stored before the deploy. */
  unit: SignOffUnit | null;
  before?: Prisma.InputJsonValue | null;
  after: Prisma.InputJsonValue;
  createdAt: Date;
};

const insertChange = (input: ChangeInput) =>
  prisma.rMWorkOrderChange.create({
    data: {
      item_id: input.itemId, item_type: "RM", month: input.month, year: YEAR, work_order_id: input.workOrderId, type: input.type,
      before: input.before ?? Prisma.JsonNull, after: input.after, created_by: ACTOR, created_at: input.createdAt, ...changeRowUnitIdentityOf(input.unit),
    },
  });

type EventInput = {
  unit: SignOffUnit;
  type: "DRAFT_PO_CREATED" | "PO_ALLOCATED" | "DRAFT_PO_DELETED" | "WO_MOVED_OUT" | "WO_MOVED_IN";
  occurredAt: Date;
  signOffId?: string;
  poSlug?: string;
  poNumber?: string;
  supplierName?: string;
  workOrderId?: number;
  note?: string;
};

/**
 * A PO event names the APPROVER row and the supplier (CHECK recommendation_unit_events_po_event_check). Without a row of the
 * test, an ended APPROVER row of a Discontinue unit in another year stands in: the history reads the event by its own unit shape.
 */
let decoyMonth = 0;
const decoyApproverId = async (): Promise<string> => {
  decoyMonth += 1;
  return (await insertSignOffRow({ scope: "DISCONTINUE", month: decoyMonth, year: DECOY_YEAR }, { role: "APPROVER", fingerprint: "b".repeat(64), ended_at: at(0), ended_by: ACTOR, end_reason: "REVOKED" })).id;
};

const insertEvent = async (input: EventInput) => {
  const isPoEvent = input.type === "DRAFT_PO_CREATED" || input.type === "PO_ALLOCATED" || input.type === "DRAFT_PO_DELETED";
  return prisma.recommendationUnitEvent.create({
    data: {
      ...unitShape(input.unit), event_type: input.type, occurred_at: input.occurredAt, actor_email: ACTOR,
      sign_off_id: input.signOffId ?? (isPoEvent ? await decoyApproverId() : null),
      po_slug: input.poSlug ?? null, po_number: input.poNumber ?? null, supplier_name: input.supplierName ?? (isPoEvent ? "Supplier T28" : null),
      work_order_id: input.workOrderId ?? null, note: input.note ?? null,
    },
  });
};

/** An item of the group with one WO of the month. */
async function itemWithOrder(key: string, group: "FFO" | "FP_LOCAL", month: number, quantity = 10) {
  const item = await createItemRm(key, group);
  const order = await createWorkOrder(item.id, quantity, { period: { month, year: YEAR } });
  return { item, order };
}

describe("GET unit/history: the sign-off events (BR22, AC17)", () => {
  test("Given an APPROVED unit, then the history lists APPROVED and SUBMITTED, newest first, with the signer, the signer name, and the sign-off id", async () => {
    const unit = ffo(1);
    await itemWithOrder("T28A", "FFO", 1);
    const { maker, approver } = await setRecommendationStage(unit, "APPROVED", { makerRow: { signedAt: at(1) }, approverRow: { signedAt: at(2) } });

    const data = await readHistory(unit);

    expect(eventsOf(data)).toEqual(["APPROVED", "SUBMITTED"]);
    expect(data).toMatchObject({ total: 2, page: 1, take: 20 });
    expect(data.items[0]).toMatchObject({
      sign_off_id: approver!.id, actor_email: "stage.approver@recommendation.test", actor_name: "Stage Approver", occurred_at: at(2),
      work_order_id: null, item: null, before: null, after: null, po_slug: null, po_number: null, supplier_name: null, note: null, unit_known: true,
    });
    expect(data.items[1]).toMatchObject({ sign_off_id: maker!.id, actor_email: "stage.maker@recommendation.test", actor_name: "Stage Maker", occurred_at: at(1) });
  });

  test("AC17 Given a unit that Manager SC rejected with a reason, then REJECTED shows the reason, the time and the account of the end", async () => {
    const unit = ffo(2);
    await itemWithOrder("T28B", "FFO", 2);
    const rejecter = await createSigner("T28Rejecter");
    const { maker } = await setRecommendationStage(unit, "WAITING_APPROVAL", { makerRow: { signedAt: at(1) } });
    await prisma.recommendationSignOff.update({
      where: { id: maker!.id }, data: { ended_at: at(5), ended_by: rejecter.email, end_reason: "REJECTED", end_note: "Qty RM-003 terlalu besar" },
    });

    const data = await readHistory(unit);

    expect(eventsOf(data)).toEqual(["REJECTED", "SUBMITTED"]);
    expect(rowOf(data, "REJECTED")).toMatchObject({
      sign_off_id: maker!.id, note: "Qty RM-003 terlalu besar", occurred_at: at(5), actor_email: rejecter.email, actor_name: rejecter.name,
    });
    expect(rowOf(data, "SUBMITTED").note).toBeNull();
  });

  test("Given a revise, then both rows ended with REVISED give one REVISED event, after APPROVED and SUBMITTED", async () => {
    const unit = ffo(3);
    const { order } = await itemWithOrder("T28C", "FFO", 3);
    const supplier = await createSupplier("t28c", "LOCAL");
    const { item: line } = await createPoLine({ key: "t28c", supplierId: supplier.id, currency: "IDR", itemId: order.item_id as string, allocations: [], orderedQty: 10 });
    await setRecommendationStage(unit, "REVISION_REQUIRED", {
      makerRow: { signedAt: at(1) }, approverRow: { signedAt: at(2) }, endedAt: at(9),
      allocations: [{ workOrderId: order.id, poItemId: line.id, allocatedQty: 10, cancelledQty: 10 }],
    });

    expect(eventsOf(await readHistory(unit))).toEqual(["REVISED", "APPROVED", "SUBMITTED"]);
  });

  test("Given an empty confirmation that a WO above 0 ended, then the history lists EMPTY_ENDED and EMPTY_CONFIRMED", async () => {
    const unit = ffo(4);
    const { approver } = await setRecommendationStage(unit, "CONFIRMED_EMPTY", { approverRow: { signedAt: at(1) } });
    await prisma.recommendationSignOff.update({ where: { id: approver!.id }, data: { ended_at: at(4), ended_by: ACTOR, end_reason: "EMPTY_ENDED" } });

    const data = await readHistory(unit);

    expect(eventsOf(data)).toEqual(["EMPTY_ENDED", "EMPTY_CONFIRMED"]);
    expect(rowOf(data, "EMPTY_ENDED")).toMatchObject({ sign_off_id: approver!.id, actor_email: ACTOR, occurred_at: at(4) });
  });

  test("RM history includes the revoked maker end but no REPLACED_STALE or active end", async () => {
    const unit = ffo(5);
    await itemWithOrder("T28D", "FFO", 5);
    const revoked = await insertSignOffRow(unit, { role: "MAKER", fingerprint: "b".repeat(64), signed_at: at(0), ended_at: at(1), ended_by: ACTOR, end_reason: "REVOKED" });
    await setRecommendationStage(unit, "WAITING_APPROVAL", { makerRow: { signedAt: at(2) } });
    const stale = await insertSignOffRow(unit, { role: "MAKER", fingerprint: "a".repeat(64), signed_at: at(3), ended_at: at(4), ended_by: ACTOR, end_reason: "REPLACED_STALE" });

    const data = await readHistory(unit);

    expect(eventsOf(data)).toEqual(["SUBMITTED", "SUBMITTED", "MAKER_REVOKED", "SUBMITTED"]);
    expect(rowOf(data, "MAKER_REVOKED")).toMatchObject({ sign_off_id: revoked.id, actor_email: ACTOR, occurred_at: at(1) });
    expect(data.items.map((row) => row.sign_off_id)).toContain(stale.id);
  });

  test("Given an empty unit with no row at all, then the answer is 200 with no row", async () => {
    expect(await readHistory(ffo(6))).toMatchObject({ items: [], total: 0 });
  });
});

describe("GET unit/history: the WO changes with the unit identity (BR22, A29, AC48b)", () => {
  test("AC48b Given a WO changed in FFO, moved to FP_LOCAL, and changed again, then the history of FFO shows the first change and the history of FP_LOCAL shows the second only", async () => {
    const { item, order } = await itemWithOrder("T28E", "FP_LOCAL", 1);
    await insertChange({ itemId: item.id, workOrderId: order.id, type: "QUANTITY_UPDATED", month: 1, unit: ffo(1), before: { quantity: 5 }, after: { quantity: 8 }, createdAt: at(1) });
    await insertChange({ itemId: item.id, workOrderId: order.id, type: "QUANTITY_UPDATED", month: 1, unit: local(1), before: { quantity: 8 }, after: { quantity: 10 }, createdAt: at(3) });

    const inFfo = await readHistory(ffo(1));
    const inLocal = await readHistory(local(1));

    expect(inFfo.items).toHaveLength(1);
    expect(inFfo.items[0]).toMatchObject({
      event: "WO_QUANTITY_UPDATED", work_order_id: order.id, before: { quantity: 5 }, after: { quantity: 8 }, occurred_at: at(1), actor_email: ACTOR,
      item: { item_id: item.id, sku: item.sku, name: expect.any(String) }, unit_known: true, sign_off_id: null,
    });
    expect(inLocal.items).toHaveLength(1);
    expect(inLocal.items[0]).toMatchObject({ event: "WO_QUANTITY_UPDATED", before: { quantity: 8 }, after: { quantity: 10 }, occurred_at: at(3), unit_known: true });
  });

  test("AC48b P2-R4-F8 Given a change row stored before the deploy (no unit identity), then it shows under the unit that holds the WO now, with unit_known false, and under no other unit", async () => {
    const inLocal = await itemWithOrder("T28F", "FP_LOCAL", 2);
    const inFfo = await itemWithOrder("T28G", "FFO", 2);
    await insertChange({ itemId: inLocal.item.id, workOrderId: inLocal.order.id, type: "QUANTITY_UPDATED", month: 2, unit: null, before: { quantity: 3 }, after: { quantity: 5 }, createdAt: at(1) });
    await insertChange({ itemId: inFfo.item.id, workOrderId: inFfo.order.id, type: "CREATED", month: 2, unit: ffo(2), after: { quantity: 10 }, createdAt: at(2) });

    const local2 = await readHistory(local(2));
    const ffo2 = await readHistory(ffo(2));

    expect(local2.items).toHaveLength(1);
    expect(local2.items[0]).toMatchObject({ event: "WO_QUANTITY_UPDATED", work_order_id: inLocal.order.id, unit_known: false, before: { quantity: 3 }, after: { quantity: 5 } });
    expect(ffo2.items).toHaveLength(1);
    expect(ffo2.items[0]).toMatchObject({ event: "WO_CREATED", work_order_id: inFfo.order.id, unit_known: true, before: null, after: { quantity: 10 } });
  });

  test("Given the five change types of the history, then each maps to its event and the correction and PO_ALLOCATED types stay out", async () => {
    const { item, order } = await itemWithOrder("T28H", "FFO", 3);
    const types = ["CREATED", "QUANTITY_UPDATED", "PRIORITY_UPDATED", "APPROVED", "RESET", "CORRECTION_UPDATED", "CORRECTION_CLEARED", "PO_ALLOCATED"] as const;
    for (const [index, type] of types.entries()) {
      await insertChange({ itemId: item.id, workOrderId: type.startsWith("CORRECTION") ? null : order.id, type, month: 3, unit: ffo(3), after: { quantity: 10 }, createdAt: at(index + 1) });
    }

    const data = await readHistory(ffo(3));

    expect(eventsOf(data)).toEqual(["WO_RESET", "WO_APPROVED", "WO_PRIORITY_UPDATED", "WO_QUANTITY_UPDATED", "WO_CREATED"]);
  });

  test("Given a PRIORITY_UPDATED row with priorities in before and after, then the row carries the priority values", async () => {
    const { item, order } = await itemWithOrder("T28I", "FFO", 4);
    await insertChange({
      itemId: item.id, workOrderId: order.id, type: "PRIORITY_UPDATED", month: 4, unit: ffo(4),
      before: { priority: "NON_PRIORITY", version: 1 }, after: { priority: "PRIORITY", version: 2 }, createdAt: at(1),
    });

    const row = (await readHistory(ffo(4))).items[0];

    expect(row).toMatchObject({ event: "WO_PRIORITY_UPDATED", before: { priority: "NON_PRIORITY" }, after: { priority: "PRIORITY" } });
  });

  test("Given a change row of another month or another unit in the same group, then it stays out", async () => {
    const { item, order } = await itemWithOrder("T28J", "FFO", 5);
    await insertChange({ itemId: item.id, workOrderId: order.id, type: "CREATED", month: 6, unit: ffo(6), after: { quantity: 1 }, createdAt: at(1) });
    await insertChange({ itemId: item.id, workOrderId: order.id, type: "CREATED", month: 5, unit: local(5), after: { quantity: 1 }, createdAt: at(2) });

    expect((await readHistory(ffo(5))).total).toBe(0);
  });
});

describe("GET unit/history: the unit events (BR22, A25, AC47, AC48)", () => {
  test("AC47 Given the rows DRAFT_PO_CREATED and DRAFT_PO_DELETED with a reason, then the history shows both with the PO fields, and the reason sits on the deleted row only", async () => {
    const unit = ffo(7);
    await insertEvent({ unit, type: "DRAFT_PO_CREATED", occurredAt: at(1), poSlug: "po-a", supplierName: "Supplier A" });
    await insertEvent({ unit, type: "DRAFT_PO_DELETED", occurredAt: at(8), poSlug: "po-a", supplierName: "Supplier A", note: "Supplier berubah" });

    const data = await readHistory(unit);

    expect(eventsOf(data)).toEqual(["DRAFT_PO_DELETED", "DRAFT_PO_CREATED"]);
    expect(data.items[0]).toMatchObject({ po_slug: "po-a", supplier_name: "Supplier A", note: "Supplier berubah", occurred_at: at(8), actor_email: ACTOR, po_number: null, unit_known: true });
    expect(data.items[1]).toMatchObject({ po_slug: "po-a", note: null, occurred_at: at(1) });
  });

  test("AC48 Given a WO that moved from FFO to FP_LOCAL, then the history of FFO shows WO_MOVED_OUT and the history of FP_LOCAL shows WO_MOVED_IN, each with the WO and its item", async () => {
    const { item, order } = await itemWithOrder("T28K", "FP_LOCAL", 8);
    await insertEvent({ unit: ffo(8), type: "WO_MOVED_OUT", occurredAt: at(2), workOrderId: order.id });
    await insertEvent({ unit: local(8), type: "WO_MOVED_IN", occurredAt: at(2), workOrderId: order.id });

    const out = await readHistory(ffo(8));
    const into = await readHistory(local(8));

    expect(out.items).toHaveLength(1);
    expect(out.items[0]).toMatchObject({ event: "WO_MOVED_OUT", work_order_id: order.id, item: { item_id: item.id, sku: item.sku, name: expect.any(String) }, occurred_at: at(2) });
    expect(into.items).toHaveLength(1);
    expect(into.items[0]).toMatchObject({ event: "WO_MOVED_IN", work_order_id: order.id, item: { item_id: item.id } });
  });

  test("Given events of another month or another unit, then they stay out of this history", async () => {
    await insertEvent({ unit: ffo(9), type: "DRAFT_PO_CREATED", occurredAt: at(1), poSlug: "po-x" });
    await insertEvent({ unit: ffo(10), type: "DRAFT_PO_CREATED", occurredAt: at(1), poSlug: "po-y" });
    await insertEvent({ unit: local(9), type: "DRAFT_PO_CREATED", occurredAt: at(1), poSlug: "po-z" });

    const data = await readHistory(ffo(9));

    expect(data.items.map((row) => row.po_slug)).toEqual(["po-x"]);
  });

  test("Given a PO whose WO change row PO_ALLOCATED and unit event PO_ALLOCATED both exist, then the history holds one PO_ALLOCATED row, from the unit event with the PO number", async () => {
    const unit = ffo(11);
    const { item, order } = await itemWithOrder("T28L", "FFO", 11);
    await insertChange({ itemId: item.id, workOrderId: order.id, type: "PO_ALLOCATED", month: 11, unit, after: { quantity: 10 }, createdAt: at(3) });
    await insertEvent({ unit, type: "PO_ALLOCATED", occurredAt: at(3), poSlug: "po-l", poNumber: "PO-T28-0011", supplierName: "Supplier L" });

    const data = await readHistory(unit);

    expect(eventsOf(data)).toEqual(["PO_ALLOCATED"]);
    expect(data.items[0]).toMatchObject({ po_slug: "po-l", po_number: "PO-T28-0011", supplier_name: "Supplier L", work_order_id: null, item: null });
  });

  test("P2-R28-F4 Given a PO_ALLOCATED WO change row with no unit event, then the history shows nothing for it", async () => {
    const unit = ffo(12);
    const { item, order } = await itemWithOrder("T28M", "FFO", 12);
    await insertChange({ itemId: item.id, workOrderId: order.id, type: "PO_ALLOCATED", month: 12, unit, after: { quantity: 10 }, createdAt: at(3) });

    expect((await readHistory(unit)).total).toBe(0);
  });
});

describe("GET unit/history: the merged order and the pages (BR22)", () => {
  test("Given rows of the three sources with equal times and distinct times, then the order is occurred_at desc, id desc over two pages, with no gap and no repeat", async () => {
    const unit = ffo(1);
    const { item, order } = await itemWithOrder("T28N", "FFO", 1);
    const { maker, approver } = await setRecommendationStage(unit, "APPROVED", { makerRow: { signedAt: at(1) }, approverRow: { signedAt: at(5) } });
    await insertChange({ itemId: item.id, workOrderId: order.id, type: "QUANTITY_UPDATED", month: 1, unit, before: { quantity: 1 }, after: { quantity: 2 }, createdAt: at(5) });
    await insertChange({ itemId: item.id, workOrderId: order.id, type: "QUANTITY_UPDATED", month: 1, unit, before: { quantity: 2 }, after: { quantity: 3 }, createdAt: at(5) });
    await insertChange({ itemId: item.id, workOrderId: order.id, type: "RESET", month: 1, unit, after: { quantity: 3 }, createdAt: at(2) });
    await insertEvent({ unit, type: "DRAFT_PO_CREATED", occurredAt: at(5), poSlug: "po-n", signOffId: approver!.id });
    await insertEvent({ unit, type: "WO_MOVED_IN", occurredAt: at(9), workOrderId: order.id });
    await insertEvent({ unit, type: "DRAFT_PO_DELETED", occurredAt: at(1), poSlug: "po-n", note: "x", signOffId: maker!.id });

    const all = await readHistory(unit, { take: "100" });
    const first = await readHistory(unit, { page: "1", take: "4" });
    const second = await readHistory(unit, { page: "2", take: "4" });

    expect(all.total).toBe(8);
    expect(all.items.map((row) => row.occurred_at.getTime())).toEqual([at(9), at(5), at(5), at(5), at(5), at(2), at(1), at(1)].map((moment) => moment.getTime()));
    const sorted = [...all.items].sort((left, right) => right.occurred_at.getTime() - left.occurred_at.getTime() || (left.id < right.id ? 1 : left.id > right.id ? -1 : 0));
    expect(all.items.map((row) => row.id)).toEqual(sorted.map((row) => row.id));
    expect(new Set(all.items.map((row) => row.id)).size).toBe(8);
    expect([first.total, first.page, second.page]).toEqual([8, 1, 2]);
    expect([...first.items, ...second.items].map((row) => row.id)).toEqual(all.items.map((row) => row.id));
    expect(first.items).toHaveLength(4);
  });
});

describe("GET unit/history: a legacy unit (PF3, BR20)", () => {
  test("RM pages both revocations by end time, retains both signatures and excludes other groups and periods", async () => {
    const unit = ffo(8);
    await markLegacyUnits([unit]);
    const ended = { fingerprint: "a".repeat(64), ended_by: ACTOR, end_reason: "REVOKED" as const };
    const maker = await insertSignOffRow(unit, { ...ended, role: "MAKER", signed_at: at(1), ended_at: at(4) });
    const approver = await insertSignOffRow(unit, { ...ended, role: "APPROVER", maker_sign_off_id: maker.id, signed_at: at(2), ended_at: at(3) });
    await insertSignOffRow(local(8), { ...ended, role: "MAKER", signed_at: at(1), ended_at: at(5) });
    await insertSignOffRow(ffo(9), { ...ended, role: "MAKER", signed_at: at(1), ended_at: at(6) });

    const first = await readHistory(unit, { take: "2" });
    const second = await readHistory(unit, { take: "2", page: "2" });
    expect(first.total).toBe(4);
    expect(eventsOf(first)).toEqual(["MAKER_REVOKED", "APPROVER_REVOKED"]);
    expect(first.items[0]).toMatchObject({ sign_off_id: maker.id, actor_email: ACTOR, occurred_at: at(4) });
    expect(first.items[1]).toMatchObject({ sign_off_id: approver.id, actor_email: ACTOR, occurred_at: at(3) });
    expect(eventsOf(second)).toEqual(["APPROVED", "SUBMITTED"]);
    expect(second.items.map((row) => row.sign_off_id)).toEqual([approver.id, maker.id]);
  });

  test("Discontinue keeps its original signature without an RM revocation event", async () => {
    const unit: SignOffUnit = { scope: "DISCONTINUE", month: 8, year: YEAR };
    await insertSignOffRow(unit, { role: "MAKER", fingerprint: "b".repeat(64), signed_at: at(1), ended_at: at(2), ended_by: ACTOR, end_reason: "REVOKED" });
    expect(eventsOf(await readHistory(unit))).toEqual(["SUBMITTED"]);
  });

  test("Prodev keeps its original signature without an RM revocation event", async () => {
    const rm = await createRmItem("T28REV");
    const { projection } = await seedProjection("T28 revoked signature", [{ key: "T28REVM", bom: [{ component: rm, quantity: 1 }] }]);
    const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.id, month: 8, year: YEAR };
    await insertSignOffRow(unit, { role: "MAKER", fingerprint: "b".repeat(64), signed_at: at(1), ended_at: at(2), ended_by: ACTOR, end_reason: "REVOKED" });
    const prodev = await tokenWith([KEY.prodevRead]);
    expect(eventsOf(await readHistory(unit, {}, prodev))).toEqual(["SUBMITTED"]);
  });

  test("PF3 Given an unfinished legacy unit with a sign-off row and a WO change, then the read answers 200 with its rows", async () => {
    const unit = ffo(2);
    const { item, order } = await itemWithOrder("T28O", "FFO", 2, 30);
    await signLegacyUnit(unit, legacyFingerprintOf([{ id: order.id, itemId: item.id, quantity: 30 }]), "DIAJUKAN");
    await insertChange({ itemId: item.id, workOrderId: order.id, type: "CREATED", month: 2, unit, after: { quantity: 30 }, createdAt: at(1) });

    const data = await readHistory(unit);

    expect(data.total).toBe(2);
    expect(new Set(eventsOf(data))).toEqual(new Set(["SUBMITTED", "WO_CREATED"]));
  });
});

describe("GET unit/history: keys and scope (S05, AC50, AB10)", () => {
  const LAUNCH_YEAR = 2031;

  test("Given no token, then the answer is 401", async () => {
    expect((await get(historyUrl(ffo(1)))).status).toBe(401);
  });

  test("api.md:291 Given a token with none of the read keys, then the answer is 403", async () => {
    expect((await get(historyUrl(ffo(1)), await tokenWith([]))).status).toBe(403);
  });

  test("AC50 AB10 Given a token with forecast:rm:read only, then a Prodev Projection that exists and one that does not both answer 403 with the same code", async () => {
    const rm = await createRmItem("T28R");
    const seeded = await seedProjection("T28 history projection", [{ key: "T28RM", bom: [{ component: rm, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 4, month: 6, year: LAUNCH_YEAR });

    const known = await get(historyUrl({ scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: LAUNCH_YEAR }), token);
    const unknown = await get(historyUrl({ scope: "PRODEV", projectionId: UNKNOWN_ID, month: 6, year: LAUNCH_YEAR }), token);

    expect([known.status, unknown.status]).toEqual([403, 403]);
    expect([await codeOf(known), await codeOf(unknown)]).toEqual(["FORBIDDEN", "FORBIDDEN"]);
  });

  test("Given a token with prodev:read, then a Projection with a WO answers 200 and an unknown Projection answers 404; a General unit answers 403", async () => {
    const rm = await createRmItem("T28S2");
    const seeded = await seedProjection("T28 history projection 2", [{ key: "T28S2M", bom: [{ component: rm, quantity: 1 }] }]);
    await createProdevWorkOrder({ itemId: rm.id, projectionId: seeded.projection.id, quantity: 4, month: 6, year: LAUNCH_YEAR });
    const prodev = await tokenWith([KEY.prodevRead]);

    expect((await get(historyUrl({ scope: "PRODEV", projectionId: seeded.projection.id, month: 6, year: LAUNCH_YEAR }), prodev)).status).toBe(200);
    expect((await get(historyUrl({ scope: "PRODEV", projectionId: UNKNOWN_ID, month: 6, year: LAUNCH_YEAR }), prodev)).status).toBe(404);
    expect((await get(historyUrl(ffo(1)), prodev)).status).toBe(403);
  });

  test("Given a bad key for the kind, page 0, or take above 100, then the answer is 400", async () => {
    expect((await get(`${BASE}/unit/history?kind=RM_GROUP&key=NOPE&month=1&year=${YEAR}`, token)).status).toBe(400);
    expect((await get(historyUrl(ffo(1), { page: "0" }), token)).status).toBe(400);
    expect((await get(historyUrl(ffo(1), { take: "101" }), token)).status).toBe(400);
  });
});

describe("GET unit/history: the number of statements does not depend on the rows (D09, R18)", () => {
  test("Given one row and then 40 rows of the three sources, then each statement runs the same number of times", async () => {
    const small = await itemWithOrder("T28Z", "FFO", 1, 5);
    await setRecommendationStage(ffo(1), "APPROVED", { makerRow: { signedAt: at(1) }, approverRow: { signedAt: at(2) } });
    await insertChange({ itemId: small.item.id, workOrderId: small.order.id, type: "CREATED", month: 1, unit: ffo(1), after: { quantity: 5 }, createdAt: at(1) });
    await insertEvent({ unit: ffo(1), type: "WO_MOVED_IN", occurredAt: at(3), workOrderId: small.order.id });
    const smallTrace = await traceStatements(() => get(historyUrl(ffo(1)), token));
    expect(smallTrace.result.status).toBe(200);

    const big = ffo(2);
    const orders: Array<Awaited<ReturnType<typeof itemWithOrder>>["order"]> = [];
    for (let index = 0; index < 6; index += 1) orders.push((await itemWithOrder(`T28Y${index}`, "FFO", 2, 5)).order);
    const { approver } = await setRecommendationStage(big, "APPROVED", { makerRow: { signedAt: at(1) }, approverRow: { signedAt: at(2) } });
    await prisma.rMWorkOrderChange.createMany({
      data: Array.from({ length: 20 }, (_, index) => ({
        item_id: orders[index % 6]!.item_id, item_type: "RM" as const, month: 2, year: YEAR, work_order_id: orders[index % 6]!.id, type: "QUANTITY_UPDATED" as const,
        before: { quantity: index }, after: { quantity: index + 1 }, created_by: ACTOR, created_at: at(10 + index), ...changeRowUnitIdentityOf(big),
      })),
    });
    await prisma.recommendationUnitEvent.createMany({
      data: Array.from({ length: 18 }, (_, index) => ({
        ...unitShape(big), event_type: index % 2 === 0 ? ("WO_MOVED_IN" as const) : ("DRAFT_PO_CREATED" as const), occurred_at: at(40 + index), actor_email: ACTOR,
        work_order_id: index % 2 === 0 ? orders[index % 6]!.id : null, po_slug: index % 2 === 0 ? null : `po-y${index}`,
        sign_off_id: index % 2 === 0 ? null : approver!.id, supplier_name: index % 2 === 0 ? null : "Supplier T28",
      })),
    });
    const bigTrace = await traceStatements(() => get(historyUrl(big, { take: "100" }), token));

    expect(bigTrace.result.status).toBe(200);
    expect((await dataOf<ResponseRecommendationHistoryListDTO>(bigTrace.result)).total).toBe(40);
    expect(countByStatement(bigTrace.statements)).toEqual(countByStatement(smallTrace.statements));
  });
});
