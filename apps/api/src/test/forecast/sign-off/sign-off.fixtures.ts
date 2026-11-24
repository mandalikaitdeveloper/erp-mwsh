import { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { loadUnitContent } from "../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { unitsOfWorkOrders } from "../../../modules/application/forecast/internal/sign-off/recommendation-stage.shared.js";

// Fixtures of the WO signature tests. Every row carries the "WOSG-" barcode prefix or the "@wosg.test" email
// suffix, so cleanup stays scoped. The period is far from the periods of other test files, because a
// Recommendation unit covers the whole month (the General WOs of every RM).
export const PERIOD = { month: 7, year: 2037 };
export const OTHER_MONTH = { month: 8, year: 2037 };
export const WOSG = "WOSG-";
const EMAIL_SUFFIX = "@wosg.test";
// The Recommendation list hides this barcode (EXCLUDED_FORECAST_RM_BARCODES); the slug keeps cleanup scoped.
const EXCLUDED_RM_SLUG = "wosg-excluded";
const EXCLUDED_BARCODE = "FO-ALK";

export type SignerFixture = Awaited<ReturnType<typeof createSigner>>;

/** Deletes sign-offs first: they restrict the signature rows and the Projections. */
export async function cleanupSignOff(): Promise<void> {
  await prisma.recommendationSignOff.deleteMany({ where: { signer_email: { endsWith: EMAIL_SUFFIX } } });
  const mine = { OR: [{ barcode: { startsWith: WOSG } }, { slug: EXCLUDED_RM_SLUG }] };
  // A PO draft made through the candidates path restricts the WO, the RM, and the supplier.
  const mySupplier = { supplier: { code: { startsWith: WOSG } } };
  await prisma.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po: mySupplier } } });
  await prisma.purchaseOrderItem.deleteMany({ where: { po: mySupplier } });
  await prisma.purchaseOrder.deleteMany({ where: mySupplier });
  await prisma.rMWorkOrderChange.deleteMany({ where: { rm: mine } });
  await prisma.rMWorkOrder.deleteMany({ where: { rm: mine } });
  await prisma.rMRecommendationCorrection.deleteMany({ where: { rm: mine } });
  await prisma.supplierMaterial.deleteMany({ where: { raw_material: mine } });
  await prisma.rawMaterial.deleteMany({ where: { OR: [{ barcode: { startsWith: WOSG } }, { slug: EXCLUDED_RM_SLUG }] } });
  await prisma.supplier.deleteMany({ where: { code: { startsWith: WOSG } } });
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

let supplierCounter = 0;
async function attachPreferred(rmId: string, shape: { is_fragrance: boolean; source: "LOCAL" | "IMPORT" }) {
  supplierCounter += 1;
  const code = `${WOSG}S${rmId.slice(0, 6)}${supplierCounter}`.slice(0, 15);
  const supplier = await prisma.supplier.create({
    data: { code, slug: code.toLowerCase(), name: code, ...shape, currency: "IDR", updated_by: "wosg@wosg.test" },
  });
  await prisma.supplierMaterial.create({
    data: { supplier_id: supplier.id, currency: "IDR", raw_material_id: rmId, unit_price: new Prisma.Decimal(1000), is_preferred: true },
  });
}

/** Points the preferred supplier of an RM at a kind. NONE removes every supplier: the category fallback decides (FP_IMPORT here). */
export async function setPreferred(rmId: string, kind: PreferredKind): Promise<void> {
  await prisma.supplierMaterial.deleteMany({ where: { raw_material_id: rmId } });
  if (kind === "NONE") return;
  await attachPreferred(rmId, SUPPLIER_SHAPE[kind]);
}

export async function createRm(suffix: string, kind: PreferredKind) {
  const barcode = `${WOSG}${suffix}`;
  const rm = await prisma.rawMaterial.create({ data: { barcode, slug: barcode.toLowerCase(), name: `RM ${suffix}`, is_others: false } });
  await setPreferred(rm.id, kind);
  return rm;
}

/** An RM with the excluded barcode of the Recommendation list. It has no supplier: the category fallback puts it in FP_IMPORT. */
export function createExcludedRm() {
  return prisma.rawMaterial.create({ data: { barcode: EXCLUDED_BARCODE, slug: EXCLUDED_RM_SLUG, name: "RM excluded", is_others: false } });
}

export const deleteRm = (rmId: string) => prisma.rawMaterial.update({ where: { id: rmId }, data: { deleted_at: new Date() } });

export const ACTOR = "wosg.writer@wosg.test";

export function createWorkOrder(
  rmId: string,
  quantity: number,
  options: { period?: { month: number; year: number }; status?: "DRAFT" | "APPROVED"; source?: "GENERAL" | "DISCONTINUE" } = {},
) {
  const period = options.period ?? PERIOD;
  return prisma.rMWorkOrder.create({
    data: { rm_id: rmId, ...period, quantity: new Prisma.Decimal(quantity), status: options.status ?? "DRAFT", source: options.source ?? "GENERAL", created_by: ACTOR, updated_by: ACTOR },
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

export function setCorrection(rmId: string, quantity: number | null, reason: string | null, period = PERIOD) {
  return prisma.rMRecommendationCorrection.upsert({
    where: { rm_id_month_year: { rm_id: rmId, ...period } },
    create: { rm_id: rmId, ...period, quantity: quantity === null ? null : new Prisma.Decimal(quantity), reason, created_by: ACTOR },
    update: { quantity: quantity === null ? null : new Prisma.Decimal(quantity), reason },
  });
}

export function clearCorrection(rmId: string, period = PERIOD) {
  return prisma.rMRecommendationCorrection.deleteMany({ where: { rm_id: rmId, ...period } });
}

// --- Unit stages for other test files (workflow change) ---
// A test that approves a Work Order or adds it to a PO needs a DIAJUKAN or DIRILIS unit. These helpers write the maker and
// approver rows straight into the table, signed against the fingerprint of the unit now. Call them after the last WO of the unit exists:
// a later change makes the maker row stale (DRAFT). Rows carry the "@wosg.test" suffix, so `cleanupUnitFixtures` removes them.
const UNIT_FIXTURE_EMAIL = "wosg.unit.fixture@wosg.test";

type UnitFixtureStage = "DIAJUKAN" | "DIRILIS";

async function unitsOfIds(workOrderIds: number[]) {
  const rows = await prisma.rMWorkOrder.findMany({
    where: { id: { in: workOrderIds } },
    select: { id: true, rm_id: true, month: true, year: true, source: true, prodev_projection_id: true },
  });
  const units = await unitsOfWorkOrders(prisma, rows);
  const byKey = new Map<string, NonNullable<(typeof units)[number]>>();
  for (const unit of units) if (unit) byKey.set(JSON.stringify(unit), unit);
  return [...byKey.values()];
}

/** Sets the stage of the units of these WOs: the maker row (DIAJUKAN), plus the approver row (DIRILIS). Replaces any active row. */
export async function setUnitStage(workOrderIds: number[], stage: UnitFixtureStage): Promise<void> {
  for (const unit of await unitsOfIds(workOrderIds)) {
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

export const submitUnitsOf = (workOrderIds: number[]) => setUnitStage(workOrderIds, "DIAJUKAN");
export const releaseUnitsOf = (workOrderIds: number[]) => setUnitStage(workOrderIds, "DIRILIS");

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

/** Deletes the rows that `setUnitStage` wrote. Call it in beforeEach and afterEach of a file that uses the helpers. */
export const cleanupUnitFixtures = () => prisma.recommendationSignOff.deleteMany({ where: { signer_email: UNIT_FIXTURE_EMAIL } });
