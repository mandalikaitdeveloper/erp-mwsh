import type { PurchaseOrderFormValues } from "./po.form.schema";

export type DraftDifference = { label: string; mine: string; saved: string };

/** Readable names for slugs and item ids. A key without a name is shown as it is. */
export type DraftDiffLabels = {
    supplier?: Readonly<Record<string, string>>;
    /** "SKU - name" by item id. */
    item?: Readonly<Record<string, string>>;
};

type Line = PurchaseOrderFormValues["items"][number];
type Charge = NonNullable<PurchaseOrderFormValues["charges"]>[number];
type Term = NonNullable<PurchaseOrderFormValues["payment_terms"]>[number];

const text = (value: unknown): string => (value === null || value === undefined || value === "" ? "-" : String(value));
const yesNo = (value: unknown): string => (value ? "Ya" : "Tidak");

const HEADER_FIELDS = [
    ["po_date", "Tanggal PO"],
    ["expected_delivery_date", "Perkiraan Pengiriman"],
    ["currency", "Mata Uang"],
    ["exchange_rate", "Kurs"],
    ["exchange_rate_date", "Tanggal Kurs"],
    ["notes", "Catatan"],
] as const;

const LINE_FIELDS: readonly (readonly [keyof Line, string, (value: unknown) => string])[] = [
    ["ordered_qty", "Qty Pesan", text],
    ["unit_price", "Harga", text],
    ["manual_qty", "Qty Manual", text],
    ["manual_reason", "Catatan qty", text],
    ["override_reason", "Catatan harga", text],
    ["expected_delivery_date", "Tanggal kirim item", text],
    ["notes", "Catatan item", text],
    ["sync_master_price", "Sinkron harga master", yesNo],
];

// The line unit by name; a line from before the unit name was known shows its id.
const unitText = (line: Line): string => text(line.unit_name ?? (line.unit_id > 0 ? `#${line.unit_id}` : null));
const allocations = (line: Line): string => text(line.allocations.map((a) => `WO #${a.work_order_id}: ${a.allocated_qty}`).join(", "));
const chargeText = (charge: Charge | undefined): string =>
    charge === undefined ? "-" : [charge.label || "-", charge.charge_type, text(charge.treatment), text(charge.charge_type === "PERCENT" ? charge.percent_value : charge.fixed_amount), charge.category_slug].join(" · ");
/** Everything entered on a line, for a line that exists on one side only. */
const lineSummary = (line: Line): string => [
    `Qty ${text(line.ordered_qty)}${line.unit_name ? ` ${line.unit_name}` : ""}`,
    `Harga ${text(line.unit_price)}`,
    ...(text(line.manual_qty) !== "-" && Number(line.manual_qty) !== 0 ? [`Qty manual ${line.manual_qty}`] : []),
    ...(text(line.manual_reason) !== "-" ? [`Catatan qty: ${line.manual_reason}`] : []),
    ...(text(line.override_reason) !== "-" ? [`Catatan harga: ${line.override_reason}`] : []),
    ...(text(line.expected_delivery_date) !== "-" ? [`Kirim ${line.expected_delivery_date}`] : []),
    ...(text(line.notes) !== "-" ? [`Catatan: ${line.notes}`] : []),
    ...(line.sync_master_price ? ["Sinkron harga master"] : []),
    ...(line.allocations.length > 0 ? [allocations(line)] : []),
].join(" · ");
const termText = (term: Term | undefined): string => (term === undefined ? "-" : `${text(term.percent_of_total)}% · ${text(term.due_date)}`);

/** Lines key by item and occurrence, so a repeated item (one per unit, BR7) still compares line to line. Lines without an item are always new. */
function keyedLines(lines: readonly Line[]): { keyed: Map<string, Line>; unkeyed: Line[]; repeated: Set<string> } {
    const count = new Map<string, number>();
    const keyed = new Map<string, Line>();
    const unkeyed: Line[] = [];
    for (const line of lines) {
        if (line.item_id === "") { unkeyed.push(line); continue; }
        const n = (count.get(line.item_id) ?? 0) + 1;
        count.set(line.item_id, n);
        keyed.set(`${line.item_id}#${n}`, line);
    }
    return { keyed, unkeyed, repeated: new Set([...count].filter(([, n]) => n > 1).map(([slug]) => slug)) };
}

/**
 * What the buyer changed against the saved draft, for review after a stale-version reload. Every editable value is
 * compared, so nothing the buyer typed can vanish without a row here.
 */
export function diffDraftValues(mine: PurchaseOrderFormValues, saved: PurchaseOrderFormValues, labels: DraftDiffLabels = {}): DraftDifference[] {
    const rows: DraftDifference[] = [];
    const push = (label: string, a: string, b: string) => { if (a !== b) rows.push({ label, mine: a, saved: b }); };
    const named = (map: Readonly<Record<string, string>> | undefined, slug: unknown) => (typeof slug === "string" && slug !== "" ? map?.[slug] ?? slug : "-");

    push("Supplier", named(labels.supplier, mine.supplier_slug), named(labels.supplier, saved.supplier_slug));
    for (const [field, label] of HEADER_FIELDS) push(label, text(mine[field]), text(saved[field]));
    push("Tanpa biaya tambahan", yesNo(mine.no_additional_charges), yesNo(saved.no_additional_charges));
    push("Non-PPN", yesNo(mine.vat_exempt), yesNo(saved.vat_exempt));

    const a = keyedLines(mine.items ?? []);
    const b = keyedLines(saved.items ?? []);
    const itemName = (id: string) => labels.item?.[id] ?? id;
    const suffix = (key: string) => {
        const [slug, n] = key.split("#") as [string, string];
        return a.repeated.has(slug) || b.repeated.has(slug) ? ` (${n})` : "";
    };
    for (const [key, line] of a.keyed) {
        const before = b.keyed.get(key);
        const name = `${itemName(line.item_id)}${suffix(key)}`;
        if (before === undefined) { rows.push({ label: `Item ditambahkan · ${name}`, mine: lineSummary(line), saved: "-" }); continue; }
        push(`Satuan · ${name}`, unitText(line), unitText(before));
        for (const [field, label, format] of LINE_FIELDS) push(`${label} · ${name}`, format(line[field]), format(before[field]));
        push(`Alokasi WO · ${name}`, allocations(line), allocations(before));
    }
    for (const [key, line] of b.keyed) {
        if (!a.keyed.has(key)) rows.push({ label: `Item dihapus · ${itemName(line.item_id)}${suffix(key)}`, mine: "-", saved: lineSummary(line) });
    }
    a.unkeyed.forEach((line, index) => rows.push({ label: `Baris baru ${index + 1} ditambahkan`, mine: lineSummary(line), saved: "-" }));

    const charges = [mine.charges ?? [], saved.charges ?? []] as const;
    for (let i = 0; i < Math.max(charges[0].length, charges[1].length); i++) push(`Biaya ${i + 1}`, chargeText(charges[0][i]), chargeText(charges[1][i]));
    const terms = [mine.payment_terms ?? [], saved.payment_terms ?? []] as const;
    for (let i = 0; i < Math.max(terms[0].length, terms[1].length); i++) push(`Termin ${i + 1}`, termText(terms[0][i]), termText(terms[1][i]));
    return rows;
}
