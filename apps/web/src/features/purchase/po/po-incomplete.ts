import { ApiClientError, apiErrorCode } from "@/lib/api";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";

/** Missing field keys of a 422 `PO_INCOMPLETE` (`details.missing[]`, flow.md → Completeness gate); null for any other error. */
export function parseIncompleteKeys(error: unknown): string[] | null {
    if (!(error instanceof ApiClientError) || error.status !== 422) return null;
    if (apiErrorCode(error) !== PURCHASE_ORDER_ERROR_CODE.PO_INCOMPLETE) return null;
    const body = error.body;
    if (typeof body !== "object" || body === null || !("details" in body)) return null;
    const details = body.details;
    if (typeof details !== "object" || details === null || !("missing" in details) || !Array.isArray(details.missing)) return null;
    return details.missing.filter((key): key is string => typeof key === "string");
}

const ITEM_KEY = /^items\[([^\]]+)\]\.(\w+)$/;
const itemKey = (key: string): { slug: string; field: string } | null => {
    const match = ITEM_KEY.exec(key);
    return match ? { slug: match[1]!, field: match[2]! } : null;
};

// The gate still names an inactive item `.rm` (completeness.utils.ts); `.item` is accepted too, so a rename needs no web change.
const isItemIdentityField = (field: string | undefined): boolean => field === "rm" || field === "item";

type ChecklistRow = { label: string; done: boolean };
type ChecklistSpec = { label: string; matches: (key: string) => boolean; always: boolean };

// Rows of the submit dialog (ui.md → Submit dialog). Reason and rate rows show only while missing.
// Hotfix 2026-11-04: warehouse, delivery date, terms, charges, and VAT are temporarily optional on the server gate, so their rows
// are hidden (`always: false`) and show only if the server lists the key again. Set `always: true` to restore them.
const CHECKLIST: readonly ChecklistSpec[] = [
    { label: "Supplier dan item", always: true, matches: (key) => key === "supplier" || key === "items" || isItemIdentityField(itemKey(key)?.field) },
    { label: "Tanggal kirim", always: false, matches: (key) => key === "expected_delivery_date" },
    { label: "Termin pembayaran", always: false, matches: (key) => key === "payment_terms" },
    { label: "Biaya tambahan", always: false, matches: (key) => key === "charges" },
    { label: "PPN", always: false, matches: (key) => key === "vat" },
    { label: "Catatan qty beda WO", always: false, matches: (key) => itemKey(key)?.field === "manual_reason" },
    { label: "Catatan override harga", always: false, matches: (key) => itemKey(key)?.field === "override_reason" },
    { label: "Kurs", always: false, matches: (key) => key === "exchange_rate" },
];

/**
 * The submit checklist from `completeness_missing` of the PO detail (AC10). UX only: the server gate decides at submit.
 * A key the web does not know still blocks, under a generic row, so a new gate key never reads as complete.
 */
export function buildSubmitChecklist(missing: readonly string[]): ChecklistRow[] {
    const rows: ChecklistRow[] = CHECKLIST
        .map((spec) => ({ label: spec.label, done: !missing.some(spec.matches), always: spec.always }))
        .filter((row) => row.always || !row.done)
        .map(({ label, done }) => ({ label, done }));
    if (missing.some((key) => !CHECKLIST.some((spec) => spec.matches(key)))) rows.push({ label: "Data lain belum lengkap", done: false });
    return rows;
}

const HEADER_FIELDS: Readonly<Record<string, string>> = {
    supplier: "supplier_slug",
    expected_delivery_date: "expected_delivery_date",
    exchange_rate: "exchange_rate",
    items: "items",
    payment_terms: "payment_terms",
};
const ITEM_FIELDS: Readonly<Record<string, string>> = { rm: "item_id", item: "item_id", manual_reason: "manual_reason", override_reason: "override_reason" };

/**
 * Form field path of a gate key. An item key names the item by slug, never by index, because the detail, the gate,
 * and the form can order items differently (AC35). Keys without a field of their own (`vat`, `charges`) map to null.
 */
export function incompleteKeyToFormPath(key: string, formItems: readonly { item_slug?: string }[]): string | null {
    const item = itemKey(key);
    if (item) {
        const index = formItems.findIndex((row) => row.item_slug === item.slug);
        const field = ITEM_FIELDS[item.field];
        return index < 0 || field === undefined ? null : `items.${index}.${field}`;
    }
    return HEADER_FIELDS[key] ?? null;
}

const MESSAGES: Readonly<Record<string, string>> = {
    supplier: "Supplier tidak aktif atau belum dipilih",
    expected_delivery_date: "Tanggal kirim wajib diisi",
    exchange_rate: "Kurs di luar batas yang valid",
    items: "Item PO belum lengkap",
    payment_terms: "Termin pembayaran wajib diisi",
    charges: "Tambah biaya atau aktifkan Tanpa biaya tambahan",
    vat: "Pilih biaya PPN atau aktifkan Non-PPN",
};
const ITEM_MESSAGES: Readonly<Record<string, string>> = {
    rm: "Item tidak aktif atau sudah dihapus",
    item: "Item tidak aktif atau sudah dihapus",
    manual_reason: "Catatan qty beda WO wajib diisi",
    override_reason: "Catatan override harga wajib diisi",
};

export function incompleteKeyMessage(key: string): string {
    const item = itemKey(key);
    return (item ? ITEM_MESSAGES[item.field] : MESSAGES[key]) ?? "Data PO belum lengkap";
}

/**
 * True when the editor's own choices already answer a gate key that has no field of its own: `charges` by "Tanpa biaya
 * tambahan" or any charge row, `vat` by "Non-PPN" or an INPUT_VAT charge. Any other key stays until the server answers.
 */
export function answeredByChoice(
    key: string,
    flags: { noAdditionalCharges: boolean; vatExempt: boolean },
    charges: readonly { treatment?: string | null }[],
): boolean {
    if (key === "charges") return flags.noAdditionalCharges || charges.length > 0;
    if (key === "vat") return flags.vatExempt || charges.some((charge) => charge.treatment === "INPUT_VAT");
    return false;
}
