// Seeds only the purchase charge categories (and the Staff Purchasing picker permission).
// Safe on a database that already has data: unlike prisma/seed.ts it touches nothing else,
// and it never changes a category that already exists.
// Usage (apps/api): bun run db:seed:charge-categories
import prisma from "../src/config/prisma.js";
import { seedPurchaseChargeCategories } from "./seed-data/purchase-charge-categories.js";

const result = await seedPurchaseChargeCategories(prisma);
console.log(`Charge categories created: ${result.created}; Staff Purchasing picker permission ${result.permissionGranted ? "granted" : "already present or position missing"}.`);
await prisma.$disconnect();
process.exit(0);
