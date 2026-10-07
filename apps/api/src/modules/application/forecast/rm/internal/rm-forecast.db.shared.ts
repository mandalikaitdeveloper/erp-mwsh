import type { PrismaClient } from "@prisma/client";

export type ForecastRmReadDb = Pick<
    PrismaClient,
    | "rawMaterial"
    | "rMForecast"
    | "rMSafetyStock"
    | "rMStock"
    | "rMIssuance"
    | "rMNeedOverride"
    | "supplierMaterial"
    | "fGRecipeItem"
    | "fGIssuance"
    | "forecastSetting"
    | "rMWorkOrder"
    // FG projection capabilities (Recipes BOM source) — the RM read reuses
    // `loadBomProjection`, which needs these FG delegates.
    | "finishGood"
    | "forecast"
    | "fGSafetyStock"
    | "fGStock"
    | "forecastArchive"
    | "forecastArchiveRow"
    | "$queryRaw"
>;

export type ForecastRmMutationDb = Pick<PrismaClient, "rawMaterial" | "rawMaterialForecastParam" | "$transaction">;

export type ForecastRmPlanningMutationDb = Pick<
    PrismaClient,
    "rawMaterial" | "rawMaterialForecastParam" | "rMNeedOverride" | "rMWorkOrder" | "$queryRaw" | "$transaction"
>;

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
