import type { Prisma, PrismaClient } from "@prisma/client";

export type ForecastReadDb = Pick<
    PrismaClient,
    | "finishGood"
    | "forecast"
    | "fGSafetyStock"
    | "fGStock"
    | "fGIssuance"
>;

export type ForecastMutationDb = Pick<
    PrismaClient,
    "finishGood" | "$transaction"
>;

export type ForecastResetDb = Pick<
    PrismaClient,
    "finishGood" | "$transaction"
>;

export type ForecastSettingsDb = Pick<
    PrismaClient,
    "forecastSetting" | "$transaction"
>;

export type ForecastRunDb = Pick<
    PrismaClient,
    | "forecastSetting"
    | "finishGood"
    | "fGIssuance"
    | "fGStock"
    | "forecast"
    | "$transaction"
>;

export type ForecastTransaction = Prisma.TransactionClient;