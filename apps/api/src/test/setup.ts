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
  await prisma.purchaseOrderBulkRequest.deleteMany();
  // QC rows reference PO, receipt, lot, and warehouse rows (RESTRICT FKs): delete children first,
  // reversals before their originals, and corrections before their source events.
  // One transaction: the deferred trigger qc_arrival_sj_document checks at commit, when the arrivals are gone.
  await prisma.$transaction(async (tx) => {
    // The sampling guards and the guard of the count lines and the baris cacat refuse a row delete, a plan row or a baris cacat
    // restricts its decision, and a line restricts its count (L144, L290). A batch change restricts its lot, and its guard refuses
    // a row delete (final-decision I14). A revision of the BA texts does the same with its decision or count (form-templates I6).
    // A special test is frozen and restricts its decision and its version (special-test S13).
    // An order of a full inspection is frozen and restricts its count or decision (full-inspection I2).
    // PostgreSQL truncates a referenced table only with every table that references it in the same command: qc_decision_defects
    // reference the special tests, and the items, corrections, attachments, and audit events reference qc_issues; returns,
    // settlements, and the dormant S4-2c releases reference the items (pg_constraint, special-test plan N6).
    // TRUNCATE fires no row trigger and rolls back with this transaction. It runs first: attachments and audit events
    // restrict their handovers, and every truncated row goes before the decision and lot deletes.
    await tx.$executeRaw`
      TRUNCATE TABLE "qc_attachments", "qc_audit_events",
        "qc_issue_corrections", "qc_returns", "qc_loan_settlements", "qc_issue_releases", "qc_issue_items", "qc_issues",
        "qc_decision_special_tests",
        "qc_sampling_cells", "qc_sampling_ranges", "qc_decision_sampling_plans",
        "qc_sampling_standard_events", "qc_sampling_standards",
        "qc_count_box_findings", "qc_count_box_lines", "qc_lot_box_lines",
        "qc_decision_defect_photos", "qc_decision_defects", "qc_lot_batch_changes", "qc_hold_actions", "qc_full_inspections"`;
    await tx.qCApproval.deleteMany();
    await tx.qCHandoverItem.deleteMany();
    await tx.qCHandover.deleteMany();
    await tx.purchaseReceiptQuantityCorrection.deleteMany({ where: { reversal_of_id: { not: null } } });
    await tx.purchaseReceiptQuantityCorrection.deleteMany();
    // Reject follow-ups restrict their decision, lot, and voiding correction (L144).
    await tx.purchaseRejectFollowup.deleteMany();
    await tx.qCIncomingCorrection.deleteMany();
    // A later decision restricts the decision with its cacat sampel.
    await tx.qCDecision.deleteMany({ where: { sample_decision_id: { not: null } } });
    await tx.qCDecision.deleteMany();
    // A count difference restricts its count (L290). The notifications of payments go with the PO rows below.
    await tx.notification.deleteMany({ where: { count_id: { not: null } } });
    await tx.qCCount.deleteMany();
    await tx.qCLot.deleteMany();
    await tx.qCIncomingItem.deleteMany();
    await tx.qCIncoming.deleteMany();
  }, { timeout: 60_000 });
  await prisma.purchaseReceiptItem.deleteMany();
  // A receive difference restricts its receipt (receive-quantity-difference, L144).
  await prisma.notification.deleteMany({ where: { receipt_id: { not: null } } });
  await prisma.purchaseReceipt.deleteMany();
  await prisma.purchaseApprovalCorrection.deleteMany();
  await prisma.purchaseApproval.deleteMany();
  // The PO ETA row restricts its PO (PU4 T12): before the PO deletes.
  await prisma.purchaseTrackingPoEta.deleteMany();
  await prisma.purchaseOrderChange.deleteMany();
  // PU2 action keys carry no FK to a PO (BR18); a scratch row would otherwise outlive the run.
  await prisma.purchaseOrderActionRequest.deleteMany();
  // Tracking rows restrict their PO and PO Items (L144): changes, then allocations, then their
  // shipments, then production, all before PO Items and POs.
  await prisma.purchaseTrackingChange.deleteMany();
  await prisma.purchaseTrackingShipmentItem.deleteMany();
  await prisma.purchaseTrackingShipment.deleteMany();
  // Batches restrict their PO and PO Items (L144): before the summary production row and both parents.
  await prisma.purchaseTrackingProductionBatch.deleteMany();
  await prisma.purchaseTrackingProduction.deleteMany();
  // The remark row restricts its PO (L290).
  await prisma.purchaseTrackingPoRemark.deleteMany();
  // Payment term documents restrict their PO.
  await prisma.purchaseOrderPaymentTermDocument.deleteMany();
  // Notifications restrict their PO and their payment (L290): before both.
  await prisma.notification.deleteMany();
  // Payment reminders restrict their PO, and a reminder notification restricts its reminder: after the notifications, before the PO (T18, L144).
  await prisma.purchaseOrderPaymentReminder.deleteMany();
  // Ledger payments restrict their PO and their legacy term (L144).
  // A term that a payment created restricts that payment (po-payment-term BR6, L290).
  await prisma.purchaseOrderPaymentTerm.updateMany({ data: { created_by_payment_id: null } });
  await prisma.purchaseOrderPayment.deleteMany();
  // Recommendation approval: unit events and allocations restrict their APPROVER sign-off row,
  // and an APPROVER row restricts its MAKER row (L144). Events, allocations, APPROVER rows, then MAKER rows.
  await prisma.recommendationUnitEvent.deleteMany();
  // D9 repair audit rows: no FK (R30), so any order works; delete them next to the allocations (T6, L137).
  await prisma.pOAllocationCancelRepair.deleteMany();
  await prisma.pOWorkOrderAllocation.deleteMany();
  await prisma.recommendationSignOff.deleteMany({ where: { role: "APPROVER" } });
  await prisma.recommendationSignOff.deleteMany();
  await prisma.recommendationActionRequest.deleteMany();
  await prisma.purchaseOrderItem.deleteMany();
  // PU3 signed documents restrict their PO and their revision; revisions restrict their PO (BR4, BR19): documents, revisions, then the PO rows.
  await prisma.purchaseOrderSignedDocument.deleteMany();
  await prisma.purchaseOrderRevision.deleteMany();
  // The number registry rows go with their PO (ON DELETE CASCADE); the delete guard refuses a direct
  // delete while the PO exists (po-number-format N1).
  await prisma.purchaseOrder.deleteMany();
  // Charges cascade with their PO; drop test-created categories but keep the migration's system row.
  await prisma.purchaseChargeCategory.deleteMany({ where: { is_system: false } });
  await prisma.purchaseDocumentSequence.deleteMany();
  await prisma.purchaseOrderNumberSequence.deleteMany();
  await prisma.stockDocumentSequence.deleteMany();
  // Transfer rows restrict their Warehouses and RM/FG items (RESTRICT FKs): children first.
  // S7c1: an item stock movement points to its transfer (RESTRICT), so the movements go before the transfers.
  await prisma.itemStockMovement.deleteMany();
  // S12f: the history movements and snapshots restrict their item, Warehouse, outlet, and condition document (L144).
  // A correction points to its original (RESTRICT): corrections first, then the rest. They go before the condition documents below.
  await prisma.itemStockHistoryMovement.deleteMany({ where: { correction_of_id: { not: null } } });
  await prisma.itemStockHistoryMovement.deleteMany();
  await prisma.itemStockHistorySnapshot.deleteMany();
  // S7g: a sales import restricts its outlets and items; its movements went above. Lines, outlet rows, then the header.
  await prisma.itemStockSalesImportLine.deleteMany();
  await prisma.itemStockSalesImportOutlet.deleteMany();
  await prisma.itemStockSalesImport.deleteMany();
  await prisma.stockTransferEvent.deleteMany();
  await prisma.stockTransferResolution.deleteMany();
  await prisma.stockTransferReceiptItem.deleteMany();
  await prisma.stockTransferReceipt.deleteMany();
  await prisma.stockTransferItem.deleteMany();
  await prisma.stockTransfer.deleteMany();
  // Stock opname rows restrict their warehouse, accounts, and (S7c2) items (L144): corrections, decisions, lines, then the opnames.
  // They go before the items delete below. An item stock movement names its opname (RESTRICT): the movements went above.
  await prisma.stockOpnameCountCorrection.deleteMany();
  await prisma.stockOpnameDecision.deleteMany();
  await prisma.stockOpnameItem.deleteMany();
  await prisma.stockOpname.deleteMany();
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
  // A legacy unit restricts its Projection (L144).
  await prisma.recommendationLegacyUnit.deleteMany();
  await prisma.prodevProjection.deleteMany();
  // Projections restrict their Forecast Group; members' params go to NULL (SET NULL).
  // A group left by another owner blocks the seed, which fills only its own groups.
  await prisma.forecastGroup.deleteMany();
  await prisma.rMNeedOverride.deleteMany();
  await prisma.supplierMaterial.deleteMany();
  // Item supplier rows restrict their supplier (BR14): the reset must drop them before the
  // suppliers, or the Restrict FK fails the reset (L290).
  await prisma.itemSupplier.deleteMany();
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
  // The forecast settings row is a singleton (id 1) that outlives a per-file reset, and 27 test
  // files write it. Delete and create it again with no data, so the schema defaults are the one
  // source of its default state: a leftover `fg_forecast_active = false` switches the BOM safety
  // source to AVG_SALES and fails the RM planning source test in a full parallel run.
  await prisma.forecastSetting.deleteMany();
  await prisma.forecastSetting.create({ data: {} });
  await prisma.fGRecipeItem.deleteMany();
  await prisma.fGRecipe.deleteMany();
  // Anchor group items restrict their raw materials: delete them (and their groups) first.
  await prisma.rmAnchorGroupItem.deleteMany();
  await prisma.rmAnchorGroup.deleteMany();
  await prisma.rmForecastBuffer.deleteMany();
  await prisma.rawMaterial.deleteMany();
  await prisma.rawMatCategories.deleteMany();
  // Item issuance restricts its item and its channel (L144): it goes before both.
  await prisma.itemIssuance.deleteMany();
  // Item stock restricts its item and its Warehouse (L290): movements, then balances, before items and Warehouses.
  // S7b: attachments first, then the movements (they point to their document), then reversals before originals (RESTRICT FKs).
  await prisma.itemStockDocumentAttachment.deleteMany();
  // S7e: receipts and disposals restrict their Warehouse, outlet, and item (L290). Their movements went above and their attachments just now.
  // Receipt lines, then receipts, then disposal lines, then disposals.
  await prisma.itemStockOutletReturnLine.deleteMany();
  await prisma.itemStockOutletReturn.deleteMany();
  await prisma.itemStockDisposalLine.deleteMany();
  await prisma.itemStockDisposal.deleteMany();
  await prisma.itemStockConditionDocument.deleteMany({ where: { reversal_of_id: { not: null } } });
  await prisma.itemStockConditionDocument.deleteMany();
  await prisma.itemStockBalance.deleteMany();
  // Recipe lines restrict their component item, and a recipe restricts its FG item (L144): lines, then recipes, then items.
  await prisma.productionRecipeLine.deleteMany();
  await prisma.productionRecipe.deleteMany();
  // Import markers cascade with their item; they go first so the reset does not rely on the cascade.
  await prisma.productionRecipeImportGroup.deleteMany();
  // S3b-1 (ADR 0029): RM planning rows of an item restrict it (L290). The old RM cascade does not reach them
  // (they carry item_id, not rm_id), so they go before the items. Work Orders, changes, corrections, and notes went above.
  await prisma.rMForecast.deleteMany();
  await prisma.rMSafetyStock.deleteMany();
  await prisma.rmForecastModelDecision.deleteMany();
  // Item module (L144): items restrict their category, unit, and size, so they go before those parents.
  await prisma.item.deleteMany();
  // Items hold the composite FK (unit_conversion_id, unit_id) to unit_conversions (L290), and conversions restrict
  // their units: levels, then conversions, after items and before the units delete below.
  await prisma.unitConversionLevel.deleteMany();
  await prisma.unitConversion.deleteMany();
  await prisma.itemArchive.deleteMany();
  await prisma.itemCategory.deleteMany();
  await prisma.finishGood.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.fGIssuance.deleteMany();
  await prisma.outletWarehouse.deleteMany();
  // Supply rows restrict both Warehouses (L144): they go before the Warehouses.
  await prisma.warehouseSupply.deleteMany();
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

  // Seeded approver accounts of the purchase tests written before F1 (BR11). A PO decision no longer
  // reads the approver's Position; the accounts keep the system Role so those tests stay unchanged.
  // The F1 rule is covered by src/test/purchase/po/po.approval-hierarchy.test.ts.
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
