import type { PrismaClient } from "@prisma/client";

export type ForecastReadDb = Pick<
    PrismaClient,
    | "finishGood"
    | "item"
    | "itemIssuance"
    | "outlet"
    | "forecast"
    | "fGSafetyStock"
    | "fGStock"
    | "fGIssuance"
    | "forecastSetting"
    | "$queryRaw"
>;

export type ForecastMutationDb = Pick<
    PrismaClient,
    "item" | "$transaction"
>;

export type ForecastResetDb = Pick<
    PrismaClient,
    "item" | "$transaction"
>;

export type ForecastSettingsDb = Pick<
    PrismaClient,
    "forecastSetting" | "$transaction"
>;

export type ForecastRunDb = Pick<
    PrismaClient,
    | "forecastSetting"
    | "item"
    | "itemIssuance"
    | "forecast"
    | "forecastPercentage"
    | "$queryRaw"
    | "$transaction"
>;
