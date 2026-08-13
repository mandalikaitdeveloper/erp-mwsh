import prisma from '../config/prisma.js';
import { redisClient } from '../config/redis.js';
import { getAllPermissions } from '../lib/permissions.js';

const ALL_PERM_KEYS = getAllPermissions().map((p) => p.key);

export const TEST_SUPERADMIN_ID = "aaaaaaaa-0000-0000-0000-000000000001";
export const TEST_STAFF_ID      = "aaaaaaaa-0000-0000-0000-000000000002";

export async function resetDatabase(): Promise<void> {
  await prisma.purchaseReceiptItem.deleteMany();
  await prisma.purchaseReceipt.deleteMany();
  await prisma.purchaseOrderChange.deleteMany();
  await prisma.pOWorkOrderAllocation.deleteMany();
  await prisma.purchaseOrderItem.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  await prisma.purchaseDocumentSequence.deleteMany();
  await prisma.rMWorkOrder.deleteMany();
  await prisma.supplierMaterial.deleteMany();
  await prisma.rMIssuance.deleteMany();
  await prisma.rawMaterial.deleteMany();
  await prisma.rawMatCategories.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.fGIssuance.deleteMany();
  await prisma.issuanceChannel.deleteMany();
  await prisma.fGSheetSyncFailure.deleteMany();
  await prisma.rawMaterialSheetSyncFailure.deleteMany();
  await prisma.loggingActivity.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.suspiciousActivity.deleteMany();
  await prisma.account.deleteMany();    // cascades → user → addresses
  await seedPositions();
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
  await redisClient.flushdb();
}
