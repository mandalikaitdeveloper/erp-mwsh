-- CreateTable
CREATE TABLE "act_as_grant_divisions" (
    "account_id" TEXT NOT NULL,
    "division_id" TEXT NOT NULL,
    "granted_by" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "act_as_grant_divisions_pkey" PRIMARY KEY ("account_id","division_id")
);

-- CreateIndex
CREATE INDEX "act_as_grant_divisions_division_id_idx" ON "act_as_grant_divisions"("division_id");

-- AddForeignKey
ALTER TABLE "act_as_grant_divisions" ADD CONSTRAINT "act_as_grant_divisions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "act_as_grant_divisions" ADD CONSTRAINT "act_as_grant_divisions_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "divisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

