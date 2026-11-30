import type { PrismaClient } from "@prisma/client";

export type ForecastRmReadDb = Pick<
    PrismaClient,
    | "rawMaterial"
    | "rMForecast"
    | "rMSafetyStock"
    | "rMStock"
    | "rMIssuance"
    | "rMNeedOverride"
    | "rMPlanningVisibility"
    | "supplierMaterial"
    | "fGRecipeItem"
    | "fGIssuance"
    | "forecastSetting"
    | "rmForecastBuffer"
    | "rMWorkOrder"
    | "rMRecommendationCorrection"
    | "rmAnchorGroup"
    // FG projection capabilities (Recipes BOM source) — the RM read reuses
    // `loadBomProjection`, which needs these FG delegates.
    | "finishGood"
    | "outlet"
    | "forecast"
    | "fGSafetyStock"
    | "fGStock"
    | "$queryRaw"
>;

export type ForecastRmMutationDb = Pick<
    PrismaClient,
    "rawMaterial" | "rawMaterialForecastParam" | "forecastSetting" | "fGRecipeItem" | "$transaction"
>;

export type ForecastRmPlanningMutationDb = Pick<
    PrismaClient,
    "rawMaterial" | "rawMaterialForecastParam" | "rMNeedOverride" | "rMWorkOrder" | "rMPlanningVisibility" | "forecastSetting" | "fGRecipeItem" | "$queryRaw" | "$transaction"
>;

export type ForecastRmResetDb = Pick<PrismaClient, "rawMaterial" | "forecastSetting" | "fGRecipeItem" | "$transaction">;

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
    | "rMIssuance"
    | "$queryRaw"
    | "$transaction"
>;
