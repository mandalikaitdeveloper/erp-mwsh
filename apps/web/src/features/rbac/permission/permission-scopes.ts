import type { ResponsePermissionItemDTO } from "@erp/shared/rbac/permission/permission.schema";
import { WAREHOUSE_READ_SCOPED_PREFIX } from "@erp/shared/rbac/scoped-keys";

const WAREHOUSE_ACCESS_SCOPE_ID = "warehouse-access";

export type PermissionScope = {
    id: string;
    module: string;
    family?: string;
    label: string;
    breadcrumb: readonly string[];
    description?: string;
    writeDescription?: string;
    /** One key per record (ADR 0008): the access level control has no meaning here. */
    perRecord?: boolean;
    items: ResponsePermissionItemDTO[];
};

type ScopeDefinition = Omit<PermissionScope, "items"> & { prefixes?: readonly string[]; exact?: readonly string[] };

const SCOPE_DEFINITIONS: readonly ScopeDefinition[] = [
    { id: "inventory-fg-stock", module: "inventory", family: "fg", label: "Inventory — FG Stock", breadcrumb: ["Inventory", "FG", "Stock"], prefixes: ["inventory:fg-stock:"] },
    { id: "inventory-rm-stock", module: "inventory", family: "rm", label: "Inventory — RM Stock", breadcrumb: ["Inventory", "RM", "Stock"], prefixes: ["inventory:rm-stock:"] },
    { id: "inventory-stock-condition", module: "inventory", label: "Inventory — Stock Condition", breadcrumb: ["Inventory", "Stock Condition"], prefixes: ["inventory:stock-condition:"] },
    {
        id: "inventory-fg-forecast", module: "inventory", family: "fg", label: "Master FG — Parameter Forecast", breadcrumb: ["Inventory", "Master FG", "Parameter Forecast"], prefixes: ["inventory:fg-forecast:"],
        description: "Izin baca menampilkan Z-value, lead time, persentase edar dan safety pada data Master FG. Akses halaman hasil Forecast diatur pada bagian Forecast — Operational.",
        writeDescription: "Mengubah parameter Forecast FG membutuhkan izin ini serta Tambah/edit Finish Good pada bagian Inventory — FG Master.",
    },
    {
        id: "inventory-rm-forecast", module: "inventory", family: "rm", label: "Master RM — Parameter Forecast", breadcrumb: ["Inventory", "Master RM", "Parameter Forecast"], prefixes: ["inventory:rm-forecast:"],
        description: "Izin baca menampilkan Z-value untuk Safety Stock pada data Master RM. Akses halaman hasil Forecast diatur pada bagian Forecast — Operational.",
        writeDescription: "Mengubah Z-value RM membutuhkan izin ini serta Tambah/edit Raw Material pada bagian Inventory — RM Master.",
    },
    { id: "inventory-fg-issuance", module: "inventory", family: "fg", label: "Inventory — FG Issuance", breadcrumb: ["Inventory", "FG", "Issuance"], prefixes: ["inventory:fg-issuance:"] },
    { id: "inventory-rm-issuance", module: "inventory", family: "rm", label: "Inventory — RM Issuance", breadcrumb: ["Inventory", "RM", "Issuance"], prefixes: ["inventory:rm-issuance:"] },
    { id: "inventory-issuance-channel", module: "inventory", label: "Inventory — Issuance Channel", breadcrumb: ["Inventory", "Issuance", "Channel"], prefixes: ["inventory:issuance-channel:"] },
    { id: "inventory-fg", module: "inventory", family: "fg", label: "Inventory — FG Master", breadcrumb: ["Inventory", "FG", "Master"], prefixes: ["inventory:fg:"] },
    { id: "inventory-rm", module: "inventory", family: "rm", label: "Inventory — RM Master", breadcrumb: ["Inventory", "RM", "Master"], prefixes: ["inventory:rm:"] },
    { id: "supplier-fragrance", module: "supplier", family: "fragrance", label: "Supplier — Fragrance", breadcrumb: ["Supplier", "Fragrance"], prefixes: ["supplier:fragrance:"] },
    { id: "supplier-general", module: "supplier", label: "Supplier — General", breadcrumb: ["Supplier", "General"], prefixes: ["supplier:"] },
    { id: "purchase-po-fragrance", module: "purchase", family: "fragrance", label: "Purchase Order — Fragrance", breadcrumb: ["Purchase", "Purchase Order", "Fragrance"], prefixes: ["purchase:po:fragrance:"] },
    { id: "purchase-po-import", module: "purchase", family: "import", label: "Purchase Order — Import", breadcrumb: ["Purchase", "Purchase Order", "Import"], prefixes: ["purchase:po:import:"] },
    { id: "purchase-po-local", module: "purchase", family: "local", label: "Purchase Order — Local", breadcrumb: ["Purchase", "Purchase Order", "Local"], prefixes: ["purchase:po:local:"] },
    { id: "qc-incoming", module: "qc", family: "incoming", label: "QC — Incoming", breadcrumb: ["QC", "Incoming"], prefixes: ["qc:incoming:"] },
    { id: "qc-issue", module: "qc", family: "issue", label: "QC — Goods Issue", breadcrumb: ["QC", "Goods Issue"], prefixes: ["qc:issue:"] },
    { id: "qc-handover", module: "qc", family: "handover", label: "QC — Penyerahan RM", breadcrumb: ["QC", "Penyerahan RM"], prefixes: ["qc:handover:"] },
    { id: "master-unit", module: "master", family: "unit", label: "Master — Unit", breadcrumb: ["Master", "Unit"], prefixes: ["master:unit:"] },
    { id: "master-charge-category", module: "master", family: "charge_category", label: "Master — Jenis Biaya PO", breadcrumb: ["Master", "Jenis Biaya PO"], prefixes: ["master:charge_category:"] },
    { id: "master-exchange-rate", module: "master", family: "exchange_rate", label: "Master — Exchange Rate", breadcrumb: ["Master", "Exchange Rate"], prefixes: ["master:exchange_rate:", "master:exchange-rate:"] },
    { id: "master-user", module: "master", family: "user", label: "Master — User", breadcrumb: ["Master", "User"], prefixes: ["master:user:"] },
    { id: "forecast-rm-anchor-group", module: "forecast", family: "rm", label: "Forecast — Grup Anchor RM", breadcrumb: ["Forecast", "Grup Anchor RM"], prefixes: ["forecast:rm:anchor-groups"], exact: ["forecast:rm:anchor-groups"] },
    { id: "forecast-rm-buffer", module: "forecast", family: "rm", label: "Forecast — Buffer RM", breadcrumb: ["Forecast", "Buffer RM"], prefixes: ["forecast:rm:buffer"], exact: ["forecast:rm:buffer"] },
    { id: "forecast-configuration", module: "forecast", family: "configuration", label: "Forecast — Configuration", breadcrumb: ["Forecast", "Configuration"], exact: ["forecast:settings", "forecast:horizon-settings", "forecast:acuan-manage", "forecast:edar-manage", "forecast:history-clear"] },
    { id: "forecast-recipe", module: "forecast", family: "recipe", label: "Forecast — Recipe", breadcrumb: ["Forecast", "Recipe"], prefixes: ["forecast:recipe:"] },
    { id: "forecast-operational", module: "forecast", family: "operational", label: "Forecast — Operational", breadcrumb: ["Forecast", "Operational"], prefixes: ["forecast:"] },
    { id: "sso", module: "sso", label: "SSO — Aplikasi", breadcrumb: ["SSO", "Aplikasi"], prefixes: ["sso:"], description: "Izin masuk ke aplikasi satelit lewat ERP. Satu izin untuk satu aplikasi." },
    { id: "drp", module: "drp", label: "DRP", breadcrumb: ["Aplikasi satelit", "DRP"], prefixes: ["drp:"], description: "Hak akses di dalam DRP. ERP mengirim izin ini ke DRP saat login." },
    { id: "prodev", module: "prodev", label: "Prodev", breadcrumb: ["Prodev"], prefixes: ["prodev:"] },
    { id: "activity-log", module: "activityLog", family: "management", label: "Activity Log", breadcrumb: ["Activity Log", "Management"], prefixes: ["activity_log:"] },
    // Plan N3: this scope must come before "warehouse", because the first match wins.
    {
        id: WAREHOUSE_ACCESS_SCOPE_ID, module: "warehouse", family: "access", label: "Warehouse — Akses per Gudang", breadcrumb: ["Warehouse", "Akses per Gudang"],
        prefixes: [WAREHOUSE_READ_SCOPED_PREFIX], perRecord: true,
        description: "Lihat data gudang memberi akses ke semua gudang. Pilih gudang di sini hanya untuk Jabatan yang dibatasi.",
    },
    { id: "warehouse", module: "warehouse", family: "management", label: "Warehouse", breadcrumb: ["Warehouse", "Management"], prefixes: ["warehouse:"] },
    { id: "outlet", module: "outlet", family: "management", label: "Outlet", breadcrumb: ["Outlet", "Management"], prefixes: ["outlet:"] },
    { id: "user", module: "user", family: "management", label: "User", breadcrumb: ["User", "Management"], prefixes: ["user:"] },
    {
        id: "system-settings", module: "system", label: "System — Pengaturan", breadcrumb: ["System", "Pengaturan"], exact: ["system:settings:manage"],
        description: "Mengubah pengaturan yang berlaku untuk seluruh sistem, termasuk persetujuan PO. Akses halaman PO diatur pada bagian Purchase Order.",
    },
    { id: "system-management", module: "system", family: "management", label: "System — Management", breadcrumb: ["System", "Management"], prefixes: ["system:"] },
];

const matches = (definition: ScopeDefinition, key: string): boolean =>
    definition.exact?.includes(key) === true || definition.prefixes?.some((prefix) => key.startsWith(prefix)) === true;

export function classifyPermission(item: ResponsePermissionItemDTO): PermissionScope {
    const definition = SCOPE_DEFINITIONS.find((candidate) => matches(candidate, item.key));
    if (definition) return { ...definition, items: [] };
    return {
        id: "unknown",
        module: item.module || "unknown",
        label: "Lainnya",
        breadcrumb: [item.module || "Lainnya", "Lainnya"],
        items: [],
    };
}

export function getPermissionScopes(items: ResponsePermissionItemDTO[]): PermissionScope[] {
    const map = new Map<string, PermissionScope>();
    for (const item of items) {
        const scope = classifyPermission(item);
        const existing = map.get(scope.id);
        if (existing) existing.items.push(item);
        else map.set(scope.id, { ...scope, items: [item] });
    }
    return placeWarehouseAccessScope([...map.values()], items);
}

// The "Akses per Gudang" panel follows the "Warehouse" panel. It stays, empty, while the catalog has
// warehouse keys but no active Warehouse, so the panel can say so (ui.md → States).
function placeWarehouseAccessScope(scopes: PermissionScope[], items: ResponsePermissionItemDTO[]): PermissionScope[] {
    const definition = SCOPE_DEFINITIONS.find((candidate) => candidate.id === WAREHOUSE_ACCESS_SCOPE_ID);
    const empty = definition && items.some((item) => item.key.startsWith("warehouse:")) ? { ...definition, items: [] } : undefined;
    const access = scopes.find((scope) => scope.id === WAREHOUSE_ACCESS_SCOPE_ID) ?? empty;
    if (!access) return scopes;
    const rest = scopes.filter((scope) => scope.id !== WAREHOUSE_ACCESS_SCOPE_ID);
    const at = rest.findIndex((scope) => scope.id === "warehouse");
    return at === -1 ? [...rest, access] : [...rest.slice(0, at + 1), access, ...rest.slice(at + 1)];
}

export function searchPermissionScopes(scopes: PermissionScope[], search: string): PermissionScope[] {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return scopes;
    return scopes.flatMap((scope) => {
        const items = scope.items.filter((item) => [item.key, item.description].some((value) => value.toLocaleLowerCase().includes(term)));
        return items.length > 0 || scope.label.toLocaleLowerCase().includes(term)
            ? [{ ...scope, items: items.length > 0 ? items : scope.items }]
            : [];
    });
}
