import type { IntegrationScopeDTO } from "@erp/shared/integration/scope";
import type { IntegrationApiKeyStatusDTO, IntegrationSsoSecretStatusDTO } from "@erp/shared/integration/client/client.schema";
import type { IntegrationClientStatusDTO } from "@erp/shared/enums";

// Pill text of a scope a saved client holds. A removed purchase order scope shows its raw key until the client is saved again.
export const scopePillLabel = (scope: IntegrationScopeDTO): string => (isOfferedScope(scope) ? INTEGRATION_SCOPE_LABELS[scope].label : scope);

// Removed in S4-1 BR19; T25 removes them from @erp/shared. The web offers none of them.
export const REMOVED_PURCHASE_ORDER_SCOPES: readonly IntegrationScopeDTO[] = [
    "integration:purchase-order:fragrance:read",
    "integration:purchase-order:import:read",
    "integration:purchase-order:local:read",
];
export const isRemovedPurchaseOrderScope = (scope: IntegrationScopeDTO): boolean => REMOVED_PURCHASE_ORDER_SCOPES.includes(scope);

export type OfferedIntegrationScope = Exclude<IntegrationScopeDTO, `integration:purchase-order:${string}`>;
export const isOfferedScope = (scope: IntegrationScopeDTO): scope is OfferedIntegrationScope => !isRemovedPurchaseOrderScope(scope);

export const INTEGRATION_SCOPE_LABELS: Record<OfferedIntegrationScope, { label: string; description: string }> = {
    "integration:catalog:read": { label: "Katalog (baca)", description: "Baca katalog finished goods dan outlet" },
    "integration:outlet-stock:read": { label: "Stok outlet (baca)", description: "Baca stok finished goods saat ini per outlet" },
    "integration:stock:write": { label: "Dokumen stok (tulis)", description: "Kirim dokumen stok FG dari POS: penjualan, refund, transfer, penerimaan, opname, saldo awal" },
    "integration:warehouse:read": { label: "Gudang (baca)", description: "Baca daftar dan detail gudang beserta outlet yang disuplai" },
    "integration:outlet:read": { label: "Outlet (baca)", description: "Baca daftar dan detail outlet beserta gudang yang menyuplai" },
    "integration:forecast-group:read": { label: "Grup forecast FG (baca)", description: "Baca grup forecast FG beserta anggota, peran, dan status FG" },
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
