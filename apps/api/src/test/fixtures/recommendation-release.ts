import { afterAll, afterEach, beforeEach } from "bun:test";
import prisma from "../../config/prisma.js";

// Release fixture of the recommendation approval (T10, N9). A test database runs only `test:setup`, so
// `approval_released_at` stays null and every endpoint of the new module answers 503 RECOMMENDATION_NOT_RELEASED.
// `useApprovalRelease` is the only way a test enables the new flow: no test writes the column itself.
export const APPROVAL_RELEASED_AT = new Date("2026-12-30T00:00:00.000Z");

async function writeApprovalRelease(value: Date | null): Promise<void> {
  // The singleton row (id 1) comes from migration 20261124090000 and outlives the per-file reset.
  await prisma.recommendationReleaseSetting.update({ where: { id: 1 }, data: { approval_released_at: value } });
}

/**
 * Sets `approval_released_at` before each test of the current describe and clears it after each test and at the end.
 * Call it inside the describe block that needs the released state; a test outside that block sees null.
 */
export function useApprovalRelease(at: Date = APPROVAL_RELEASED_AT): void {
  beforeEach(async () => {
    await writeApprovalRelease(at);
  });
  afterEach(async () => {
    await writeApprovalRelease(null);
  });
  afterAll(async () => {
    await writeApprovalRelease(null);
  });
}
