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
  EXAMPLE:                   `${prefix}example`,
  FX_RATE:                   `${prefix}fx-rate-refresh`,
  ACTIVITY_LOG:              `${prefix}activity-log-cleanup`,
  FG_SHEET_SYNC:             `${prefix}fg-sheet-sync`,
  FG_IMPORT:                 `${prefix}fg-import`,
  RM_IMPORT:                 `${prefix}rm-import`,
  FG_STOCK_IMPORT:           `${prefix}fg-stock-import`,
  RM_STOCK_IMPORT:           `${prefix}rm-stock-import`,
  FG_ISSUANCE_IMPORT:        `${prefix}fg-issuance-import`,
  SUPPLIER_IMPORT:           `${prefix}supplier-import`,
  SUPPLIER_FRAGRANCE_IMPORT: `${prefix}supplier-fragrance-import`,
  SUPPLIER_SHEET_SYNC:       `${prefix}supplier-sheet-sync`,
  SUPPLIER_FRAGRANCE_SHEET_SYNC: `${prefix}supplier-fragrance-sheet-sync`,
  RM_SHEET_SYNC:                 `${prefix}rm-sheet-sync`,
  RM_ISSUANCE_IMPORT:            `${prefix}rm-issuance-import`,
  FORECAST_RUN:                  `${prefix}forecast-run`,
  RM_FORECAST_RUN:               `${prefix}rm-forecast-run`,
  RECIPE_IMPORT:                 `${prefix}recipe-import`,
  STOCK_ATTACHMENT_PURGE:        `${prefix}stock-attachment-purge`,
  // Item master release: one job rewrites the FG and RM sheets from items (flow.md IM20).
  ITEM_SHEET_REKEY:              `${prefix}item-sheet-rekey`,
  // Item retention (data.md D11 rules 5-7): archive Trash after 90 days, purge the archive after 365 days.
  ITEM_RETENTION:                `${prefix}item-retention`,
  SSO_SESSION_END:               `${prefix}sso-session-end`,
  SSO_BACKCHANNEL_LOGOUT:        `${prefix}sso-backchannel-logout`,
  SSO_SESSION_CLEANUP:           `${prefix}sso-session-cleanup`,
  REFRESH_TOKEN_CLEANUP:         `${prefix}refresh-token-cleanup`,
} as const;
