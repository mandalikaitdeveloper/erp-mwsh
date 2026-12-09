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
    | "itemSupplier"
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
    | "item"
    | "itemIssuance"
    | "outlet"
    | "forecast"
    | "fGSafetyStock"
    | "fGStock"
    | "$queryRaw"
>;

export type ForecastRmMutationDb = Pick<PrismaClient, "rawMaterial" | "rawMaterialForecastParam" | "$transaction">;

export type ForecastRmPlanningMutationDb = Pick<
    PrismaClient,
    "rawMaterial" | "rawMaterialForecastParam" | "rMNeedOverride" | "rMWorkOrder" | "rMPlanningVisibility" | "$queryRaw" | "$transaction"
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
    | "rMIssuance"
    | "$queryRaw"
    | "$transaction"
>;
