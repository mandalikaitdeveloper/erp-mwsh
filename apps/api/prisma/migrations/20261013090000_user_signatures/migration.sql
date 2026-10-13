-- CreateTable
CREATE TABLE "user_signatures" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "file_key" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deactivated_at" TIMESTAMP(3),

    CONSTRAINT "user_signatures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_signatures_user_id_created_at_idx" ON "user_signatures"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "user_signatures_one_active_per_user" ON "user_signatures"("user_id") WHERE (deactivated_at IS NULL);

-- AddForeignKey
ALTER TABLE "user_signatures" ADD CONSTRAINT "user_signatures_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
