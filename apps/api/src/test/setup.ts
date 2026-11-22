import prisma from '../config/prisma.js';
import { redisClient } from '../config/redis.js';
import { seedRbac } from '../../prisma/seed-data/rbac.js';
import { assertCurrentTestEnvironment } from './test-environment.js';
import { ensureSystemWarehouse, resetTransferPolicy } from './fixtures/system-warehouse.js';

export const TEST_SUPERADMIN_ID = "aaaaaaaa-0000-0000-0000-000000000001";
export const TEST_STAFF_ID      = "aaaaaaaa-0000-0000-0000-000000000002";
export const LEGACY_PO_APPROVER_EMAILS = [
  "approver@example.test",
  "third-party@example.test",
  "kepala@example.com",
  "approver@test.local",
  "approver@po-route.test",
  "po-amend@test.local.approver",
  "po-payable@test.local.approver",
  "po-termdoc@test.local.approver",
  "po-service@test.local.approver",
] as const;
export const TEST_DIVISION_SLUG = "test-unit";

export async function resetDatabase(): Promise<void> {
  await assertCurrentTestEnvironment();
  await prisma.purchaseOrderDeletionAudit.deleteMany();
  // QC rows reference PO, receipt, lot, and warehouse rows (RESTRICT FKs): delete children first,
  // reversals before their originals, and corrections before their source events.
  await prisma.qCAttachment.deleteMany();
  await prisma.qCAuditEvent.deleteMany();
  await prisma.qCApproval.deleteMany();
  await prisma.qCHandoverItem.deleteMany();
  await prisma.qCHandover.deleteMany();
  await prisma.qCIssueCorrection.deleteMany();
  await prisma.qCReturn.deleteMany();
  await prisma.qCLoanSettlement.deleteMany();
  await prisma.qCIssueItem.deleteMany();
  await prisma.qCIssue.deleteMany();
  await prisma.purchaseReceiptQuantityCorrection.deleteMany({ where: { reversal_of_id: { not: null } } });
  await prisma.purchaseReceiptQuantityCorrection.deleteMany();
  // Reject follow-ups restrict their decision, lot, and voiding correction, and corrections restrict them (L144).
  await prisma.purchaseRejectFollowup.deleteMany();
  await prisma.qCIncomingCorrection.deleteMany();
  await prisma.qCDecision.deleteMany();
  await prisma.qCCount.deleteMany();
  await prisma.qCLot.deleteMany();
  await prisma.qCIncomingItem.deleteMany();
  await prisma.qCIncoming.deleteMany();
  await prisma.purchaseReceiptItem.deleteMany();
  await prisma.purchaseReceipt.deleteMany();
  await prisma.purchaseApprovalCorrection.deleteMany();
  await prisma.purchaseApproval.deleteMany();
  await prisma.purchaseOrderChange.deleteMany();
  // Tracking rows restrict their PO and PO Items (L144): changes, then allocations, then their
  // shipments, then production, all before PO Items and POs.
  await prisma.purchaseTrackingChange.deleteMany();
  await prisma.purchaseTrackingShipmentItem.deleteMany();
  await prisma.purchaseTrackingShipment.deleteMany();
  await prisma.purchaseTrackingProduction.deleteMany();
  // Payment term documents restrict their PO.
  await prisma.purchaseOrderPaymentTermDocument.deleteMany();
  await prisma.pOWorkOrderAllocation.deleteMany();
  await prisma.purchaseOrderItem.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  // Charges cascade with their PO; drop test-created categories but keep the migration's system row.
  await prisma.purchaseChargeCategory.deleteMany({ where: { is_system: false } });
  await prisma.purchaseDocumentSequence.deleteMany();
  await prisma.stockDocumentSequence.deleteMany();
  // Transfer rows restrict their Warehouses and RM/FG items (RESTRICT FKs): children first.
  await prisma.stockTransferEvent.deleteMany();
  await prisma.stockTransferResolution.deleteMany();
  await prisma.stockTransferReceiptItem.deleteMany();
  await prisma.stockTransferReceipt.deleteMany();
  await prisma.stockTransferItem.deleteMany();
  await prisma.stockTransfer.deleteMany();
  await prisma.rMWorkOrderChange.deleteMany();
  await prisma.rMRecommendationCorrection.deleteMany();
  // RM notes restrict their RM; the revision log has no other parent.
  await prisma.rmPlanningNoteRevision.deleteMany();
  await prisma.rmPlanningNote.deleteMany();
  await prisma.rMWorkOrder.deleteMany();
  // Discontinue anchors restrict their FG and RM; the batch table has no FK.
  await prisma.discontinueWorkOrderBatch.deleteMany();
  await prisma.discontinueAnchor.deleteMany();
  // Prodev rows reference their Projection (CASCADE) and the Work Orders above (RESTRICT):
  // children first, then members, then the Projection.
  await prisma.prodevWorkOrderBatch.deleteMany();
  await prisma.prodevRecommendationCorrection.deleteMany();
  await prisma.prodevForecast.deleteMany();
  await prisma.prodevSalesCopy.deleteMany();
  await prisma.prodevProjectionMember.deleteMany();
  await prisma.prodevProjection.deleteMany();
  // Projections restrict their Forecast Group; members' params go to NULL (SET NULL).
  // A group left by another owner blocks the seed, which fills only its own groups.
  await prisma.forecastGroup.deleteMany();
  await prisma.rMNeedOverride.deleteMany();
  await prisma.supplierMaterial.deleteMany();
  await prisma.rMIssuance.deleteMany();
  // Forecast/stock/recipe residue must be cleared before their rawMaterial /
  // finishGood parents — they are never cleared per-file, and a mid-run abort
  // leaves rows that poison a later full-suite run (observed as intermittent
  // forecast.service / forecast worker / receipt flakes).
  // Condition documents: attachments and linked movements first, then reversals before their originals (RESTRICT FKs).
  await prisma.stockDocumentAttachment.deleteMany();
  await prisma.stockMovement.deleteMany({ where: { condition_document_id: { not: null } } });
  await prisma.stockConditionDocument.deleteMany({ where: { reversal_of_id: { not: null } } });
  await prisma.stockConditionDocument.deleteMany();
  await prisma.rMStock.deleteMany();
  await prisma.fGStock.deleteMany();
  await prisma.finishGoodForecastParam.deleteMany();
  await prisma.fGSafetyStock.deleteMany();
  await prisma.forecast.deleteMany();
  await prisma.fGRecipeItem.deleteMany();
  await prisma.fGRecipe.deleteMany();
  // Anchor group items restrict their raw materials: delete them (and their groups) first.
  await prisma.rmAnchorGroupItem.deleteMany();
  await prisma.rmAnchorGroup.deleteMany();
  await prisma.rmForecastBuffer.deleteMany();
  await prisma.rawMaterial.deleteMany();
  await prisma.rawMatCategories.deleteMany();
  await prisma.finishGood.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.fGIssuance.deleteMany();
  await prisma.outletWarehouse.deleteMany();
  // Keep the system Warehouse "Dalam Perjalanan" (ADR 0009): the migration inserts it once.
  await prisma.warehouse.deleteMany({ where: { stock_role: { not: "IN_TRANSIT" } } });
  await ensureSystemWarehouse();
  await resetTransferPolicy();
  await prisma.unit.deleteMany();
  await prisma.issuanceChannel.deleteMany();
  await prisma.fGSheetSyncFailure.deleteMany();
  await prisma.rawMaterialSheetSyncFailure.deleteMany();
  await prisma.integrationStockDocument.deleteMany();
  await prisma.integrationStockLocation.deleteMany();
  await prisma.integrationApiKey.deleteMany();
  await prisma.integrationSsoPermission.deleteMany();
  await prisma.integrationClient.deleteMany();
  await prisma.loggingActivity.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.suspiciousActivity.deleteMany();
  await prisma.account.deleteMany();    // cascades → user → addresses
  await seedRbacFixtures();
  await ensureLegacyChargeCategory();
}

export const LEGACY_CHARGE_CATEGORY_SLUG = "legacy-other";

// The migration inserts this row; recreate it if a test database was built without it.
export async function ensureLegacyChargeCategory(): Promise<void> {
  await prisma.purchaseChargeCategory.upsert({
    where: { slug: LEGACY_CHARGE_CATEGORY_SLUG },
    create: { slug: LEGACY_CHARGE_CATEGORY_SLUG, name: "Biaya lain (legacy)", treatment: "LANDED_COST", billed_by: "SUPPLIER", is_system: true },
    update: {},
  });
}

async function seedRbacFixtures(): Promise<void> {
  await seedRbac(prisma);

  // Before #109 this setup stored `staff` as a system Position. Delegation reads
  // is_system from the DB, so the test staff Role must be a ranked non-system level.
  const staff = await prisma.position.findUniqueOrThrow({ where: { slug: 'staff' } });
  if (staff.is_system || staff.rank === null) {
    const max = await prisma.position.aggregate({ _max: { rank: true }, where: { is_system: false } });
    await prisma.position.update({
      where: { id: staff.id },
      data: { is_system: false, rank: (max._max.rank ?? 0) + 1 },
    });
  }

  const testUnit = await prisma.division.upsert({
    where:  { slug: TEST_DIVISION_SLUG },
    update: { parent_id: null, deleted_at: null },
    create: { name: 'Test Unit', slug: TEST_DIVISION_SLUG },
  });
  const superadminRole = await prisma.role.findUniqueOrThrow({ where: { slug: 'superadmin' } });
  const staffRole = await prisma.role.upsert({
    where:  { slug: 'staff' },
    update: { division_id: testUnit.id, position_id: staff.id, permissions: [] },
    create: { slug: 'staff', division_id: testUnit.id, position_id: staff.id, permissions: [] },
  });

  // Fixed test accounts for route tests — required by requireActive middleware.
  await prisma.account.create({
    data: {
      id:       TEST_SUPERADMIN_ID,
      email:    'superadmin@test.local',
      password: 'dummy-not-used-in-token-tests',
      status:   'ACTIVE',
      role_id:  superadminRole.id,
    },
  });

  // #110: a PO decision now reads the approver's Position from the DB (BR4: a submitter without a
  // ranked account can be decided only by a system account). These are the approver emails of the
  // purchase tests written before the hierarchy rule; they get the system Role so those tests keep
  // checking numbering, rates, and corrections. The hierarchy itself is covered by
  // src/test/purchase/po/po.approval-hierarchy.test.ts with ranked accounts.
  for (const email of LEGACY_PO_APPROVER_EMAILS) {
    await prisma.account.create({
      data: { email, password: 'dummy-not-used-in-token-tests', status: 'ACTIVE', role_id: superadminRole.id },
    });
  }

  await prisma.account.create({
    data: {
      id:       TEST_STAFF_ID,
      email:    'staff@test.local',
      password: 'dummy-not-used-in-token-tests',
      status:   'ACTIVE',
      role_id:  staffRole.id,
    },
  });
}

export async function flushRedis(): Promise<void> {
  await assertCurrentTestEnvironment();
  await redisClient.flushdb();
}
