import type { IntegrationScopeDTO } from "@erp/shared/integration/scope";
import type { IntegrationApiKeyStatusDTO, IntegrationSsoSecretStatusDTO } from "@erp/shared/integration/client/client.schema";
import type { IntegrationClientStatusDTO } from "@erp/shared/enums";

// Pill text of a scope a saved client holds.
export const scopePillLabel = (scope: IntegrationScopeDTO): string => INTEGRATION_SCOPE_LABELS[scope].label;

export const INTEGRATION_SCOPE_LABELS: Record<IntegrationScopeDTO, { label: string; description: string }> = {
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
