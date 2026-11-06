-- AlterTable
ALTER TABLE "prodev_projection_members" ADD COLUMN     "fg_created" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "prodev_projections" ADD COLUMN     "group_adopted" BOOLEAN NOT NULL DEFAULT false;

