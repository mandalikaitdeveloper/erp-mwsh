import { z } from "zod";

// Canonical enums — value-matched to apps/api/prisma/schema.prisma. Source of
// truth is Prisma; keep these arrays in sync (SP3 adds a parity check).
export const STATUS = ["PENDING", "ACTIVE", "SUSPENDED"] as const;
export const FG_STATUS = ["PENDING", "ACTIVE", "FAVOURITE"] as const;
export const ROLE = ["STAFF", "SUPER_ADMIN", "OWNER", "DEVELOPER"] as const;
export const GENDER = ["WOMEN", "MEN", "UNISEX"] as const;
export const ISSUANCE_TYPE = ["OFFLINE", "ONLINE", "SPIN_WHEEL", "GARANSI_OUT", "B2B", "LAIN_LAIN", "BAGI_VIAL"] as const;
export const SupplierSource = ["LOCAL", "IMPORT"] as const;
export const SupplierCurrency = ["IDR", "USD", "CNY", "EUR"] as const;
export const TRANSFER_STATUS = ["PENDING", "APPROVED", "SHIPMENT", "RECEIVED", "FULFILLMENT", "COMPLETED", "PARTIAL", "MISSING", "REJECTED", "CANCELLED"] as const;
export const TRANSFER_LOCATION_TYPE = ["WAREHOUSE", "OUTLET"] as const;
export const MOVEMENT_TYPE = ["IN", "OUT", "TRANSFER_IN", "TRANSFER_OUT", "ADJUSTMENT", "OPNAME", "INITIAL", "POS_SALE"] as const;
export const MOVEMENT_ENTITY_TYPE = ["PRODUCT", "RAW_MATERIAL"] as const;
export const MOVEMENT_LOCATION_TYPE = ["WAREHOUSE", "OUTLET"] as const;
export const MOVEMENT_REF_TYPE = ["PURCHASE_ORDER", "STOCK_TRANSFER", "STOCK_ADJUSTMENT", "ISSUANCE_TRANSACTION", "MANUAL"] as const;
export const WAREHOUSE_TYPE = ["FINISH_GOODS", "RAW_MATERIAL"] as const;
export const OUTLET_TYPE = ["RETAIL", "ONLINE", "POPUP"] as const;
export const LogActivities = ["CREATE", "UPDATE", "DELETE", "CLEAN", "LOGIN", "LOGOUT"] as const;

// z.enum wrappers + DTOs
export const StatusEnumSchema = z.enum(STATUS);
export const FGStatusEnumSchema = z.enum(FG_STATUS);
export const RoleEnumSchema = z.enum(ROLE);
export const GenderEnumSchema = z.enum(GENDER);
export const IssuanceTypeEnumSchema = z.enum(ISSUANCE_TYPE);
export const SupplierSourceEnumSchema = z.enum(SupplierSource);
export const SupplierCurrencyEnumSchema = z.enum(SupplierCurrency);
export const TransferStatusEnumSchema = z.enum(TRANSFER_STATUS);
export const TransferLocationTypeEnumSchema = z.enum(TRANSFER_LOCATION_TYPE);
export const MovementTypeEnumSchema = z.enum(MOVEMENT_TYPE);
export const MovementEntityTypeEnumSchema = z.enum(MOVEMENT_ENTITY_TYPE);
export const MovementLocationTypeEnumSchema = z.enum(MOVEMENT_LOCATION_TYPE);
export const MovementRefTypeEnumSchema = z.enum(MOVEMENT_REF_TYPE);
export const WarehouseTypeEnumSchema = z.enum(WAREHOUSE_TYPE);
export const OutletTypeEnumSchema = z.enum(OUTLET_TYPE);
export const LogActivitiesEnumSchema = z.enum(LogActivities);

export type StatusEnumDTO = z.infer<typeof StatusEnumSchema>;
export type FGStatusEnumDTO = z.infer<typeof FGStatusEnumSchema>;
export type RoleEnumDTO = z.infer<typeof RoleEnumSchema>;
export type GenderEnumDTO = z.infer<typeof GenderEnumSchema>;
export type SupplierSourceDTO = z.infer<typeof SupplierSourceEnumSchema>;
export type SupplierCurrencyDTO = z.infer<typeof SupplierCurrencyEnumSchema>;
export type WarehouseTypeDTO = z.infer<typeof WarehouseTypeEnumSchema>;
export type OutletTypeDTO = z.infer<typeof OutletTypeEnumSchema>;
export type LogActivitiesDTO = z.infer<typeof LogActivitiesEnumSchema>;
