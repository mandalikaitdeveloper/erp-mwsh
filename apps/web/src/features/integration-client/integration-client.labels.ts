import type { IntegrationScopeDTO } from "@erp/shared/integration/scope";
import type { IntegrationApiKeyStatusDTO, IntegrationSsoSecretStatusDTO } from "@erp/shared/integration/client/client.schema";
import type { IntegrationClientStatusDTO, PurchaseOrderCategoryDTO } from "@erp/shared/enums";

export const INTEGRATION_SCOPE_LABELS: Record<IntegrationScopeDTO, { label: string; description: string }> = {
    "integration:catalog:read": { label: "Katalog (baca)", description: "Baca katalog finished goods dan outlet" },
    "integration:outlet-stock:read": { label: "Stok outlet (baca)", description: "Baca stok finished goods saat ini per outlet" },
    "integration:stock:write": { label: "Dokumen stok (tulis)", description: "Kirim dokumen stok FG dari POS: penjualan, refund, transfer, penerimaan, opname, saldo awal" },
    "integration:purchase-order:fragrance:read": { label: "Purchase order fragrance (baca)", description: "Baca PO fragrance yang terbuka beserta baris RM dan qty sisa" },
    "integration:purchase-order:import:read": { label: "Purchase order import (baca)", description: "Baca PO import yang terbuka beserta baris RM dan qty sisa" },
    "integration:purchase-order:local:read": { label: "Purchase order local (baca)", description: "Baca PO local yang terbuka beserta baris RM dan qty sisa" },
    "integration:warehouse:read": { label: "Gudang (baca)", description: "Baca daftar dan detail gudang beserta outlet yang disuplai" },
    "integration:outlet:read": { label: "Outlet (baca)", description: "Baca daftar dan detail outlet beserta gudang yang menyuplai" },
    "integration:forecast-group:read": { label: "Grup forecast FG (baca)", description: "Baca grup forecast FG beserta anggota, peran, dan status FG" },
};

// Sub check boxes of the "Purchase order (baca)" group: the Purchase Order menu names (ui.md → Scope labels).
export const PURCHASE_ORDER_CATEGORY_LABELS: Record<PurchaseOrderCategoryDTO, string> = {
    FRAGRANCE: "Fragrance",
    IMPORT: "Import",
    LOCAL: "Local",
};

export const INTEGRATION_CLIENT_STATUS_LABELS: Record<IntegrationClientStatusDTO, string> = {
    ACTIVE: "Aktif",
    SUSPENDED: "Ditangguhkan",
};

export const INTEGRATION_API_KEY_STATUS_LABELS: Record<IntegrationApiKeyStatusDTO, string> = {
    ACTIVE: "Aktif",
    EXPIRED: "Kedaluwarsa",
    REVOKED: "Dicabut",
};

export const INTEGRATION_SSO_SECRET_STATUS_LABELS: Record<IntegrationSsoSecretStatusDTO, string> = {
    ACTIVE: "Aktif",
    REVOKED: "Dicabut",
};
