import type { IntegrationScopeDTO } from "@erp/shared/integration/scope";
import type { IntegrationApiKeyStatusDTO } from "@erp/shared/integration/client/client.schema";
import type { IntegrationClientStatusDTO } from "@erp/shared/enums";

export const INTEGRATION_SCOPE_LABELS: Record<IntegrationScopeDTO, { label: string; description: string }> = {
    "integration:catalog:read": { label: "Katalog (baca)", description: "Baca katalog finished goods dan outlet" },
    "integration:outlet-stock:read": { label: "Stok outlet (baca)", description: "Baca stok finished goods saat ini per outlet" },
    "integration:stock:write": { label: "Dokumen stok (tulis)", description: "Kirim dokumen stok FG dari POS: penjualan, refund, transfer, penerimaan, opname, saldo awal" },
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
