/*
  Warnings:

  - You are about to drop the column `deleted_at` on the `accounts` table. All the data in the column will be lost.

*/
-- DropIndex
DROP INDEX "accounts_deleted_at_idx";

-- DropIndex
DROP INDEX "outlets_code_trgm";

-- DropIndex
DROP INDEX "outlets_name_trgm";

-- DropIndex
DROP INDEX "warehouses_name_trgm";

-- AlterTable
ALTER TABLE "accounts" DROP COLUMN "deleted_at";
