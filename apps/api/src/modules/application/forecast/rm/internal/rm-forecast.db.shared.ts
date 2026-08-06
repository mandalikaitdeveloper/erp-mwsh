import type { PrismaClient } from "@prisma/client";

export type ForecastRmReadDb = Pick<
    PrismaClient,
    | "rawMaterial"
    | "rMForecast"
    | "rMSafetyStock"
    | "rMStock"
    | "rMIssuance"
    | "supplierMaterial"
>;

export type ForecastRmMutationDb = Pick<PrismaClient, "rawMaterial" | "$transaction">;

export type ForecastRmResetDb = Pick<PrismaClient, "rawMaterial" | "$transaction">;

export type ForecastRmRunDb = Pick<
    PrismaClient,
    | "forecastSetting"
    | "rawMaterial"
    | "rMIssuance"
    | "rMStock"
    | "rMForecast"
    | "supplierMaterial"
    | "rawMaterialForecastParam"
    | "$transaction"
>;
