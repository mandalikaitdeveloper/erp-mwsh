import type { ResponsePermissionItemDTO } from "@erp/shared/rbac/permission/permission.schema";
import { ssoAccessKeyOf } from "@erp/shared/rbac/satellite";

export type PermissionScope = {
    id: string;
    module: string;
    family?: string;
    label: string;
    breadcrumb: readonly string[];
    description?: string;
    writeDescription?: string;
    /** "warehouse": the panel "Gudang" builds the keys from Cakupan and Level (BR16), not from a key list. */
    kind?: "warehouse";
    items: ResponsePermissionItemDTO[];
    /** Set on the scope of a satellite app: its items are grouped by the manifest group. */
    app?: { code: string; name: string };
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
    { id: "item-fg-issuance", module: "item", family: "fg", label: "Item — FG Issuance", breadcrumb: ["Item", "FG", "Issuance"], prefixes: ["item:fg-issuance:"] },
    { id: "item-rm-issuance", module: "item", family: "rm", label: "Item — RM Issuance", breadcrumb: ["Item", "RM", "Issuance"], prefixes: ["item:rm-issuance:"] },
    { id: "item-fg", module: "item", family: "fg", label: "Item — Finish Good", breadcrumb: ["Item", "FG"], prefixes: ["item:fg:"] },
    { id: "item-rm", module: "item", family: "rm", label: "Item — Raw Material", breadcrumb: ["Item", "RM"], prefixes: ["item:rm:"] },
    { id: "supplier-fragrance", module: "supplier", family: "fragrance", label: "Supplier — Fragrance", breadcrumb: ["Supplier", "Fragrance"], prefixes: ["supplier:fragrance:"] },
    { id: "supplier-general", module: "supplier", label: "Supplier — General", breadcrumb: ["Supplier", "General"], prefixes: ["supplier:"] },
    { id: "purchase-po-fragrance", module: "purchase", family: "fragrance", label: "Purchase Order — Fragrance", breadcrumb: ["Purchase", "Purchase Order", "Fragrance"], prefixes: ["purchase:po:fragrance:"] },
    { id: "purchase-po-import", module: "purchase", family: "import", label: "Purchase Order — Import", breadcrumb: ["Purchase", "Purchase Order", "Import"], prefixes: ["purchase:po:import:"] },
    { id: "purchase-po-local", module: "purchase", family: "local", label: "Purchase Order — Local", breadcrumb: ["Purchase", "Purchase Order", "Local"], prefixes: ["purchase:po:local:"] },
    {
        id: "purchase-tracking", module: "purchase", label: "Purchase Order — PO Tracking", breadcrumb: ["Purchase", "PO Tracking"], prefixes: ["purchase:tracking:"],
        description: "Membuka PO Tracking membutuhkan izin baca ini serta izin baca pada kategori PO terkait.",
        writeDescription: "Mencatat produksi dan pengiriman membutuhkan izin ini, izin baca PO Tracking, dan izin baca pada kategori PO terkait.",
    },
    { id: "qc-incoming", module: "qc", family: "incoming", label: "QC — Incoming", breadcrumb: ["QC", "Incoming"], prefixes: ["qc:incoming:"] },
    { id: "qc-issue", module: "qc", family: "issue", label: "QC — Goods Issue", breadcrumb: ["QC", "Goods Issue"], prefixes: ["qc:issue:"] },
    { id: "qc-penyerahan", module: "qc", family: "penyerahan", label: "QC — Penyerahan", breadcrumb: ["QC", "Penyerahan"], prefixes: ["qc:penyerahan:"] },
    { id: "qc-sampling-standard", module: "qc", family: "sampling-standard", label: "QC — Standar Sampling", breadcrumb: ["QC", "Standar Sampling"], prefixes: ["qc:sampling-standard:"] },
    { id: "master-unit", module: "master", family: "unit", label: "Master — Unit", breadcrumb: ["Master", "Unit"], prefixes: ["master:unit:"] },
    { id: "master-charge-category", module: "master", family: "charge_category", label: "Master — Jenis Biaya PO", breadcrumb: ["Master", "Jenis Biaya PO"], prefixes: ["master:charge_category:"] },
    { id: "master-exchange-rate", module: "master", family: "exchange_rate", label: "Master — Exchange Rate", breadcrumb: ["Master", "Exchange Rate"], prefixes: ["master:exchange_rate:", "master:exchange-rate:"] },
    { id: "master-user", module: "master", family: "user", label: "Master — User", breadcrumb: ["Master", "User"], prefixes: ["master:user:"] },
    { id: "forecast-rm-anchor-group", module: "forecast", family: "rm", label: "Forecast — Grup Anchor RM", breadcrumb: ["Forecast", "Grup Anchor RM"], prefixes: ["forecast:rm:anchor-groups"], exact: ["forecast:rm:anchor-groups"] },
    { id: "forecast-rm-buffer", module: "forecast", family: "rm", label: "Forecast — Buffer RM", breadcrumb: ["Forecast", "Buffer RM"], prefixes: ["forecast:rm:buffer"], exact: ["forecast:rm:buffer"] },
    { id: "forecast-configuration", module: "forecast", family: "configuration", label: "Forecast — Configuration", breadcrumb: ["Forecast", "Configuration"], exact: ["forecast:settings", "forecast:horizon-settings", "forecast:acuan-manage", "forecast:edar-manage", "forecast:history-clear"] },
    { id: "forecast-recipe", module: "forecast", family: "recipe", label: "Forecast — Recipe", breadcrumb: ["Forecast", "Recipe"], prefixes: ["forecast:recipe:"] },
    { id: "production-recipe", module: "production", family: "recipe", label: "Produksi — Resep (BOM)", breadcrumb: ["Produksi", "Resep (BOM)"], prefixes: ["production:recipe:"] },
    { id: "forecast-operational", module: "forecast", family: "operational", label: "Forecast — Operational", breadcrumb: ["Forecast", "Operational"], prefixes: ["forecast:"] },
    { id: "prodev", module: "prodev", label: "Prodev", breadcrumb: ["Prodev"], prefixes: ["prodev:"] },
    { id: "activity-log", module: "activityLog", family: "management", label: "Activity Log", breadcrumb: ["Activity Log", "Management"], prefixes: ["activity_log:"] },
    // Stock Opname keys live in their own scope with the generic level control, placed before Gudang (N4, BR26).
    { id: "warehouse-stock-opname", module: "warehouse", family: "stock-opname", label: "Stock Opname", breadcrumb: ["Gudang", "Stock Opname"], prefixes: ["warehouse:opname:"] },
    { id: "warehouse-transfer", module: "warehouse", family: "transfer", label: "Gudang — Transfer Stok", breadcrumb: ["Gudang", "Transfer Stok"], prefixes: ["warehouse:transfer:"] },
    // Item stock keys get their own scope before the Gudang catch-all (N4, BR33).
    { id: "warehouse-item-stock", module: "warehouse", family: "item-stock", label: "Gudang — Stok Item", breadcrumb: ["Gudang", "Stok Item"], prefixes: ["warehouse:item-stock:"] },
    // One scope for every other `warehouse:` key, `warehouse:read:<slug>` included (N12). `drp:warehouse:read` stays in DRP.
    { id: "warehouse", module: "warehouse", family: "management", label: "Gudang", breadcrumb: ["Gudang"], kind: "warehouse", prefixes: ["warehouse:"] },
    // Outlet item stock keys get their own scope before the Outlet catch-all (S7f, BR85). Every other `outlet:` key stays in the catch-all.
    { id: "outlet-item-stock", module: "outlet", family: "item-stock", label: "Outlet — Stok Item", breadcrumb: ["Outlet", "Stok Item"], prefixes: ["outlet:item-stock:"] },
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

// One scope per satellite app (BR22, AC49). Static keys never carry an app (BR19).
const appScope = (app: { code: string; name: string }): PermissionScope => ({
    id: `app-${app.code}`,
    module: "satellite",
    label: app.name,
    breadcrumb: ["Aplikasi satelit", app.name],
    description: `Izin masuk dan hak akses di dalam ${app.name}. ERP mengirim izin ini ke aplikasi saat login.`,
    items: [],
    app,
});

export function classifyPermission(item: ResponsePermissionItemDTO): PermissionScope {
    if (item.app) return appScope(item.app);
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
    return [...map.values()].map(orderAppItems);
}

// The access key first ("Masuk ke {client name}"), then the catalog keys by their manifest group, groups in order of first appearance.
function orderAppItems(scope: PermissionScope): PermissionScope {
    if (!scope.app) return scope;
    const accessKey = ssoAccessKeyOf(scope.app.code);
    const access = scope.items.filter((item) => item.key === accessKey).map((item) => ({ ...item, description: `Masuk ke ${scope.app?.name}` }));
    const rest = scope.items.filter((item) => item.key !== accessKey);
    const groups = [...new Set(rest.map((item) => item.group ?? ""))];
    return { ...scope, items: [...access, ...groups.flatMap((group) => rest.filter((item) => (item.group ?? "") === group))] };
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
