import type { PrismaClient } from "@prisma/client";

export type ForecastRmReadDb = Pick<
    PrismaClient,
    | "rawMaterial"
    | "rMForecast"
    | "rMSafetyStock"
    | "rMStock"
    | "rMIssuance"
    | "supplierMaterial"
    | "fGRecipeItem"
    | "fGIssuance"
    | "forecastSetting"
    | "rMWorkOrder"
    | "$queryRaw"
>;

export type ForecastRmMutationDb = Pick<PrismaClient, "rawMaterial" | "rawMaterialForecastParam" | "$transaction">;

export type ForecastRmResetDb = Pick<PrismaClient, "rawMaterial" | "$transaction">;

export type ForecastRmRunDb = Pick<
    PrismaClient,
    | "forecastSetting"
    | "rawMaterial"
    | "rMStock"
    | "rMForecast"
    | "supplierMaterial"
    | "rawMaterialForecastParam"
    | "fGRecipeItem"
    | "fGIssuance"
    | "$queryRaw"
    | "$transaction"
>;
