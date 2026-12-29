import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { loadUnitContent, type SignOffUnit } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { findActiveSignature, resolveAccountName, viewSignOff } from "../../../modules/application/forecast/internal/sign-off/sign-off.shared.js";
import { unitsOfWorkOrders } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";
import { itemPlanningFixture } from "../rm/fixtures/item-planning.fixture.js";
import { cleanupLegacyRows } from "../../fixtures/legacy-rows.js";
import { cleanupLegacyUnits, deleteSignOffRows, markLegacyUnits, unitShape } from "../../fixtures/recommendation-units.js";

// Fixtures of the WO signature tests. Every row carries the "WOSG-" barcode prefix or the "@wosg.test" email
// suffix, so cleanup stays scoped. The period is far from the periods of other test files, because a
// Recommendation unit covers the whole month (the General WOs of every RM).
export const PERIOD = { month: 7, year: 2037 };
export const OTHER_MONTH = { month: 8, year: 2037 };
export const WOSG = "WOSG-";
const EMAIL_SUFFIX = "@wosg.test";
// RM_GROUP units hold item Work Orders only (S3b-1, BR3, BR14). `createItemRm`, `createWorkOrder`, `setPreferred`,
// `setCorrection`, and `deleteRm` build item rows (S12b: no old RM rows exist in the API any more).
const itemFixture = itemPlanningFixture(WOSG);
const EXCLUDED_ITEM_SKU = "FO-ALK";
const EXCLUDED_ITEM_NAME = "WOSG excluded item";

const itemOf = async (itemId: string): Promise<{ type: "FG" | "RM" }> => prisma.item.findUniqueOrThrow({ where: { id: itemId }, select: { type: true } });

export type SignerFixture = Awaited<ReturnType<typeof createSigner>>;

/** Deletes sign-offs first: they restrict the signature rows and the Projections. */
export async function cleanupSignOff(): Promise<void> {
  await cleanupLegacyRows();
  const itemsOfMine = { item: { OR: [{ sku: { startsWith: WOSG } }, { name: EXCLUDED_ITEM_NAME }] } };
  // N5: unit events, allocations, APPROVER rows, then MAKER rows. The legacy rows go with them (a PRODEV row restricts its Projection).
  await deleteSignOffRows({ signer_email: { endsWith: EMAIL_SUFFIX } });
  await cleanupLegacyUnits();
  // A PO draft made through the candidates path restricts the WO, the RM, and the supplier.
  const mySupplier = { supplier: { code: { startsWith: WOSG } } };
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mySupplier } } });
  await prisma.purchaseOrderChange.deleteMany({ where: { po: mySupplier } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: mySupplier } });
  await prisma.purchaseOrderSignedDocument.deleteMany({ where: { po: mySupplier } });
  await prisma.purchaseOrder.deleteMany({ where: mySupplier });
  await prisma.rMWorkOrderChange.deleteMany({ where: itemsOfMine });
  await prisma.rMWorkOrder.deleteMany({ where: itemsOfMine });
  await prisma.rMRecommendationCorrection.deleteMany({ where: itemsOfMine });
  await prisma.item.deleteMany({ where: { name: EXCLUDED_ITEM_NAME } });
  await prisma.itemSupplier.deleteMany({ where: itemsOfMine });
  await prisma.supplier.deleteMany({ where: { code: { startsWith: WOSG } } });
  // Items, their suppliers, and the unit and category rows of the item fixture.
  await itemFixture.cleanup();
  // Work Orders of other fixtures (Prodev) can still point at these signatures: release them first.
  await prisma.rMWorkOrder.updateMany({
    where: { approved_signature: { user: { account: { email: { endsWith: EMAIL_SUFFIX } } } } },
    data: { approved_signature_id: null },
  });
  await prisma.userSignature.deleteMany({ where: { user: { account: { email: { endsWith: EMAIL_SUFFIX } } } } });
  await prisma.account.deleteMany({ where: { email: { endsWith: EMAIL_SUFFIX } } });
}

/** An account with a user row, and optionally an active signature (the S3 key is a fake: the tests mock presign). */
export async function createSigner(name: string, options: { signature?: boolean } = {}) {
  const email = `${name.toLowerCase()}${EMAIL_SUFFIX}`;
  const role = await prisma.role.findUniqueOrThrow({ where: { slug: "staff" } });
  const account = await prisma.account.create({
    data: { email, password: "dummy-not-used", status: "ACTIVE", role_id: role.id, user: { create: { first_name: name, last_name: "Tester" } } },
    include: { user: true },
  });
  const signature = options.signature
    ? await prisma.userSignature.create({ data: { user_id: account.user!.id, file_key: `signatures/${account.id}/${name}.webp` } })
    : null;
  return { accountId: account.id, email, name: `${name} Tester`, signatureId: signature?.id ?? null, signatureKey: signature?.file_key ?? null, actor: { id: account.id, email } };
}

/** Replaces the active signature of a signer (an upload: the old row is deactivated, a new one is inserted). */
export async function uploadSignature(signer: SignerFixture, key: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { account_id: signer.accountId } });
  await prisma.userSignature.updateMany({ where: { user_id: user.id, deactivated_at: null }, data: { deactivated_at: new Date() } });
  return prisma.userSignature.create({ data: { user_id: user.id, file_key: key } });
}

export async function deleteSignature(signer: SignerFixture): Promise<void> {
  await prisma.userSignature.updateMany({ where: { user: { account_id: signer.accountId }, deactivated_at: null }, data: { deactivated_at: new Date() } });
}

export type PreferredKind = "FFO" | "FP_LOCAL" | "FP_IMPORT" | "NONE";

const SUPPLIER_SHAPE: Record<Exclude<PreferredKind, "NONE">, { is_fragrance: boolean; source: "LOCAL" | "IMPORT" }> = {
  FFO: { is_fragrance: true, source: "IMPORT" },
  FP_LOCAL: { is_fragrance: false, source: "LOCAL" },
  FP_IMPORT: { is_fragrance: false, source: "IMPORT" },
};

/** Points the preferred supplier of an RM item at a kind. NONE removes every supplier: the category fallback decides (FP_IMPORT here). */
export async function setPreferred(itemId: string, kind: PreferredKind): Promise<void> {
  await prisma.itemSupplier.deleteMany({ where: { item_id: itemId } });
  if (kind !== "NONE") await attachItemPreferred(itemId, kind);
}

let itemSupplierCounter = 0;
async function attachItemPreferred(itemId: string, kind: Exclude<PreferredKind, "NONE">) {
  itemSupplierCounter += 1;
  const shape = SUPPLIER_SHAPE[kind];
  await itemFixture.addSupplier(itemId, `X${itemSupplierCounter}`, { fragrance: shape.is_fragrance, source: shape.source });
}

/** An RM item (type RM) with the preferred supplier of the kind. Its Work Orders fill the RM_GROUP unit of that group. */
export async function createItemRm(suffix: string, kind: PreferredKind) {
  const item = await itemFixture.createRm({ sku: `${WOSG}${suffix}` });
  if (kind !== "NONE") await attachItemPreferred(item.id, kind);
  return item;
}

/** An RM item with the excluded SKU of the Recommendation list. It has no supplier: the category fallback puts it in FP_IMPORT. */
export async function createExcludedItem() {
  const sample = await itemFixture.createRm({ sku: `${WOSG}EXCL-SAMPLE` });
  return prisma.item.update({ where: { id: sample.id }, data: { sku: EXCLUDED_ITEM_SKU, name: EXCLUDED_ITEM_NAME }, select: { id: true, sku: true } });
}

export const deleteRm = (itemId: string) => prisma.item.update({ where: { id: itemId }, data: { deleted_at: new Date() } });

export const ACTOR = "wosg.writer@wosg.test";

export async function createWorkOrder(
  rmId: string,
  quantity: number,
  options: { period?: { month: number; year: number }; status?: "DRAFT" | "APPROVED"; source?: "GENERAL" | "DISCONTINUE" } = {},
) {
  const period = options.period ?? PERIOD;
  const item = await itemOf(rmId);
  return prisma.rMWorkOrder.create({
    data: { item_id: rmId, item_type: item.type, ...period, quantity: new Prisma.Decimal(quantity), status: options.status ?? "DRAFT", source: options.source ?? "GENERAL", created_by: ACTOR, updated_by: ACTOR },
  });
}

export function setQuantity(workOrderId: number, quantity: number) {
  return prisma.rMWorkOrder.update({ where: { id: workOrderId }, data: { quantity: new Prisma.Decimal(quantity), version: { increment: 1 } } });
}

export async function approve(workOrderId: number, approver: SignerFixture) {
  return prisma.rMWorkOrder.update({
    where: { id: workOrderId },
    data: {
      status: "APPROVED", approved_by: approver.email, approved_at: new Date(), approved_by_name: approver.name,
      approved_signature_id: approver.signatureId, version: { increment: 1 },
    },
  });
}

export async function setCorrection(rmId: string, quantity: number | null, reason: string | null, period = PERIOD) {
  const item = await itemOf(rmId);
  return prisma.rMRecommendationCorrection.upsert({
    where: { item_id_month_year: { item_id: rmId, ...period } },
    create: { item_id: rmId, item_type: item.type, ...period, quantity: quantity === null ? null : new Prisma.Decimal(quantity), reason, created_by: ACTOR },
    update: { quantity: quantity === null ? null : new Prisma.Decimal(quantity), reason },
  });
}

export function clearCorrection(rmId: string, period = PERIOD) {
  return prisma.rMRecommendationCorrection.deleteMany({ where: { item_id: rmId, ...period } });
}

// --- Unit stages for other test files (workflow change) ---
// A test that approves a Work Order or adds it to a PO needs a DIAJUKAN or DIRILIS unit. These helpers write the maker and
// approver rows straight into the table, signed against the fingerprint of the unit now. Call them after the last WO of the unit exists:
// a later change makes the maker row stale (DRAFT). Rows carry the "@wosg.test" suffix, so `cleanupUnitFixtures` removes them.
// They are the legacy unit fixture (recommendation approval T10, BR20): each unit also gets its legacy row, so the old
// endpoints and the old stages keep answering it. A new-flow unit uses `setRecommendationStage` (fixtures/recommendation-units.ts).
const UNIT_FIXTURE_EMAIL = "wosg.unit.fixture@wosg.test";

type UnitFixtureStage = "DIAJUKAN" | "DIRILIS";

async function unitsOfIds(workOrderIds: number[]) {
  const rows = await prisma.rMWorkOrder.findMany({
    where: { id: { in: workOrderIds } },
    select: { id: true, rm_id: true, item_id: true, month: true, year: true, source: true, prodev_projection_id: true },
  });
  const units = await unitsOfWorkOrders(prisma, rows);
  const byKey = new Map<string, NonNullable<(typeof units)[number]>>();
  for (const unit of units) if (unit) byKey.set(JSON.stringify(unit), unit);
  return [...byKey.values()];
}

/** Sets the stage of the units of these WOs: the maker row (DIAJUKAN), plus the approver row (DIRILIS). Replaces any active row. */
export async function setUnitStage(workOrderIds: number[], stage: UnitFixtureStage): Promise<void> {
  const units = await unitsOfIds(workOrderIds);
  await markLegacyUnits(units);
  for (const unit of units) {
    const content = await loadUnitContent(prisma, unit);
    const where = {
      scope: unit.scope, month: unit.month, year: unit.year, ended_at: null,
      ...(unit.scope === "RM_GROUP" ? { planning_group: unit.group } : {}),
      ...(unit.scope === "PRODEV" ? { prodev_projection_id: unit.projectionId } : {}),
    };
    await prisma.recommendationSignOff.updateMany({ where, data: { ended_at: new Date(), ended_by: UNIT_FIXTURE_EMAIL, end_reason: "REVOKED" } });
    const base = {
      scope: unit.scope, month: unit.month, year: unit.year,
      planning_group: unit.scope === "RM_GROUP" ? unit.group : null,
      prodev_projection_id: unit.scope === "PRODEV" ? unit.projectionId : null,
      fingerprint: content.fingerprint, signer_account_id: "wosg-unit-fixture", signer_email: UNIT_FIXTURE_EMAIL, signer_name: "Unit Fixture",
    };
    await prisma.recommendationSignOff.create({ data: { ...base, role: "MAKER" } });
    if (stage === "DIRILIS") await prisma.recommendationSignOff.create({ data: { ...base, role: "APPROVER" } });
  }
}

/** A legacy unit without a sign-off row: the old stage DRAFT of the units of these WOs (BR20). */
export async function markLegacyUnitsOf(workOrderIds: number[]): Promise<void> {
  await markLegacyUnits(await unitsOfIds(workOrderIds));
}

export const submitUnitsOf = (workOrderIds: number[]) => setUnitStage(workOrderIds, "DIAJUKAN");
export const releaseUnitsOf = (workOrderIds: number[]) => setUnitStage(workOrderIds, "DIRILIS");

/**
 * Writes the MAKER row that the removed old maker sign wrote (purchase-estimate BR14): the signer name and the active signature
 * come from the account, as before. The sign had no gate here, so a test of a kept reader or gate uses it as setup. It marks
 * nothing legacy and checks nothing. Returns the view of the unit.
 */
export async function signMaker(unit: SignOffUnit, fingerprint: string, actor: { id: string; email: string }) {
  const signature = await findActiveSignature(prisma, actor.id);
  await prisma.recommendationSignOff.create({
    data: {
      ...unitShape(unit),
      fingerprint,
      role: "MAKER",
      signer_account_id: actor.id,
      signer_email: actor.email,
      signer_name: await resolveAccountName(prisma, actor.id, actor.email),
      user_signature_id: signature?.id ?? null,
    },
  });
  return viewSignOff(prisma, unit);
}

/** Writes the APPROVER row that the removed old approver sign wrote: same fingerprint as the maker row. No gate, no check. */
export async function signApprover(unit: SignOffUnit, fingerprint: string, actor: { id: string; email: string }) {
  const signature = await findActiveSignature(prisma, actor.id);
  await prisma.recommendationSignOff.create({
    data: {
      ...unitShape(unit),
      fingerprint,
      role: "APPROVER",
      signer_account_id: actor.id,
      signer_email: actor.email,
      signer_name: await resolveAccountName(prisma, actor.id, actor.email),
      user_signature_id: signature?.id ?? null,
    },
  });
}

/** Ends the active MAKER row of the unit as the removed old maker revoke did (end reason REVOKED). */
export async function revokeMaker(unit: SignOffUnit, actor: { email: string }): Promise<void> {
  await prisma.recommendationSignOff.updateMany({
    where: { ...unitShape(unit), role: "MAKER", ended_at: null },
    data: { ended_at: new Date(), ended_by: actor.email, end_reason: "REVOKED" },
  });
}

/** Ends the active rows of the units of these WOs (back to DRAFT), as a maker revoke after an approver revoke. */
export async function withdrawUnitsOf(workOrderIds: number[]): Promise<void> {
  for (const unit of await unitsOfIds(workOrderIds)) {
    await prisma.recommendationSignOff.updateMany({
      where: {
        scope: unit.scope, month: unit.month, year: unit.year, ended_at: null,
        ...(unit.scope === "RM_GROUP" ? { planning_group: unit.group } : {}),
        ...(unit.scope === "PRODEV" ? { prodev_projection_id: unit.projectionId } : {}),
      },
      data: { ended_at: new Date(), ended_by: UNIT_FIXTURE_EMAIL, end_reason: "REVOKED" },
    });
  }
}

/**
 * Deletes the rows that `setUnitStage` and `markLegacyUnitsOf` wrote (N5 order, then the legacy rows).
 * Call it in beforeEach and afterEach of a file that uses the helpers, before a Projection delete.
 */
export async function cleanupUnitFixtures(): Promise<void> {
  await deleteSignOffRows({ signer_email: UNIT_FIXTURE_EMAIL });
  await cleanupLegacyUnits();
}
