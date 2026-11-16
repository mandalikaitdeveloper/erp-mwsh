import type { PrismaClient } from "@prisma/client";

/*
 * Item master (plan T13): an RM is an item with an active RM role. `item` is the parent table, the
 * `rm_id` of every planning table is the item id, and issuance and stock are `item_issuances` and
 * `item_stocks` (IM8). The old `rawMaterial`, `rMStock`, `rMIssuance`, `fGIssuance`, `fGStock`, and
 * `finishGood` delegates are gone (IM16).
 */
export type ForecastRmReadDb = Pick<
    PrismaClient,
    | "item"
    | "rMForecast"
    | "rMSafetyStock"
    | "rMNeedOverride"
    | "rMPlanningVisibility"
    | "supplierMaterial"
    | "fGRecipeItem"
    | "itemIssuance"
    | "forecastSetting"
    | "rmForecastBuffer"
    | "rMWorkOrder"
    | "rMRecommendationCorrection"
    | "rmAnchorGroup"
    // FG projection capabilities (Recipes BOM source): the RM read reuses `loadBomProjection`.
    | "outlet"
    | "forecast"
    | "fGSafetyStock"
    | "$queryRaw"
>;

export type ForecastRmMutationDb = Pick<PrismaClient, "item" | "rawMaterialForecastParam" | "$transaction">;

export type ForecastRmPlanningMutationDb = Pick<
    PrismaClient,
    "item" | "rawMaterialForecastParam" | "rMNeedOverride" | "rMWorkOrder" | "rMPlanningVisibility" | "$queryRaw" | "$transaction"
>;

export type ForecastRmResetDb = Pick<PrismaClient, "item" | "$transaction">;

export type ForecastRmRunDb = Pick<
    PrismaClient,
    | "forecastSetting"
    | "item"
    | "rMForecast"
    | "supplierMaterial"
    | "rawMaterialForecastParam"
    | "fGRecipeItem"
    | "itemIssuance"
    | "$queryRaw"
    | "$transaction"
>;
