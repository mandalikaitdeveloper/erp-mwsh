import type { RedisOptions } from "ioredis";
import { env } from "./env.js";

export const bullConnection: RedisOptions = {
  host:     env.REDIS_HOST,
  port:     env.REDIS_PORT,
  password: env.REDIS_PASSWORD || undefined,
  db:       env.REDIS_DB,
};

const prefix = env.NODE_ENV === "test" ? "test-" : "";

export const QUEUES = {
  FX_RATE:                   `${prefix}fx-rate-refresh`,
  ACTIVITY_LOG:              `${prefix}activity-log-cleanup`,
  ITEM_IMPORT:               `${prefix}item-import`,
  ITEM_RETENTION:            `${prefix}item-retention`,
  PURCHASE_PAYMENT_REMINDER: `${prefix}purchase-payment-reminder`,
  ITEM_ISSUANCE_IMPORT:     `${prefix}item-issuance-import`,
  SUPPLIER_IMPORT:           `${prefix}supplier-import`,
  SUPPLIER_FRAGRANCE_IMPORT: `${prefix}supplier-fragrance-import`,
  SUPPLIER_SHEET_SYNC:       `${prefix}supplier-sheet-sync`,
  SUPPLIER_FRAGRANCE_SHEET_SYNC: `${prefix}supplier-fragrance-sheet-sync`,
  FORECAST_RUN:                  `${prefix}forecast-run`,
  RM_FORECAST_RUN:               `${prefix}rm-forecast-run`,
  PRODUCTION_RECIPE_IMPORT:      `${prefix}production-recipe-import`,
  SSO_SESSION_END:               `${prefix}sso-session-end`,
  SSO_BACKCHANNEL_LOGOUT:        `${prefix}sso-backchannel-logout`,
  SSO_SESSION_CLEANUP:           `${prefix}sso-session-cleanup`,
  SSO_SESSION_RECONCILE:         `${prefix}sso-session-reconcile`,
  REFRESH_TOKEN_CLEANUP:         `${prefix}refresh-token-cleanup`,
  SHEET_FAILURE_CLEANUP:         `${prefix}sheet-failure-cleanup`,
  ITEM_STOCK_IMPORT:             `${prefix}item-stock-import`,
  ITEM_STOCK_SALES_IMPORT:       `${prefix}item-stock-sales-import`,
} as const;
