-- CreateTable
CREATE TABLE "exchange_rate_history" (
    "id" TEXT NOT NULL,
    "usd_sell" DECIMAL(12,2) NOT NULL,
    "cny_sell" DECIMAL(12,2) NOT NULL,
    "eur_sell" DECIMAL(12,2) NOT NULL,
    "fetched_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exchange_rate_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "exchange_rate_history_fetched_at_idx" ON "exchange_rate_history"("fetched_at" DESC);
