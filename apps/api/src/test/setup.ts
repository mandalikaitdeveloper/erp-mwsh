import prisma from '../config/prisma.js';
import { redisClient } from '../config/redis.js';
import { getAllPermissions } from '../lib/permissions.js';
import { assertCurrentTestEnvironment } from './test-environment.js';

const ALL_PERM_KEYS = getAllPermissions().map((p) => p.key);

export const TEST_SUPERADMIN_ID = "aaaaaaaa-0000-0000-0000-000000000001";
export const TEST_STAFF_ID      = "aaaaaaaa-0000-0000-0000-000000000002";

export async function resetDatabase(): Promise<void> {
  await assertCurrentTestEnvironment();
  await prisma.purchaseOrderDeletionAudit.deleteMany();
  await prisma.purchaseReceiptItem.deleteMany();
  await prisma.purchaseReceipt.deleteMany();
  await prisma.purchaseApprovalCorrection.deleteMany();
  await prisma.purchaseApproval.deleteMany();
  await prisma.purchaseOrderChange.deleteMany();
  await prisma.pOWorkOrderAllocation.deleteMany();
  await prisma.purchaseOrderItem.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  // Charges cascade with their PO; drop test-created categories but keep the migration's system row.
  await prisma.purchaseChargeCategory.deleteMany({ where: { is_system: false } });
  await prisma.purchaseDocumentSequence.deleteMany();
  await prisma.rMWorkOrderChange.deleteMany();
  await prisma.rMRecommendationCorrection.deleteMany();
  await prisma.rMWorkOrder.deleteMany();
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
  await prisma.rawMaterial.deleteMany();
  await prisma.rawMatCategories.deleteMany();
  await prisma.finishGood.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.fGIssuance.deleteMany();
  await prisma.outletWarehouse.deleteMany();
  await prisma.warehouse.deleteMany();
  await prisma.unit.deleteMany();
  await prisma.issuanceChannel.deleteMany();
  await prisma.fGSheetSyncFailure.deleteMany();
  await prisma.rawMaterialSheetSyncFailure.deleteMany();
  await prisma.integrationApiKey.deleteMany();
  await prisma.integrationClient.deleteMany();
  await prisma.loggingActivity.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.suspiciousActivity.deleteMany();
  await prisma.account.deleteMany();    // cascades → user → addresses
  await seedPositions();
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

async function seedPositions(): Promise<void> {
  const systemDiv = await prisma.division.upsert({
    where:  { slug: 'system' },
    update: {},
    create: { name: 'System', slug: 'system' },
  });

  const superadminPos = await prisma.position.upsert({
    where:  { slug: 'superadmin' },
    update: { permissions: ALL_PERM_KEYS },
    create: {
      division_id: systemDiv.id,
      name:        'Super Admin',
      slug:        'superadmin',
      permissions: ALL_PERM_KEYS,
      is_system:   true,
    },
  });

  const staffPos = await prisma.position.upsert({
    where:  { slug: 'staff' },
    update: {},
    create: {
      division_id: systemDiv.id,
      name:        'Staff',
      slug:        'staff',
      permissions: [],
      is_system:   true,
    },
  });

  // Seed fixed test accounts for route tests — required by requireActive middleware
  await prisma.account.create({
    data: {
      id:          TEST_SUPERADMIN_ID,
      email:       'superadmin@test.local',
      password:    'dummy-not-used-in-token-tests',
      status:      'ACTIVE',
      position_id: superadminPos.id,
    },
  });

  await prisma.account.create({
    data: {
      id:          TEST_STAFF_ID,
      email:       'staff@test.local',
      password:    'dummy-not-used-in-token-tests',
      status:      'ACTIVE',
      position_id: staffPos.id,
    },
  });
}

export async function flushRedis(): Promise<void> {
  await assertCurrentTestEnvironment();
  await redisClient.flushdb();
}
