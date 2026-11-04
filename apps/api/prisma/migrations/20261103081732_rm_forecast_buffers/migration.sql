-- CreateTable
CREATE TABLE "rm_forecast_buffers" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "name_key" VARCHAR(100) NOT NULL,
    "percentage" DECIMAL(5,2) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_by" VARCHAR(100),
    "updated_by" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rm_forecast_buffers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rm_forecast_buffers_name_key_key" ON "rm_forecast_buffers"("name_key");

-- CreateIndex
CREATE UNIQUE INDEX "rm_forecast_buffers_one_active" ON "rm_forecast_buffers"("is_active") WHERE (is_active = true);

-- Invariant the schema cannot express: a buffer percentage is greater than 0 and at most 999.99.
ALTER TABLE "rm_forecast_buffers"
    ADD CONSTRAINT "rm_forecast_buffers_percentage_check"
    CHECK ("percentage" > 0 AND "percentage" <= 999.99);
